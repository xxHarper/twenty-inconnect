import { ConflictException } from '@nestjs/common';

import { createHash } from 'node:crypto';
import { type EntityManager } from 'typeorm';
import { type z } from 'zod';

import { META_DELIVERY_SOURCE_ITEM_PREFIX } from 'src/modules/inconnect-messaging/accounting/derive-meta-delivery-qualification';
import {
  accountingComponents,
  type messageFinancialEvidenceSchema,
  type providerAggregateSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { MESSAGING_FINANCIAL_EVIDENCE_TABLE } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';

export const accountingFingerprint = (facts: unknown) =>
  createHash('sha256').update(JSON.stringify(facts)).digest('hex');

type Evidence =
  | z.infer<typeof messageFinancialEvidenceSchema>
  | (z.infer<typeof providerAggregateSchema> & { kind: 'AGGREGATE' });

type HumanOrigin = { workspaceMemberId: string };
type TechnicalOrigin = { outboxEventId: string };
type EvidenceOrigin = HumanOrigin | TechnicalOrigin;
type StoredEvidence = { id: string };

export function appendFinancialEvidence(
  manager: EntityManager,
  workspaceId: string,
  connectionId: string,
  messageId: string | null,
  evidence: Evidence,
  origin: HumanOrigin,
  messageScope?: [string, unknown[]],
): Promise<StoredEvidence>;
export function appendFinancialEvidence(
  manager: EntityManager,
  workspaceId: string,
  connectionId: string,
  messageId: string,
  evidence: Evidence,
  origin: TechnicalOrigin,
  messageScope: [string, unknown[]],
): Promise<StoredEvidence | null>;
export async function appendFinancialEvidence(
  manager: EntityManager,
  workspaceId: string,
  connectionId: string,
  messageId: string | null,
  evidence: Evidence,
  origin: EvidenceOrigin,
  messageScope?: [string, unknown[]],
) {
  const technical = 'outboxEventId' in origin;
  if (
    technical &&
    (!messageScope ||
      messageId === null ||
      evidence.kind !== 'QUALIFICATION' ||
      evidence.component !== 'META_DIRECT' ||
      evidence.classification !== 'BILLABLE' ||
      evidence.scope?.direction !== 'OUTBOUND' ||
      evidence.source.kind !== 'PROVIDER_EXPORT' ||
      !evidence.source.item.startsWith(META_DELIVERY_SOURCE_ITEM_PREFIX) ||
      evidence.supersedesId !== undefined)
  ) {
    throw new Error(
      'Automatic qualification requires scoped Meta delivery evidence',
    );
  }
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
    technical ? null : origin.workspaceMemberId,
  ];
  if (technical) values.push(origin.outboxEventId);

  const scopeSql = messageScope
    ? `EXISTS (SELECT 1 FROM (${messageScope[0].replace(
        /\$(\d+)/g,
        (_, position: string) => `$${Number(position) + values.length}`,
      )}) visible WHERE visible.id=$3 AND visible."workspaceId"=$1 AND visible."providerConnectionId"=$2${technical ? ' AND visible."costIntentId"=$14' : ''})`
    : 'TRUE';
  const rows: { id: string; fingerprint: string }[] = await manager.query(
    `WITH authorized AS (SELECT 1 WHERE ${scopeSql}), inserted AS (
        INSERT INTO ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} ("workspaceId", "providerConnectionId", "messageId",
          component, kind, amount, currency, coverage, payload, "sourceKey", fingerprint, "supersedesId", "recordedByWorkspaceMemberId"${technical ? ',"automaticOutboxEventId"' : ''})
        SELECT $1,$2,$3,$4,$5,$6::numeric,$7,$8,$9::jsonb,$10,$11,$12,$13${technical ? ',$14' : ''} FROM authorized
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

  if (!stored || stored.fingerprint !== fingerprint) {
    if (technical) return null;

    throw new ConflictException(
      'Evidence cannot be appended with this identity or scope',
    );
  }

  return { id: stored.id };
}
