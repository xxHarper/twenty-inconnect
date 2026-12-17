import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import { setTimeout } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import {
  buildMessagingAccountingReport,
  messagingAccountingMessage,
  messagingAccountingProjection,
  messagingAccountingReport,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-read.sql';
import {
  buildScopedCostMessages,
  messageCostFilterSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import { billingInstant } from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { MESSAGING_PERIODIC_COST_JOB } from 'src/modules/inconnect-messaging/accounting/messaging-cost-schedule';
import {
  type AccountingPricingProjection,
  classifyAccountingMetaObservations,
  completeAccountingPricingCounts,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-pricing-counts';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

type MessageReport = {
  metaObservations?: unknown[];
  estimates: { component: string; classification: string; status: string }[];
};

export const dashboardCostFilterSchema = messageCostFilterSchema
  .safeExtend({
    from: billingInstant,
    until: billingInstant,
    category: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
      .optional(),
    timeZone: z.string().min(1).max(80).default('UTC'),
  })
  .refine(
    ({ from, until }) =>
      Date.parse(until) - Date.parse(from) <= 93 * 86_400_000,
  );

@Injectable()
export class MessagingCostQueryService {
  private schedulerLookup?: Promise<number | null>;
  private schedulerSnapshot?: { timestamp: number | null; expiresAt: number };

  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
    @Optional()
    @InjectMessageQueue(MessageQueue.cronQueue)
    private readonly cronQueue?: MessageQueueService,
  ) {}

  async findForMessage<T extends MessageReport = MessageReport>(
    authContext: UserWorkspaceAuthContext,
    messageId: string,
  ) {
    const rows = await this.readMessages<T>(authContext, {
      messageId: z.uuid().parse(messageId),
    });

    return rows?.[0] ?? null;
  }

  async findForConversationMessages<T extends MessageReport>(
    authContext: UserWorkspaceAuthContext,
    conversationId: string,
    messageIds: string[],
  ) {
    return this.readMessages<T>(authContext, { conversationId, messageIds });
  }

  async summarize<T = Record<string, unknown>>(
    authContext: UserWorkspaceAuthContext,
    input: z.input<typeof messageCostFilterSchema>,
  ) {
    if (!(await this.authorization.canReadMessagingCosts(authContext)))
      return null;
    const filter = messageCostFilterSchema.parse(input);

    if (
      filter.conversationId &&
      !(await this.authorization.canReadConversation({
        authContext,
        conversationId: filter.conversationId,
      }))
    ) {
      return null;
    }

    const [report] = await this.read<T & AccountingPricingProjection>(
      authContext,
      filter,
      messagingAccountingReport,
    );

    return report ? completeAccountingPricingCounts(report) : null;
  }

  async dashboard<T>(authContext: UserWorkspaceAuthContext, input: unknown) {
    if (!(await this.authorization.canReadMessagingCosts(authContext)))
      return null;

    const parsed = dashboardCostFilterSchema.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException(
        'Invalid financial dashboard filters or period',
      );

    const { category, timeZone, ...filter } = parsed.data;
    try {
      new Intl.DateTimeFormat('en', { timeZone });
    } catch {
      throw new BadRequestException('Invalid dashboard time zone');
    }

    const query = await buildScopedCostMessages(
      this.dataSource.manager,
      this.authorization,
      authContext,
      filter,
    );
    const [sql, values] = query.getQueryAndParameters();
    const projection = buildMessagingAccountingReport({
      category: values.length + 1,
      timeZone: values.length + 2,
      requestActor: values.length + 3,
    });
    const [{ report } = { report: null }]: {
      report: (T & AccountingPricingProjection) | null;
    }[] = await this.dataSource.query(
      `${messagingAccountingProjection(sql)} ${projection}`,
      [...values, category ?? null, timeZone, authContext.userWorkspaceId],
    );

    return report
      ? {
          ...completeAccountingPricingCounts(report),
          canRequestCostUpdate:
            process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS === 'true' &&
            (await this.authorization.canManageMessagingPricing(authContext)),
          nextScheduledCostAt: await this.getNextScheduledCost(),
        }
      : null;
  }

  private async getNextScheduledCost(): Promise<string | null> {
    if (
      this.cronQueue === undefined ||
      process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS !== 'true'
    ) {
      return null;
    }

    if (
      !this.schedulerSnapshot ||
      this.schedulerSnapshot.expiresAt <= Date.now()
    ) {
      this.schedulerLookup ??= this.cronQueue
        .getNextCronAt(MESSAGING_PERIODIC_COST_JOB)
        .catch(() => null)
        .then((timestamp) => {
          this.schedulerSnapshot = {
            timestamp,
            expiresAt: Date.now() + 15_000,
          };

          return timestamp;
        })
        .finally(() => {
          this.schedulerLookup = undefined;
        });

      // A Redis outage should neither delay reads nor queue repeated lookups.
      await Promise.race([this.schedulerLookup, setTimeout(125)]);
    }

    const snapshot = this.schedulerSnapshot;
    const next =
      snapshot?.timestamp == null ? null : new Date(snapshot.timestamp);

    return snapshot &&
      snapshot.expiresAt > Date.now() &&
      next &&
      next.getTime() > Date.now()
      ? next.toISOString()
      : null;
  }

  private async readMessages<T extends MessageReport>(
    authContext: UserWorkspaceAuthContext,
    filter: z.input<typeof messageCostFilterSchema>,
  ) {
    if (!(await this.authorization.canReadMessagingCosts(authContext)))
      return null;
    const rows = await this.read<T>(
      authContext,
      messageCostFilterSchema.parse(filter),
      messagingAccountingMessage,
    );

    return rows.map(({ metaObservations, ...message }) => {
      if (!metaObservations?.length) return message;

      const classification =
        classifyAccountingMetaObservations(metaObservations);

      return {
        ...message,
        estimates: message.estimates.map((estimate) =>
          estimate.component === 'META_DIRECT' &&
          estimate.status === 'NEEDS_ESTIMATION'
            ? { ...estimate, classification }
            : estimate,
        ),
      };
    });
  }

  private async read<T>(
    authContext: UserWorkspaceAuthContext,
    filter: z.infer<typeof messageCostFilterSchema>,
    projection: string,
  ) {
    const query = await buildScopedCostMessages(
      this.dataSource.manager,
      this.authorization,
      authContext,
      filter,
    );
    const [sql, parameters] = query.getQueryAndParameters();
    const rows: { report: T }[] = await this.dataSource.query(
      `${messagingAccountingProjection(sql)} ${projection}`,
      parameters,
    );

    return rows.map(({ report }) => report);
  }
}
