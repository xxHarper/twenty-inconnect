import { type QueryRunner } from 'typeorm';

import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

import { leadIdentityTable } from './lead-identity-store';

const reviewTable = '"core"."inconnectLeadIntakeReview"';

// A transport Conversation is preserved when a CRM phone is retired. If it
// subsequently carries inbound traffic, that traffic cannot inherit the old
// record's read authority. The check is correlated in SQL, even before the
// at-least-once F13 review worker receives the inbound event.
export const linkedIntakeIdentityGuardSql = (
  conversationAlias: string,
  operation: 'read' | 'send' = 'read',
) => {
  const conversation = escapeIdentifier(conversationAlias);
  const address = `${conversation}."externalAddressNormalized"`;
  // Transport addresses are already E.164. F13's canonical MX rule also
  // accepts the retired international +521 prefix without changing transport.
  const canonical = `CASE WHEN ${address} ~ '^[+]521[0-9]{10}$' THEN '+52'||substr(${address},5) ELSE ${address} END`;
  const retiredSend = operation === 'send' ? 'OR NOT h.active' : '';

  return `NOT EXISTS (
    SELECT 1 FROM ${leadIdentityTable} h
    WHERE h."workspaceId"=${conversation}."workspaceId"
      AND h."objectMetadataId"=${conversation}."linkedRecordObjectMetadataId"
      AND h.kind='PHONE' AND h.identity=(${canonical})
      AND (h."recordId" IS DISTINCT FROM ${conversation}."linkedRecordId"
        ${retiredSend}
        OR (NOT h.active AND h."lastRetiredAt" IS NULL)
        OR (h."lastRetiredAt" IS NOT NULL
          AND (NOT h.active OR ${conversation}."createdAt" <= h."lastRetiredAt")
          AND EXISTS (SELECT 1 FROM "core"."inconnectMessagingMessage" inbound
            WHERE inbound."workspaceId"=${conversation}."workspaceId"
              AND inbound."conversationId"=${conversation}.id
              AND inbound.direction='INBOUND'
              AND inbound."serverReceivedAt" >= h."lastRetiredAt")))
    ) AND NOT EXISTS (
      SELECT 1 FROM ${reviewTable} review
      JOIN "core"."inconnectMessagingMessage" inbound
        ON inbound."workspaceId"=review."workspaceId" AND inbound.id=review."eventId"
      WHERE review."workspaceId"=${conversation}."workspaceId"
        AND review."objectMetadataId"=${conversation}."linkedRecordObjectMetadataId"
        AND inbound."conversationId"=${conversation}.id
        AND review.reason='LINKED_IDENTITY_REVIEW' AND review."resolvedAt" IS NULL
    )`;
};

export const recordWhatsAppIntakeReview = async (
  runner: Pick<QueryRunner, 'query'>,
  scope: {
    workspaceId: string;
    objectMetadataId: string;
    messageId: string;
    conversationId: string;
  },
  reason:
    | 'HISTORICAL_IDENTITY_REVIEW'
    | 'AMBIGUOUS_IDENTITY'
    | 'IDENTITY_AUTHORITY_INCONSISTENT'
    | 'LINKED_IDENTITY_REVIEW',
) => {
  await runner.query(
    `INSERT INTO ${reviewTable}("workspaceId","objectMetadataId","eventId",reason,"occurredAt","receivedAt")
    SELECT m."workspaceId",$2,m.id,$5,m."effectiveInboundAt",m."serverReceivedAt" FROM "core"."inconnectMessagingMessage" m
    WHERE m."workspaceId"=$1 AND m.id=$3 AND m."conversationId"=$4 AND m.direction='INBOUND'
    ON CONFLICT ("workspaceId","eventId") DO NOTHING`,
    [
      scope.workspaceId,
      scope.objectMetadataId,
      scope.messageId,
      scope.conversationId,
      reason,
    ],
  );
  const rows: { id: string }[] = await runner.query(
    `SELECT "eventId" AS id FROM ${reviewTable} WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 AND "eventId"=$3`,
    [scope.workspaceId, scope.objectMetadataId, scope.messageId],
  );
  if (rows.length !== 1) throw new Error('LEAD_INTAKE_REVIEW_UNAVAILABLE');
};

export const resolveWhatsAppIntakeReview = async (
  runner: Pick<QueryRunner, 'query'>,
  scope: { workspaceId: string; objectMetadataId: string; messageId: string },
) => {
  await runner.query(
    `UPDATE ${reviewTable} SET "resolvedAt"=clock_timestamp() WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 AND "eventId"=$3 AND "resolvedAt" IS NULL`,
    [scope.workspaceId, scope.objectMetadataId, scope.messageId],
  );
};
