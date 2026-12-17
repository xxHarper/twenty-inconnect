import { ForbiddenException, Injectable, Logger } from '@nestjs/common';

import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';

import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import {
  MESSAGING_COST_OUTBOX_EVENT,
  MESSAGING_COST_OUTBOX_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import {
  HUMAN_COST_REQUEST_SOURCE,
  MessagingCostRequestService,
} from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import { readMessagingCostSchedule } from 'src/modules/inconnect-messaging/accounting/messaging-cost-schedule';

export const MESSAGING_AUTOMATIC_COST_JOB = 'MessagingAutomaticCostJob';

const RECOVERY_BATCH_SIZE = 10;
const MAX_SIBLINGS = 7;
const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 120;

type CostClaim = {
  id: string;
  attemptCount: number;
  leaseToken: string | null;
  workspaceId: string;
  aggregateId: string;
  source: string;
};

@Injectable()
export class MessagingAutomaticCostService {
  private readonly logger = new Logger(MessagingAutomaticCostService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly estimation: MessagingCostEstimationService,
    private readonly requests: MessagingCostRequestService,
    @InjectMessageQueue(MessageQueue.cronQueue)
    private readonly queue: MessageQueueService,
  ) {}

  async requestRecovery(): Promise<void> {
    if (process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS !== 'true') return;

    try {
      const due: { id: string }[] = await this.dataSource.query(
        `SELECT id FROM ${MESSAGING_COST_OUTBOX_TABLE}
         WHERE "eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND "processingState"='COST_PROCESSING'
           AND "availableAt"<=statement_timestamp() LIMIT 1`,
      );

      if (due.length === 0) return;

      await this.queue.add(MESSAGING_AUTOMATIC_COST_JOB, {});
    } catch {
      this.logger.warn('MESSAGING_COST_RECOVERY_ENQUEUE_FAILED');
    }
  }

  async recoverDueCosts(): Promise<void> {
    if (process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS !== 'true') return;

    try {
      const deadline = performance.now() + 8_000;
      for (
        let index = 0;
        index < RECOVERY_BATCH_SIZE && performance.now() < deadline;
        index++
      ) {
        const claim = await this.claimNext(false);

        if (claim === undefined) return;

        if (claim.leaseToken === null) {
          this.logResult(claim, 'ATTEMPTS_EXHAUSTED');
          continue;
        }

        await this.processClaim({ ...claim, leaseToken: claim.leaseToken }, 0);
      }
    } catch {
      // An interrupted claim remains recoverable after its database lease expires.
      this.logger.warn('MESSAGING_COST_RECOVERY_INTERRUPTED');
    }
  }

  async processPeriodicCosts(): Promise<void> {
    if (process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS !== 'true') return;

    const { batchSize, maxIntents, budgetSeconds } =
      readMessagingCostSchedule();
    // This transaction only holds the singleton lock. Claims and estimates
    // still commit independently, including if a worker is interrupted.
    await this.dataSource.transaction(async (guard) => {
      const [{ locked }]: { locked: boolean }[] = await guard.query(
        "SELECT pg_try_advisory_xact_lock(hashtextextended('inconnect-messaging-periodic-costs',0)) AS locked",
      );

      if (!locked) return;

      const deadline = performance.now() + budgetSeconds * 1_000;
      let remaining = maxIntents;

      while (remaining > 0 && performance.now() < deadline) {
        let batchRemaining = Math.min(batchSize, remaining);

        while (batchRemaining > 0 && performance.now() < deadline) {
          const claim = await this.claimNext(true);

          if (claim?.leaseToken == null) return;

          const siblings = await this.processClaim(
            { ...claim, leaseToken: claim.leaseToken },
            Math.min(MAX_SIBLINGS, remaining - 1),
          );

          batchRemaining -= 1;
          remaining -= 1 + siblings;
          if (remaining === 0) return;
        }
      }
    });
  }

  private async claimNext(periodic: boolean): Promise<CostClaim | undefined> {
    const rows: CostClaim[] = await this.dataSource.query(
      `WITH due AS (
         SELECT id FROM ${MESSAGING_COST_OUTBOX_TABLE}
         WHERE "eventType"='${MESSAGING_COST_OUTBOX_EVENT}'
           AND "processingState" IN ('COST_PENDING','COST_PROCESSING')
           AND "availableAt" <= statement_timestamp()
           AND CASE WHEN $4::boolean THEN
             "processingState"='COST_PENDING'
             AND "immutablePayload"->>'source' IN ('MESSAGE','META_RECEIPT','QUALIFICATION')
           ELSE "processingState"='COST_PROCESSING' END
         ORDER BY "availableAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
       ), claimed AS (
         UPDATE ${MESSAGING_COST_OUTBOX_TABLE} event SET
           "processingState"=CASE WHEN event."attemptCount" >= $2 THEN 'COST_FAILED' ELSE 'COST_PROCESSING' END,
           "attemptCount"=LEAST(event."attemptCount"+1, $2),
           "leaseToken"=CASE WHEN event."attemptCount" < $2 THEN $1::uuid END,
           "leaseExpiresAt"=CASE WHEN event."attemptCount" < $2 THEN statement_timestamp()+make_interval(secs => $3) END,
           "availableAt"=statement_timestamp()+make_interval(secs => $3),
           "updatedAt"=statement_timestamp(),
           error=CASE WHEN event."attemptCount" >= $2 THEN '{"category":"ATTEMPTS_EXHAUSTED"}'::jsonb END
         FROM due WHERE event.id=due.id
         RETURNING event.id,event."attemptCount",event."leaseToken",event."workspaceId",event."aggregateId",
           event."immutablePayload"->>'source' AS source
       ) SELECT * FROM claimed`,
      [randomUUID(), MAX_ATTEMPTS, LEASE_SECONDS, periodic],
    );

    return rows[0];
  }

  private async processClaim(
    claim: CostClaim & { leaseToken: string },
    maxSiblings: number,
  ): Promise<number> {
    try {
      const outcome = await this.dataSource.transaction(
        'READ COMMITTED',
        async (manager) => {
          await manager.query("SET LOCAL lock_timeout = '1s'");
          await manager.query("SET LOCAL statement_timeout = '3s'");

          let siblings =
            maxSiblings === 0
              ? []
              : await this.claimSiblings(manager, claim, maxSiblings);
          const calculation =
            claim.source === HUMAN_COST_REQUEST_SOURCE
              ? await this.requests.process(manager, claim.id, claim.leaseToken)
              : await this.estimation.refreshClaimedCost(
                  manager,
                  claim.id,
                  claim.leaseToken,
                  undefined,
                  siblings,
                );
          const valid = calculation !== false;
          if (!valid && siblings.length > 0) {
            await manager.query(
              `UPDATE ${MESSAGING_COST_OUTBOX_TABLE} SET
                 "processingState"='COST_PENDING',"attemptCount"=0,
                 "leaseToken"=NULL,"leaseExpiresAt"=NULL,"availableAt"=statement_timestamp(),
                 "updatedAt"=statement_timestamp()
               WHERE id=ANY($1::uuid[]) AND "leaseToken"=$2`,
              [siblings, claim.leaseToken],
            );
            siblings = [];
          }
          const covered: string[] = Array.isArray(calculation)
            ? calculation
            : [];
          const rejected = siblings.filter((id) => !covered.includes(id));

          const rows: { id: string }[] = await manager.query(
            `WITH completed AS (
               UPDATE ${MESSAGING_COST_OUTBOX_TABLE} SET
                 "processingState"=CASE WHEN id=ANY($3::uuid[]) THEN 'COST_PROCESSED' ELSE 'COST_FAILED' END,
                 "publishedAt"=CASE WHEN id=ANY($3::uuid[]) THEN statement_timestamp() END,
                 error=CASE WHEN NOT (id=ANY($3::uuid[])) THEN '{"category":"INVALID_COST_INTENT"}'::jsonb END,
                 "leaseToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=statement_timestamp()
               WHERE id=ANY($1::uuid[]) AND "leaseToken"=$2 AND "processingState"='COST_PROCESSING'
                 AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND "leaseExpiresAt" > statement_timestamp()
               RETURNING id
             ) SELECT id FROM completed`,
            [
              [claim.id, ...siblings],
              claim.leaseToken,
              valid ? [claim.id, ...covered] : [],
            ],
          );

          if (rows.length !== 1 + siblings.length)
            throw new Error('Messaging cost lease lost');

          return { valid, covered, rejected };
        },
      );

      this.logResult(
        claim,
        outcome.valid ? 'PROCESSED' : 'INVALID_COST_INTENT',
      );
      for (const id of outcome.covered)
        this.logResult({ ...claim, id, attemptCount: 1 }, 'PROCESSED');
      for (const id of outcome.rejected)
        this.logResult(
          { ...claim, id, attemptCount: 1 },
          'INVALID_COST_INTENT',
        );

      return outcome.covered.length + outcome.rejected.length;
    } catch (error) {
      const exhausted = claim.attemptCount >= MAX_ATTEMPTS;
      const denied = error instanceof ForbiddenException;
      const category = denied
        ? 'INVALID_COST_INTENT'
        : exhausted
          ? 'ATTEMPTS_EXHAUSTED'
          : 'COST_CALCULATION_FAILED';
      const rows: { id: string }[] = await this.dataSource.query(
        `WITH released AS (
           UPDATE ${MESSAGING_COST_OUTBOX_TABLE} SET
             "processingState"=$3, "availableAt"=statement_timestamp()+make_interval(secs => $4),
             "leaseToken"=NULL, "leaseExpiresAt"=NULL, "updatedAt"=statement_timestamp(),
             error=jsonb_build_object('category',$5::text)
           WHERE id=$1 AND "leaseToken"=$2 AND "processingState"='COST_PROCESSING'
             AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}'
           RETURNING id
         ) SELECT id FROM released`,
        [
          claim.id,
          claim.leaseToken,
          exhausted || denied ? 'COST_FAILED' : 'COST_PROCESSING',
          60 * claim.attemptCount,
          category,
        ],
      );

      if (rows.length === 1) {
        this.logResult(claim, exhausted || denied ? category : 'RETRY_PENDING');
      }

      return 0;
    }
  }

  private async claimSiblings(
    manager: EntityManager,
    claim: CostClaim,
    limit: number,
  ): Promise<string[]> {
    const rows: { id: string }[] = await manager.query(
      `WITH siblings AS (
         SELECT id FROM ${MESSAGING_COST_OUTBOX_TABLE}
         WHERE "workspaceId"=$1 AND "aggregateType"='MESSAGE' AND "aggregateId"=$2
           AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND "processingState"='COST_PENDING'
           AND "attemptCount"=0 AND "availableAt"<=statement_timestamp()
           AND "immutablePayload"->>'source' IN ('MESSAGE','META_RECEIPT','QUALIFICATION')
         ORDER BY "availableAt",id LIMIT $3 FOR UPDATE SKIP LOCKED
       ), claimed AS (
         UPDATE ${MESSAGING_COST_OUTBOX_TABLE} event SET
           "processingState"='COST_PROCESSING',"attemptCount"=1,"leaseToken"=$4,
           "leaseExpiresAt"=statement_timestamp()+make_interval(secs => $5),
           "availableAt"=statement_timestamp()+make_interval(secs => $5),"updatedAt"=statement_timestamp()
         FROM siblings WHERE event.id=siblings.id RETURNING event.id
       ) SELECT id FROM claimed`,
      [
        claim.workspaceId,
        claim.aggregateId,
        limit,
        claim.leaseToken,
        LEASE_SECONDS,
      ],
    );

    return rows.map(({ id }) => id);
  }

  private logResult(claim: CostClaim, result: string): void {
    this.logger.log(
      JSON.stringify({
        outboxEventId: claim.id,
        attemptCount: claim.attemptCount,
        result,
      }),
    );
  }
}
