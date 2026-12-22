import { Injectable } from '@nestjs/common';

import { Process } from 'src/engine/core-modules/message-queue/decorators/process.decorator';
import { Processor } from 'src/engine/core-modules/message-queue/decorators/processor.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';

import { LeadCaptureCrm } from './lead-capture-crm';
import {
  leadCaptureFormConfiguration,
  LeadCaptureReview,
} from './lead-capture-input';
import {
  attributionConflicts,
  graphLeadCaptureAttribution,
  leadCaptureMappingMetadata,
  leadCaptureSourceTime,
  LeadCaptureMeta,
  LeadCaptureMetaError,
  type LeadCaptureNotice,
} from './lead-capture-meta';
import { type LeadCaptureClaim, LeadCaptureStore } from './lead-capture-store';

export const withLeadCaptureTransaction = async <T>(
  orm: GlobalWorkspaceOrmManager,
  operation: (runner: WorkspaceQueryRunner) => Promise<T>,
) => {
  const dataSource = await orm.getGlobalWorkspaceDataSource();
  const runner = dataSource.createQueryRunner();
  const manager = runner.manager;
  try {
    await runner.connect();
    await runner.startTransaction('READ COMMITTED');
    await runner.query("SET LOCAL lock_timeout='2500ms'");
    const result = await operation(runner);
    if (runner.manager !== manager)
      throw new Error('LEAD_CAPTURE_TRANSACTION_MANAGER_CHANGED');
    await runner.commitTransaction();
    return result;
  } catch (error) {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
  }
};

const databaseCode = (error: unknown): unknown =>
  error && typeof error === 'object' && 'code' in error
    ? error.code
    : undefined;

@Injectable()
@Processor(MessageQueue.leadCaptureQueue)
export class LeadCaptureWorker {
  constructor(
    private readonly store: LeadCaptureStore,
    private readonly meta: LeadCaptureMeta,
    private readonly orm: GlobalWorkspaceOrmManager,
    private readonly crm: LeadCaptureCrm,
  ) {}

  @Process(LeadCaptureWorker.name)
  async handle() {
    if (
      process.env.INCONNECT_LEAD_CAPTURE_ENABLED !== 'true' ||
      process.env.INCONNECT_LEAD_CAPTURE_WORKER_ENABLED !== 'true'
    )
      return;
    const deadline = Date.now() + 40_000;
    await this.reconcile();
    if (process.env.INCONNECT_LEAD_CAPTURE_HISTORICAL_ENABLED === 'true') {
      const historical = await this.store.claimHistorical();
      if (historical)
        await this.scan(historical, (events, after, reason) =>
          this.store.finishHistorical(historical, events, after, reason),
        );
    }
    for (let count = 0; count < 20 && Date.now() < deadline; count += 1) {
      const claim = await this.store.claim();
      if (!claim) break;
      await this.processReceipt(claim);
    }
  }

  private async processReceipt(claim: LeadCaptureClaim) {
    try {
      const token = this.meta.open(
        claim.credential,
        `${claim.workspaceId}:page:${claim.pageId}`,
      );
      const lead = await this.meta.lead(claim.leadgenId, token);
      if (lead.id !== claim.leadgenId || lead.form_id !== claim.formId)
        throw new LeadCaptureReview('META_LEAD_PROVENANCE_CONFLICT');
      const graphAttribution = graphLeadCaptureAttribution(lead);
      const frozen = await this.store.freezeGraphAttribution(claim, {
        ...graphAttribution,
        status: lead.attributionStatus,
        submittedAt: lead.created_time,
      });
      if (!frozen) return;
      if (
        attributionConflicts(frozen.originalAttribution, graphAttribution) ||
        attributionConflicts(frozen.graphAttribution, graphAttribution)
      ) {
        throw new LeadCaptureReview('META_AD_ATTRIBUTION_CONFLICT');
      }
      const write = () =>
        withLeadCaptureTransaction(this.orm, async (runner) => {
          const pinned = await this.store.lockClaim(runner, claim);
          if (!pinned) return;
          const parsed = leadCaptureFormConfiguration.safeParse(
            pinned.configuration,
          );
          if (!parsed.success)
            throw new LeadCaptureReview('FORM_CONFIGURATION_INVALID');
          const result = await this.crm.execute(
            runner,
            claim.workspaceId,
            parsed.data,
            lead.field_data,
            leadCaptureMappingMetadata(
              claim.leadgenId,
              frozen.originalAttribution,
              frozen.graphAttribution,
              pinned.submittedAt,
            ),
            pinned.receivedAt,
            {
              id: claim.id,
              lease: claim.lease,
              attributionStatus: (
                frozen.graphAttribution as { status?: unknown }
              ).status,
              occurredAt: leadCaptureSourceTime(
                frozen.graphAttribution,
                pinned.submittedAt,
              ),
            },
          );
          if (
            !(await this.store.complete(
              runner,
              claim,
              result.status,
              undefined,
              result,
            ))
          ) {
            throw new Error('LEAD_CAPTURE_LEASE_LOST');
          }
        });

      try {
        await write();
      } catch (error) {
        if (databaseCode(error) !== '23505') throw error;
        // A competing insert can only be resolved using a fresh transaction after rollback.
        await write();
      }
    } catch (error) {
      const provider =
        error instanceof LeadCaptureMetaError ? error.reason : null;
      const review =
        error instanceof LeadCaptureReview ||
        databaseCode(error) === '23505' ||
        provider === 'META_LEAD_UNAVAILABLE';
      const transient =
        provider === 'META_UNAVAILABLE' ||
        provider === 'META_RECONNECT' ||
        ['40001', '40P01', '55P03', '57014'].includes(
          String(databaseCode(error)),
        );
      const reason =
        error instanceof LeadCaptureReview
          ? error.reason
          : (provider ??
            (review ? 'IDENTITY_OR_UNIQUE_CONFLICT' : 'PROCESSING_FAILED'));
      await this.store.dataSource.transaction(async (manager) => {
        // The fenced receipt closes before the page status changes, with no locks held across Graph calls.
        const status =
          reason === 'NO_ELIGIBLE_OWNER'
            ? 'RETRY'
            : review
              ? 'REVIEW'
              : transient && claim.attempts < 9
                ? 'RETRY'
                : 'ERROR';
        await this.store.complete(manager, claim, status, reason);
      });
      if (provider === 'META_RECONNECT')
        await this.store.dataSource.transaction((manager) =>
          this.store.reconnectRequired(manager, claim),
        );
    }
  }

  private async reconcile() {
    const claim = await this.store.claimRecovery();
    if (!claim) return;
    await this.scan(claim, (events, after, reason) =>
      this.store.finishRecovery(claim, events, after, reason),
    );
  }

  private async scan(
    claim: NonNullable<Awaited<ReturnType<LeadCaptureStore['claimRecovery']>>>,
    finish: (
      events: LeadCaptureNotice[],
      after?: string,
      reason?: string,
    ) => Promise<void>,
  ) {
    try {
      if (Number(claim.upperEpoch) <= Number(claim.lowerEpoch)) {
        await finish([]);
        return;
      }
      const token = this.meta.open(
        claim.credential,
        `${claim.workspaceId}:page:${claim.pageId}`,
      );
      const result = await this.meta.recover(
        claim.formId,
        claim.lowerEpoch,
        claim.upperEpoch,
        token,
        claim.scanAfter ?? undefined,
      );
      if (result.after && result.after === claim.scanAfter)
        throw new LeadCaptureMetaError('META_CURSOR_INVALID');
      const events = result.rows
        .map((row) => {
          if (row.form_id !== claim.formId)
            throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
          return {
            pageId: claim.pageId,
            formId: claim.formId,
            leadgenId: row.id,
            submittedAt: new Date(row.created_time).toISOString(),
          };
        })
        .filter(({ submittedAt }) => {
          const epoch = Date.parse(submittedAt) / 1000;
          return (
            epoch >= Number(claim.lowerEpoch) &&
            epoch < Number(claim.upperEpoch)
          );
        });
      await finish(events, result.after);
    } catch (error) {
      await finish(
        [],
        undefined,
        error instanceof LeadCaptureMetaError
          ? error.reason
          : 'RECOVERY_FAILED',
      );
    }
  }
}
