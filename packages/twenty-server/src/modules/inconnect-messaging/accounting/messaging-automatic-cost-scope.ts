import { z } from 'zod';

import {
  MESSAGING_COST_OUTBOX_EVENT,
  MESSAGING_COST_OUTBOX_TABLE,
  MESSAGING_FINANCIAL_EVIDENCE_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import { META_PRICING_RECEIPT_JOIN } from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';

export const costIntentSchema = z.strictObject({
  connectionId: z.uuid(),
  source: z.enum(['MESSAGE', 'META_RECEIPT', 'QUALIFICATION']),
  sourceId: z.uuid(),
});

export const selectClaimedCostIntent = `
  SELECT "immutablePayload" FROM ${MESSAGING_COST_OUTBOX_TABLE}
  WHERE id=$1 AND "leaseToken"=$2 AND "processingState"='COST_PROCESSING'
    AND "eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND "aggregateType"='MESSAGE'
    AND "leaseExpiresAt" > statement_timestamp()`;

export const selectAutomaticCostMessage = `
  SELECT message.id, message."workspaceId", message."providerConnectionId",
    message."providerMessageId", message.direction, connection.provider AS transport,
    connection."externalAccountIdentifier" AS account, intent.id AS "costIntentId"
  FROM ${MESSAGING_COST_OUTBOX_TABLE} intent
  JOIN core."inconnectMessagingMessage" message
    ON message.id=intent."aggregateId" AND message."workspaceId"=intent."workspaceId"
    AND message."providerConnectionId"=$3
  JOIN core."inconnectMessagingConversation" conversation
    ON conversation.id=message."conversationId" AND conversation."workspaceId"=message."workspaceId"
    AND conversation."providerConnectionId"=message."providerConnectionId"
  JOIN core."inconnectMessagingProviderConnection" connection
    ON connection.id=message."providerConnectionId" AND connection."workspaceId"=message."workspaceId"
    AND connection.channel='WHATSAPP' AND connection.provider IN ('META','TWILIO')
  WHERE intent.id=$1 AND intent."leaseToken"=$2 AND intent."processingState"='COST_PROCESSING'
    AND intent."leaseExpiresAt" > statement_timestamp()
    AND intent."eventType"='${MESSAGING_COST_OUTBOX_EVENT}' AND intent."aggregateType"='MESSAGE'
    AND intent."immutablePayload"=jsonb_build_object('connectionId',$3::uuid,'source',$4::text,'sourceId',$5::uuid)
    AND intent."deduplicationKey"=concat('inconnect-messaging:cost:',intent."workspaceId",':',$4::text,':',$5::uuid)
    AND CASE $4::text
      WHEN 'MESSAGE' THEN message.id=$5
      WHEN 'META_RECEIPT' THEN connection.provider='META' AND message.direction='OUTBOUND' AND EXISTS (
        SELECT 1 FROM core."inconnectMessagingProviderStatusEvent" event
        JOIN core."inconnectMessagingWebhookReceipt" receipt ON ${META_PRICING_RECEIPT_JOIN}
        WHERE event."workspaceId"=message."workspaceId" AND event."messageId"=message.id AND receipt.id=$5
      )
      WHEN 'QUALIFICATION' THEN EXISTS (
        SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} evidence
        WHERE evidence.id=$5 AND evidence."workspaceId"=message."workspaceId"
          AND evidence."messageId"=message.id AND evidence."providerConnectionId"=connection.id
          AND evidence.kind='QUALIFICATION' AND evidence.payload->>'kind'='QUALIFICATION'
          AND evidence.payload->>'component'=evidence.component
          AND evidence.payload->>'providerAccountId'=connection."externalAccountIdentifier"
          AND evidence.payload->>'providerMessageId'=message."providerMessageId"
          AND evidence.payload->'scope'->>'direction'=message.direction
          AND ((connection.provider='META' AND evidence.component='META_DIRECT')
            OR (connection.provider='TWILIO' AND evidence.component IN ('META_PASSTHROUGH','TWILIO_HANDLING')))
      )
      ELSE false
    END`;
