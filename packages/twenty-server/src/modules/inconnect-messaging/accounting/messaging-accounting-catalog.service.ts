import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { createHash } from 'node:crypto';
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
  buildScopedCostMessages,
  costMessageSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import {
  MESSAGING_FINANCIAL_EVIDENCE_TABLE,
  MESSAGING_RATE_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

export const accountingFingerprint = (facts: unknown) =>
  createHash('sha256').update(JSON.stringify(facts)).digest('hex');

const connectionSchema = z.object({
  id: z.uuid(),
  provider: z.enum(['META', 'TWILIO']),
  account: z.string().nullable(),
  sender: z.string().nullable(),
});
type Evidence =
  | z.infer<typeof messageFinancialEvidenceSchema>
  | (z.infer<typeof providerAggregateSchema> & { kind: 'AGGREGATE' });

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
    await this.requireMessageManagement(authContext);
    const evidence = messageFinancialEvidenceSchema.parse(input);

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

      return this.appendEvidence(
        manager,
        authContext,
        message.providerConnectionId,
        message.id,
        evidence,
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

      return this.appendEvidence(manager, authContext, connection.id, null, {
        ...aggregate,
        kind: 'AGGREGATE',
      });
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

  private async appendEvidence(
    manager: EntityManager,
    authContext: UserWorkspaceAuthContext,
    connectionId: string,
    messageId: string | null,
    evidence: Evidence,
    messageScope?: [string, unknown[]],
  ) {
    const workspaceId = authContext.workspace.id;
    const sourceKey = accountingFingerprint([
      accountingComponents[evidence.component].transport,
      evidence.providerAccountId,
      evidence.source.kind,
      evidence.source.reference,
      evidence.source.item,
    ]);
    const fingerprint = accountingFingerprint([
      connectionId,
      messageId,
      evidence,
    ]);
    const values: unknown[] = [
      workspaceId,
      connectionId,
      messageId,
      evidence.component,
      evidence.kind,
      'amount' in evidence ? evidence.amount : null,
      'currency' in evidence ? evidence.currency : null,
      'coverage' in evidence ? evidence.coverage : null,
      JSON.stringify(evidence),
      sourceKey,
      fingerprint,
      evidence.supersedesId ?? null,
      authContext.workspaceMemberId,
    ];
    const scopeSql = messageScope
      ? `EXISTS (SELECT 1 FROM (${messageScope[0].replace(
          /\$(\d+)/g,
          (_, position: string) => `$${Number(position) + values.length}`,
        )}) visible WHERE visible.id=$3 AND visible."workspaceId"=$1 AND visible."providerConnectionId"=$2)`
      : 'TRUE';
    const rows: { id: string; fingerprint: string }[] = await manager.query(
      `WITH authorized AS (SELECT 1 WHERE ${scopeSql}), inserted AS (
        INSERT INTO ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} ("workspaceId", "providerConnectionId", "messageId",
          component, kind, amount, currency, coverage, payload, "sourceKey", fingerprint, "supersedesId", "recordedByWorkspaceMemberId")
        SELECT $1,$2,$3,$4,$5,$6::numeric,$7,$8,$9::jsonb,$10,$11,$12,$13 FROM authorized
        WHERE ($12::uuid IS NULL OR EXISTS (
          SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} prior
          WHERE prior.id=$12 AND prior."workspaceId"=$1 AND prior."providerConnectionId"=$2
            AND prior."messageId" IS NOT DISTINCT FROM $3 AND prior.component=$4 AND prior.kind=$5
            AND ($5 <> 'AGGREGATE' OR
              (prior.payload - '{source,amount,supersedesId}'::text[]) = ($9::jsonb - '{source,amount,supersedesId}'::text[]))
            AND NOT EXISTS (SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} successor WHERE successor."supersedesId"=prior.id)
        )) ON CONFLICT ("workspaceId", "sourceKey") DO NOTHING RETURNING id, fingerprint
      ) SELECT id, fingerprint FROM inserted
        UNION ALL SELECT id, fingerprint FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE}
        WHERE "workspaceId"=$1 AND "sourceKey"=$10 AND EXISTS (SELECT 1 FROM authorized)
          AND NOT EXISTS (SELECT 1 FROM inserted)`,
      [...values, ...(messageScope?.[1] ?? [])],
    );
    const stored = rows[0];

    if (!stored || stored.fingerprint !== fingerprint)
      throw new ConflictException(
        'Evidence cannot be appended with this identity or scope',
      );

    return { id: stored.id };
  }
}
