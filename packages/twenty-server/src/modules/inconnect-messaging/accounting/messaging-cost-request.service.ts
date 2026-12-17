import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { messagingAccountingProjection } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-read.sql';
import { buildScopedCostMessages } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import {
  MESSAGING_COST_OUTBOX_EVENT,
  MESSAGING_COST_OUTBOX_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { dashboardCostFilterSchema } from 'src/modules/inconnect-messaging/accounting/messaging-cost-query.service';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { InconnectMessagingRealtimeRecipientService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-realtime-recipient.service';

export const HUMAN_COST_REQUEST_SOURCE = 'HUMAN_REQUEST';

const requestPayload = z.strictObject({
  source: z.literal(HUMAN_COST_REQUEST_SOURCE),
  sourceId: z.uuid(),
  workspaceMemberId: z.uuid(),
  userWorkspaceId: z.uuid(),
});

@Injectable()
export class MessagingCostRequestService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
    private readonly recipients: InconnectMessagingRealtimeRecipientService,
    private readonly estimation: MessagingCostEstimationService,
  ) {}

  async request(authContext: UserWorkspaceAuthContext, input: unknown) {
    if (
      authContext.application !== undefined ||
      !(await this.authorization.canReadMessagingCosts(authContext)) ||
      !(await this.authorization.canManageMessagingPricing(authContext))
    ) {
      throw new ForbiddenException();
    }
    if (process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS !== 'true') {
      throw new ServiceUnavailableException();
    }
    const parsed = dashboardCostFilterSchema.safeParse(input);

    if (!parsed.success) throw new BadRequestException();

    const { category, timeZone: _timeZone, ...filter } = parsed.data;
    const query = await buildScopedCostMessages(
      this.dataSource.manager,
      this.authorization,
      authContext,
      filter,
    );
    const [sql, parameters] = query.getQueryAndParameters();
    const member = `$${parameters.push(authContext.workspaceMemberId)}::uuid`;
    const membership = `$${parameters.push(authContext.userWorkspaceId)}::uuid`;
    const visible = category
      ? `${messagingAccountingProjection(sql)}, scoped AS (
          SELECT visible.id,visible."workspaceId" FROM visible
          WHERE EXISTS (SELECT 1 FROM estimates e WHERE e.id=visible.id
            AND COALESCE(CASE WHEN e.fresh THEN e.category END,e.observed_category)=$${parameters.push(category)})
        )`
      : `WITH scoped AS (${sql})`;

    const [result]: { queued: number; alreadyRequested: number }[] =
      await this.dataSource.query(
        `${visible}, selected AS MATERIALIZED (
           SELECT original.id,original."workspaceId",original."aggregateId"
           FROM scoped JOIN ${MESSAGING_COST_OUTBOX_TABLE} original
             ON original."workspaceId"=scoped."workspaceId" AND original."aggregateId"=scoped.id
           WHERE original."eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND original."aggregateType"='MESSAGE'
             AND original."processingState" IN ('COST_PENDING','COST_PROCESSING')
             AND original."immutablePayload"->>'source' IN ('MESSAGE','META_RECEIPT','QUALIFICATION')
           ORDER BY original."availableAt",original.id LIMIT 100
         ), inserted AS (
           INSERT INTO ${MESSAGING_COST_OUTBOX_TABLE} (
             "workspaceId","aggregateType","aggregateId","eventType","immutablePayload",
             "deduplicationKey","availableAt","processingState"
           )
           SELECT "workspaceId",'MESSAGE',"aggregateId",'${MESSAGING_COST_OUTBOX_EVENT}',
             jsonb_build_object('source','${HUMAN_COST_REQUEST_SOURCE}','sourceId',id,
               'workspaceMemberId',${member},'userWorkspaceId',${membership}),
             concat('inconnect-messaging:cost-request:',id,':',${membership}), statement_timestamp(),'COST_PROCESSING'
           FROM selected ON CONFLICT ("deduplicationKey") DO NOTHING RETURNING id
         ) SELECT (SELECT count(*)::int FROM inserted) AS queued,
                  ((SELECT count(*) FROM selected)-(SELECT count(*) FROM inserted))::int AS "alreadyRequested"`,
        parameters,
      );

    return result;
  }

  async process(
    manager: EntityManager,
    id: string,
    token: string,
  ): Promise<boolean> {
    const [request]: {
      workspaceId: string;
      aggregateId: string;
      immutablePayload: unknown;
    }[] = await manager.query(
      `SELECT "workspaceId","aggregateId","immutablePayload" FROM ${MESSAGING_COST_OUTBOX_TABLE}
       WHERE id=$1 AND "leaseToken"=$2 AND "processingState"='COST_PROCESSING'
         AND "leaseExpiresAt">statement_timestamp() AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}'`,
      [id, token],
    );
    const parsed = requestPayload.safeParse(request?.immutablePayload);

    if (!parsed.success) return false;

    const { workspaceMemberId, userWorkspaceId, sourceId } = parsed.data;
    const actors = await this.recipients.getCandidateAuthContexts(
      request.workspaceId,
      workspaceMemberId,
      userWorkspaceId,
    );
    const [actor] = actors;

    if (
      actors.length !== 1 ||
      actor.workspace.id !== request.workspaceId ||
      actor.workspaceMemberId !== workspaceMemberId ||
      actor.userWorkspaceId !== userWorkspaceId
    ) {
      return false;
    }
    if (
      !(await this.authorization.canReadMessagingCosts(actor)) ||
      !(await this.authorization.canManageMessagingPricing(actor)) ||
      !(await (
        await buildScopedCostMessages(manager, this.authorization, actor, {
          messageId: request.aggregateId,
        })
      ).getRawOne())
    ) {
      return false;
    }

    const [original]: { processingState: string; due: boolean }[] =
      await manager.query(
        `SELECT "processingState","availableAt"<=statement_timestamp() AS due
         FROM ${MESSAGING_COST_OUTBOX_TABLE}
         WHERE id=$1 AND "workspaceId"=$2 AND "aggregateId"=$3
           AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND "aggregateType"='MESSAGE'
           AND "immutablePayload"->>'source' IN ('MESSAGE','META_RECEIPT','QUALIFICATION')
         FOR UPDATE`,
        [sourceId, request.workspaceId, request.aggregateId],
      );

    if (original === undefined || original.processingState === 'COST_FAILED')
      return false;
    if (original.processingState === 'COST_PROCESSED') return true;
    if (!original.due || original.processingState !== 'COST_PENDING')
      throw new Error(
        'Messaging cost source is already scheduled for recovery',
      );

    // This temporary claim and its completion roll back with the human calculation.
    await manager.query(
      `UPDATE ${MESSAGING_COST_OUTBOX_TABLE} SET
         "processingState"='COST_PROCESSING',"leaseToken"=$2,
         "leaseExpiresAt"=statement_timestamp()+interval '120 seconds'
       WHERE id=$1`,
      [sourceId, token],
    );
    if (
      !(await this.estimation.refreshClaimedCost(
        manager,
        sourceId,
        token,
        actor,
      ))
    )
      throw new ForbiddenException();

    await manager.query(
      `UPDATE ${MESSAGING_COST_OUTBOX_TABLE} SET
         "processingState"='COST_PROCESSED',"publishedAt"=statement_timestamp(),
         "leaseToken"=NULL,"leaseExpiresAt"=NULL,error=NULL,"updatedAt"=statement_timestamp()
       WHERE id=$1 AND "leaseToken"=$2`,
      [sourceId, token],
    );

    return true;
  }
}
