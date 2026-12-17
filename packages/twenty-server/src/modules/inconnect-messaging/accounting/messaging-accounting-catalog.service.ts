import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  accountingComponents,
  messageFinancialEvidenceSchema,
  messagingTariffSchema,
  providerAggregateSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import {
  findMetaDeliveryQualification,
  META_DELIVERY_SOURCE_ITEM_PREFIX,
} from 'src/modules/inconnect-messaging/accounting/derive-meta-delivery-qualification';
import {
  buildScopedCostMessages,
  costMessageSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import { MESSAGING_RATE_TABLE } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import {
  accountingFingerprint,
  appendFinancialEvidence,
} from 'src/modules/inconnect-messaging/accounting/messaging-financial-evidence-store';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

const connectionSchema = z.object({
  id: z.uuid(),
  provider: z.enum(['META', 'TWILIO']),
  account: z.string().nullable(),
  sender: z.string().nullable(),
});
@Injectable()
export class MessagingAccountingCatalogService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
  ) {}

  async listConnections(authContext: UserWorkspaceAuthContext, after?: string) {
    await this.requireManage(authContext);
    const rows: { id: string; displayName: string; provider: string }[] =
      await this.dataSource.query(
        `SELECT id, "displayName", provider FROM core."inconnectMessagingProviderConnection"
       WHERE "workspaceId"=$1 AND channel='WHATSAPP' AND provider IN ('META','TWILIO')
         AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 26`,
        [authContext.workspace.id, z.uuid().optional().parse(after) ?? null],
      );

    return {
      nodes: rows.slice(0, 25),
      nextCursor: rows.length > 25 ? rows[24].id : null,
    };
  }

  async listTariffs<T>(
    authContext: UserWorkspaceAuthContext,
    providerConnectionId: string,
    after?: string,
  ) {
    await this.requireManage(authContext);
    const rows: (T & { id: string })[] = await this.dataSource.query(
      `SELECT rate.id, rate.version, rate.component, rate.amount::text,
         to_char(rate."effectiveFrom" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveFrom",
         to_char(rate."effectiveUntil" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveUntil",
         rate."supersedesId", rate.scope, rate.source,
         EXISTS (SELECT 1 FROM ${MESSAGING_RATE_TABLE} successor WHERE successor."supersedesId"=rate.id) AS superseded
       FROM ${MESSAGING_RATE_TABLE} rate
       JOIN core."inconnectMessagingProviderConnection" connection
         ON connection.id=rate."providerConnectionId" AND connection."workspaceId"=rate."workspaceId"
       WHERE rate."workspaceId"=$1 AND rate."providerConnectionId"=$2 AND connection.channel='WHATSAPP'
         AND ($3::uuid IS NULL OR rate.id > $3) ORDER BY rate.id LIMIT 26`,
      [
        authContext.workspace.id,
        z.uuid().parse(providerConnectionId),
        z.uuid().optional().parse(after) ?? null,
      ],
    );

    return {
      nodes: rows.slice(0, 25),
      nextCursor: rows.length > 25 ? rows[24].id : null,
    };
  }

  // The internal operator supplies a connection resource and accredited contract evidence.
  async publishRate(
    authContext: UserWorkspaceAuthContext,
    providerConnectionId: string,
    input: unknown,
  ) {
    await this.requireManage(authContext);
    const tariff = messagingTariffSchema.parse(input);
    const workspaceId = authContext.workspace.id;
    const fingerprint = accountingFingerprint(tariff);

    if (!['CONTRACT', 'PROVIDER_EXPORT'].includes(tariff.source.kind))
      throw new BadRequestException(
        'A tariff requires a contract or accredited provider rate source',
      );

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const connection = await this.lockConnection(
        manager,
        workspaceId,
        providerConnectionId,
      );
      await this.requireManage(authContext);

      if (
        connection.provider !== accountingComponents[tariff.component].transport
      )
        throw new BadRequestException('Incompatible financial component');

      const existingRows: { id: string; fingerprint: string }[] =
        await manager.query(
          `SELECT id, fingerprint FROM ${MESSAGING_RATE_TABLE}
         WHERE "workspaceId"=$1 AND "providerConnectionId"=$2 AND component=$3 AND scope=$4::jsonb AND version=$5`,
          [
            workspaceId,
            providerConnectionId,
            tariff.component,
            JSON.stringify(tariff.scope),
            tariff.version,
          ],
        );
      const existing = existingRows[0];

      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw new ConflictException(
            'Tariff version already identifies different content',
          );

        return { id: existing.id };
      }

      const rows: { id: string }[] = await manager.query(
        `INSERT INTO ${MESSAGING_RATE_TABLE} ("workspaceId", "providerConnectionId", component, scope, version, amount,
          "effectiveFrom", "effectiveUntil", source, "supersedesId", fingerprint, "recordedByWorkspaceMemberId")
         VALUES ($1,$2,$3,$4::jsonb,$5,$6::numeric,$7::timestamptz,$8::timestamptz,$9::jsonb,$10,$11,$12) RETURNING id`,
        [
          workspaceId,
          providerConnectionId,
          tariff.component,
          JSON.stringify(tariff.scope),
          tariff.version,
          tariff.amount,
          tariff.effectiveFrom,
          tariff.effectiveUntil,
          JSON.stringify(tariff.source),
          tariff.supersedesId ?? null,
          fingerprint,
          authContext.workspaceMemberId,
        ],
      );

      return rows[0];
    });
  }

  async recordMessageEvidence(
    authContext: UserWorkspaceAuthContext,
    messageId: string,
    input: unknown,
  ) {
    return this.recordScopedMessageEvidence(
      authContext,
      messageId,
      async () => {
        const evidence = messageFinancialEvidenceSchema.parse(input);

        if (
          evidence.source.kind === 'PROVIDER_EXPORT' &&
          evidence.source.item.startsWith(META_DELIVERY_SOURCE_ITEM_PREFIX)
        ) {
          throw new BadRequestException(
            'Meta delivery qualification must be derived',
          );
        }

        return evidence;
      },
    );
  }

  async qualifyDeliveredMetaMessage(
    authContext: UserWorkspaceAuthContext,
    messageId: string,
  ) {
    return this.recordScopedMessageEvidence(
      authContext,
      messageId,
      async (manager, message) => {
        const result = await findMetaDeliveryQualification(manager, message);

        if ('reason' in result) throw new ConflictException(result.reason);

        return result.payload;
      },
    );
  }

  private async recordScopedMessageEvidence(
    authContext: UserWorkspaceAuthContext,
    messageId: string,
    resolveEvidence: (
      manager: EntityManager,
      message: z.infer<typeof costMessageSchema>,
    ) => Promise<z.infer<typeof messageFinancialEvidenceSchema>>,
  ) {
    await this.requireMessageManagement(authContext);

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const filter = { messageId: z.uuid().parse(messageId) };
      const query = await buildScopedCostMessages(
        manager,
        this.authorization,
        authContext,
        filter,
      );
      const candidate = await query
        .setLock('pessimistic_write', undefined, ['message'])
        .getRawOne();

      if (!candidate) throw new NotFoundException();

      const message = costMessageSchema.parse(candidate);
      const evidence = await resolveEvidence(manager, message);

      if (
        message.account !== evidence.providerAccountId ||
        message.providerMessageId !== evidence.providerMessageId ||
        message.transport !==
          accountingComponents[evidence.component].transport ||
        (evidence.kind === 'QUALIFICATION' &&
          evidence.scope.direction !== message.direction)
      ) {
        throw new BadRequestException(
          'Evidence does not identify this provider message',
        );
      }

      await this.requireMessageManagement(authContext);
      const scope = await buildScopedCostMessages(
        manager,
        this.authorization,
        authContext,
        filter,
      );

      return appendFinancialEvidence(
        manager,
        authContext.workspace.id,
        message.providerConnectionId,
        message.id,
        evidence,
        { workspaceMemberId: authContext.workspaceMemberId },
        scope.getQueryAndParameters(),
      );
    });
  }

  // Account aggregates stay in the accounting ledger and never become message costs.
  async recordProviderAggregate(
    authContext: UserWorkspaceAuthContext,
    providerConnectionId: string,
    input: unknown,
  ) {
    await this.requireManage(authContext);
    const aggregate = providerAggregateSchema.parse(input);
    const workspaceId = authContext.workspace.id;

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const connection = await this.lockConnection(
        manager,
        workspaceId,
        providerConnectionId,
      );
      await this.requireManage(authContext);

      if (
        aggregate.providerAccountId !== connection.account ||
        accountingComponents[aggregate.component].transport !==
          connection.provider ||
        (aggregate.dimensions.sender !== undefined &&
          aggregate.dimensions.sender !== connection.sender)
      ) {
        throw new BadRequestException(
          'Evidence does not identify this billing scope',
        );
      }

      return appendFinancialEvidence(
        manager,
        workspaceId,
        connection.id,
        null,
        { ...aggregate, kind: 'AGGREGATE' },
        { workspaceMemberId: authContext.workspaceMemberId },
      );
    });
  }

  private async requireManage(authContext: UserWorkspaceAuthContext) {
    if (!(await this.authorization.canManageMessagingPricing(authContext)))
      throw new ForbiddenException();
  }

  private async requireMessageManagement(
    authContext: UserWorkspaceAuthContext,
  ) {
    await this.requireManage(authContext);
    if (!(await this.authorization.canReadMessagingCosts(authContext)))
      throw new ForbiddenException();
  }

  private async lockConnection(
    manager: EntityManager,
    workspaceId: string,
    providerConnectionId: string,
  ) {
    const rows: unknown[] = await manager.query(
      `SELECT id, provider, "externalAccountIdentifier" AS account,
        "providerSenderOrServiceIdentifier" AS sender FROM core."inconnectMessagingProviderConnection"
      WHERE id=$1 AND "workspaceId"=$2 AND channel='WHATSAPP' AND provider IN ('META','TWILIO') FOR UPDATE`,
      [z.uuid().parse(providerConnectionId), workspaceId],
    );

    if (rows.length !== 1) throw new NotFoundException();

    return connectionSchema.parse(rows[0]);
  }
}
