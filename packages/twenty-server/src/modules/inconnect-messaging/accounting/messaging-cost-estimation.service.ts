import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { findMetaDeliveryQualification } from 'src/modules/inconnect-messaging/accounting/derive-meta-delivery-qualification';
import {
  estimateMessagingCost,
  resolveEstimationBasis,
  type EstimatedCost,
} from 'src/modules/inconnect-messaging/accounting/estimate-messaging-cost';
import {
  billingInstant,
  componentsForTransport,
  messageFinancialEvidenceSchema,
  messagingTariffSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import {
  buildScopedCostMessages,
  costMessageSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import {
  MESSAGING_ESTIMATE_TABLE,
  MESSAGING_FINANCIAL_EVIDENCE_TABLE,
  MESSAGING_RATE_TABLE,
  timestampText,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import {
  costIntentSchema,
  selectAutomaticCostMessage,
  selectClaimedCostIntent,
} from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost-scope';
import {
  accountingFingerprint,
  appendFinancialEvidence,
} from 'src/modules/inconnect-messaging/accounting/messaging-financial-evidence-store';
import { selectMetaInboundCostReceipt } from 'src/modules/inconnect-messaging/accounting/meta-inbound-cost-evidence';
import { metaWhatsappPricingSchema } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { META_PRICING_RECEIPT_JOIN } from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';

const metaObservation = z.object({
  receiptId: z.uuid(),
  kind: z.string(),
  occurredAt: billingInstant.nullable(),
  pricing: metaWhatsappPricingSchema,
});

type EstimateOrigin = { workspaceMemberId: string } | { outboxEventId: string };

export const selectMetaCostObservations = `SELECT receipt.id AS "receiptId", event."originalStatus" AS kind,
  ${timestampText('event."providerOccurredAt"')} AS "occurredAt", receipt."normalizedMetadata" -> 'pricing' AS pricing
  FROM core."inconnectMessagingMessage" message
  JOIN core."inconnectMessagingProviderStatusEvent" event ON event."messageId"=message.id AND event."workspaceId"=message."workspaceId"
  JOIN core."inconnectMessagingWebhookReceipt" receipt ON ${META_PRICING_RECEIPT_JOIN}
  WHERE message."workspaceId"=$1 AND message.id=$2 AND message."providerConnectionId"=$3
    AND message.direction='OUTBOUND' ORDER BY receipt.id`;

@Injectable()
export class MessagingCostEstimationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
  ) {}

  async refreshConversationEstimates(
    authContext: UserWorkspaceAuthContext,
    conversationId: string,
    afterMessageId?: string,
  ) {
    await this.requireFinancialEditor(authContext);
    const size = 20;
    const query = await buildScopedCostMessages(
      this.dataSource.manager,
      this.authorization,
      authContext,
      {
        conversationId: z.uuid().parse(conversationId),
        afterMessageId: z.uuid().optional().parse(afterMessageId),
      },
    );
    const candidates = await query
      .select('message.id', 'id')
      .orderBy('message.id', 'ASC')
      .limit(size + 1)
      .getRawMany<{ id: string }>();
    const page = candidates.slice(0, size);
    let updated = 0;
    let failed = 0;

    for (const { id } of page) {
      try {
        await this.refreshEstimates(authContext, id);
        updated++;
      } catch {
        // A retry with the same cursor preserves successful revisions.
        failed++;
      }
    }

    return {
      updated,
      failed,
      hasMore: candidates.length > size,
      nextCursor:
        failed > 0
          ? (afterMessageId ?? null)
          : candidates.length > size
            ? page[size - 1].id
            : null,
    };
  }

  async refreshEstimates(
    authContext: UserWorkspaceAuthContext,
    messageId: string,
  ) {
    await this.requireFinancialEditor(authContext);
    const filter = { messageId: z.uuid().parse(messageId) };

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const messageQuery = await buildScopedCostMessages(
        manager,
        this.authorization,
        authContext,
        filter,
      );
      const row = await messageQuery
        .setLock('pessimistic_write', undefined, ['message'])
        .getRawOne();

      if (!row) throw new NotFoundException();

      return this.refreshLockedMessage(
        manager,
        costMessageSchema.parse(row),
        { workspaceMemberId: authContext.workspaceMemberId },
        async () => {
          await this.requireFinancialEditor(authContext);
          const freshScope = await buildScopedCostMessages(
            manager,
            this.authorization,
            authContext,
            filter,
          );

          return freshScope.getQueryAndParameters();
        },
      );
    });
  }

  // The current durable claim supplies all authority and scope.
  async refreshClaimedCost(
    manager: EntityManager,
    outboxEventId: string,
    leaseToken: string,
    human?: UserWorkspaceAuthContext,
    coveredIntents: string[] = [],
  ): Promise<boolean | string[]> {
    if (manager.queryRunner?.isTransactionActive !== true) {
      throw new Error('A Messaging cost claim requires an active transaction');
    }

    const intents: { immutablePayload: unknown }[] = await manager.query(
      selectClaimedCostIntent,
      [outboxEventId, leaseToken],
    );
    const intent = costIntentSchema.safeParse(intents[0]?.immutablePayload);

    if (!intent.success) return false;

    const parameters = [
      outboxEventId,
      leaseToken,
      intent.data.connectionId,
      intent.data.source,
      intent.data.sourceId,
    ];
    const messages: unknown[] = await manager.query(
      `${selectAutomaticCostMessage} FOR UPDATE OF message`,
      parameters,
    );

    if (messages.length !== 1) return false;

    const message = costMessageSchema.parse(messages[0]);

    // A human request retains current financial and conversation authority.
    const writeScope = async (): Promise<[string, unknown[]]> => {
      if (human === undefined) return [selectAutomaticCostMessage, parameters];

      await this.requireFinancialEditor(human);
      const [humanSql, humanParams] = (
        await buildScopedCostMessages(manager, this.authorization, human, {
          messageId: message.id,
        })
      ).getQueryAndParameters();
      const scopedSql = humanSql.replace(
        /\$(\d+)/g,
        (_, position: string) => `$${Number(position) + parameters.length}`,
      );

      return [
        `SELECT cause.* FROM (${selectAutomaticCostMessage}) cause
         JOIN (${scopedSql}) authorized ON authorized.id=cause.id
           AND authorized."workspaceId"=cause."workspaceId"
           AND authorized."providerConnectionId"=cause."providerConnectionId"`,
        [...parameters, ...humanParams],
      ];
    };

    if (human !== undefined) {
      const [scope, scopeParams] = await writeScope();
      const visible: unknown[] = await manager.query(scope, scopeParams);

      if (visible.length !== 1) return false;
    }

    // Freeze the claimed siblings before rereading evidence. A later commit
    // can add facts to this estimate but its intent will still be pending.
    const covered: string[] = [];
    for (const id of coveredIntents) {
      const siblings: { immutablePayload: unknown }[] = await manager.query(
        selectClaimedCostIntent,
        [id, leaseToken],
      );
      const sibling = costIntentSchema.safeParse(siblings[0]?.immutablePayload);

      if (!sibling.success) continue;

      const rows: { id: string; workspaceId: string }[] = await manager.query(
        selectAutomaticCostMessage,
        [
          id,
          leaseToken,
          sibling.data.connectionId,
          sibling.data.source,
          sibling.data.sourceId,
        ],
      );

      if (
        rows.length === 1 &&
        rows[0].id === message.id &&
        rows[0].workspaceId === message.workspaceId
      )
        covered.push(id);
    }

    await this.refreshLockedMessage(
      manager,
      message,
      human === undefined
        ? { outboxEventId }
        : { workspaceMemberId: human.workspaceMemberId },
      writeScope,
      intent.data.source === 'QUALIFICATION' ? undefined : outboxEventId,
    );

    return coveredIntents.length === 0 ? true : covered;
  }

  private async refreshLockedMessage(
    manager: EntityManager,
    message: z.infer<typeof costMessageSchema>,
    origin: EstimateOrigin,
    writeScope: () => Promise<[string, unknown[]]>,
    qualificationIntentId?: string,
  ) {
    const keys = [
      message.workspaceId,
      message.id,
      message.providerConnectionId,
    ];
    const rawObservations: unknown[] =
      message.transport === 'META' && message.direction === 'OUTBOUND'
        ? await manager.query(selectMetaCostObservations, keys)
        : [];
    const observations = z.array(metaObservation).parse(rawObservations);
    const inboundReceipts =
      message.transport === 'META' && message.direction === 'INBOUND'
        ? z
            .array(z.object({ id: z.uuid() }))
            .parse(await manager.query(selectMetaInboundCostReceipt, keys))
        : [];
    const inboundReceiptId =
      inboundReceipts.length === 1 ? inboundReceipts[0].id : null;
    const qualifications: { id: string; payload: unknown }[] =
      await manager.query(
        `SELECT e.id, e.payload FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} e
         WHERE e."workspaceId"=$1 AND e."messageId"=$2 AND e."providerConnectionId"=$3 AND e.kind='QUALIFICATION'
          AND NOT EXISTS (SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} successor WHERE successor."supersedesId"=e.id)
         ORDER BY e.id`,
        keys,
      );
    const approved = qualifications.map(({ id, payload }) => ({
      id,
      payload: messageFinancialEvidenceSchema.parse(payload),
    }));
    if (
      qualificationIntentId !== undefined &&
      !approved.some(({ payload }) => payload.component === 'META_DIRECT') &&
      observations.some(
        ({ kind, pricing }) =>
          kind === 'delivered' &&
          pricing.billable === true &&
          (pricing.category === 'marketing' || pricing.category === 'service'),
      )
    ) {
      const derived = await findMetaDeliveryQualification(manager, message);

      if ('payload' in derived) {
        const stored = await appendFinancialEvidence(
          manager,
          message.workspaceId,
          message.providerConnectionId,
          message.id,
          derived.payload,
          { outboxEventId: qualificationIntentId },
          await writeScope(),
        );

        if (stored !== null)
          approved.push({ id: stored.id, payload: derived.payload });
      }
    }

    const candidates = componentsForTransport(message.transport).map(
      (component) => {
        const facts = approved.filter(
          ({ payload }) =>
            payload.kind === 'QUALIFICATION' && payload.component === component,
        );
        const evidence = facts.flatMap(({ payload }) =>
          payload.kind === 'QUALIFICATION' ? [payload] : [],
        );

        return {
          facts: facts.map(({ id }) => id),
          basis: resolveEstimationBasis(
            component,
            message.direction,
            observations,
            evidence,
            inboundReceiptId,
          ),
        };
      },
    );
    const requests = candidates.flatMap(({ basis }) =>
      basis.classification === 'BILLABLE' &&
      !basis.basisConflict &&
      basis.scope !== null &&
      basis.effectiveAt !== null
        ? [
            {
              component: basis.component,
              scope: basis.scope,
              instant: basis.effectiveAt,
            },
          ]
        : [],
    );
    const rateRows: { id: string; tariff: unknown }[] =
      requests.length === 0
        ? []
        : await manager.query(
            `SELECT rate.id, jsonb_build_object('component',rate.component,'scope',rate.scope,'version',rate.version,
          'amount',rate.amount::text,'effectiveFrom',${timestampText('rate."effectiveFrom"')},
          'effectiveUntil',${timestampText('rate."effectiveUntil"')},'source',rate.source) AS tariff
         FROM ${MESSAGING_RATE_TABLE} rate WHERE rate."workspaceId"=$1 AND rate."providerConnectionId"=$2
          AND NOT EXISTS (SELECT 1 FROM ${MESSAGING_RATE_TABLE} successor WHERE successor."supersedesId"=rate.id)
          AND EXISTS (SELECT 1 FROM jsonb_to_recordset($3::jsonb) AS lookup(component text, scope jsonb, instant timestamptz)
            WHERE lookup.component=rate.component AND lookup.scope=rate.scope AND lookup.instant >= rate."effectiveFrom"
              AND (rate."effectiveUntil" IS NULL OR lookup.instant < rate."effectiveUntil"))`,
            [
              message.workspaceId,
              message.providerConnectionId,
              JSON.stringify(requests),
            ],
          );
    const rates = rateRows.map(({ id, tariff }) => ({
      id,
      ...messagingTariffSchema.parse(tariff),
    }));
    const latest: {
      component: string;
      revision: string;
      fingerprint: string;
    }[] = await manager.query(
      `SELECT DISTINCT ON (entry.component) entry.component, entry.revision::text, entry.fingerprint
         FROM ${MESSAGING_ESTIMATE_TABLE} entry
         WHERE entry."workspaceId"=$1 AND entry."messageId"=$2 AND entry."providerConnectionId"=$3
         ORDER BY entry.component, entry.revision DESC`,
      keys,
    );
    const result = [];

    for (const candidate of candidates) {
      const estimate = estimateMessagingCost(candidate.basis, rates);
      const inputs = {
        receiptIds:
          inboundReceiptId === null
            ? observations.map(({ receiptId }) => receiptId)
            : [inboundReceiptId],
        qualificationIds: candidate.facts,
        scope: estimate.scope,
        basisConflict: estimate.basisConflict,
      };
      const fingerprint = accountingFingerprint([estimate, inputs]);
      const previous = latest.find(
        ({ component }) => component === estimate.component,
      );

      if (previous?.fingerprint === fingerprint) {
        result.push({ ...estimate, revision: previous.revision });
        continue;
      }

      const revision = await this.appendEstimate(
        manager,
        origin,
        await writeScope(),
        estimate,
        previous?.revision ?? null,
        fingerprint,
        inputs,
      );

      result.push({ ...estimate, revision });
    }

    return result;
  }

  private async requireFinancialEditor(authContext: UserWorkspaceAuthContext) {
    if (
      !(await this.authorization.canReadMessagingCosts(authContext)) ||
      !(await this.authorization.canManageMessagingPricing(authContext))
    )
      throw new ForbiddenException();
  }

  private async appendEstimate(
    manager: EntityManager,
    origin: EstimateOrigin,
    scope: [string, unknown[]],
    estimate: EstimatedCost,
    previousRevision: string | null,
    fingerprint: string,
    inputs: unknown,
  ) {
    const values = [
      estimate.component,
      estimate.classification,
      estimate.status,
      estimate.amount,
      estimate.currency,
      estimate.category,
      estimate.effectiveAt,
      estimate.tariffId,
      previousRevision,
      JSON.stringify(inputs),
      fingerprint,
      'workspaceMemberId' in origin ? origin.workspaceMemberId : null,
    ];
    // Manual estimates retain compatibility with the installed 001-C schema.
    const automatic = 'outboxEventId' in origin;

    if (automatic) values.push(origin.outboxEventId);

    const sql = scope[0].replace(
      /\$(\d+)/g,
      (_, position: string) => `$${Number(position) + values.length}`,
    );
    const rows: { revision: string }[] = await manager.query(
      `INSERT INTO ${MESSAGING_ESTIMATE_TABLE} ("workspaceId","providerConnectionId","messageId",component,classification,status,
        amount,currency,category,"effectiveAt","rateId","previousRevision",basis,fingerprint,"recordedByWorkspaceMemberId"${automatic ? ',"automaticOutboxEventId"' : ''})
       SELECT visible."workspaceId",visible."providerConnectionId",visible.id,$1,$2,$3,$4::numeric,$5,$6,$7::timestamptz,
        $8::uuid,$9::bigint,$10::jsonb,$11,$12::uuid${automatic ? ',$13::uuid' : ''} FROM (${sql}) visible RETURNING revision::text`,
      [...values, ...scope[1]],
    );

    if (rows.length !== 1) throw new NotFoundException();

    return rows[0].revision;
  }
}
