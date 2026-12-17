import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { type EntityManager } from 'typeorm';
import { z } from 'zod';

import {
  billingInstant,
  messageFinancialEvidenceSchema,
  type Qualification,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { metaBillingEvidenceSchema } from 'src/modules/inconnect-messaging/accounting/meta-billing-evidence';
import { type costMessageSchema } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-scope';
import {
  MESSAGING_RATE_TABLE,
  timestampText,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';
import {
  metaWhatsappPricingSchema,
  summarizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';
import { META_PRICING_RECEIPT_JOIN } from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';

export const META_DELIVERY_SOURCE_ITEM_PREFIX = 'meta-delivery/';

const metaPricingReference =
  'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/';

// The official standalone markets have country keys. Regional and unmapped
// destinations need their own explicit catalog mapping before qualification.
const standaloneMarkets = new Set([
  'AE',
  'AR',
  'BD',
  'BR',
  'CL',
  'CO',
  'DE',
  'EG',
  'ES',
  'FR',
  'GB',
  'HK',
  'HU',
  'ID',
  'IL',
  'IN',
  'IQ',
  'IT',
  'KW',
  'KZ',
  'LK',
  'MA',
  'MX',
  'MY',
  'NG',
  'NL',
  'NP',
  'OM',
  'PE',
  'PK',
  'PL',
  'QA',
  'RO',
  'RU',
  'SA',
  'SG',
  'TR',
  'UA',
  'ZA',
]);

const deliveryEvidence = z.array(
  z.object({
    receiptId: z.uuid(),
    status: z.string(),
    deliveredAt: billingInstant.nullable(),
    recipient: z.string(),
    correlated: z.literal(true),
    pricing: metaWhatsappPricingSchema,
  }),
);

export const selectMetaDeliveryQualificationEvidence = `SELECT
    receipt.id AS "receiptId", event."originalStatus" AS status,
    ${timestampText('event."providerOccurredAt"')} AS "deliveredAt",
    conversation."externalAddressNormalized" AS recipient,
    COALESCE(receipt."normalizedMetadata"->'correlation'->>'recipientAddressNormalized'=conversation."externalAddressNormalized"
      AND receipt."normalizedMetadata"->>'originalStatus'=event."originalStatus", false) AS correlated,
    receipt."normalizedMetadata"->'pricing' AS pricing
  FROM core."inconnectMessagingMessage" message
  JOIN core."inconnectMessagingConversation" conversation
    ON conversation.id=message."conversationId"
    AND conversation."workspaceId"=message."workspaceId"
    AND conversation."providerConnectionId"=message."providerConnectionId"
  JOIN core."inconnectMessagingProviderStatusEvent" event
    ON event."messageId"=message.id AND event."workspaceId"=message."workspaceId"
  JOIN core."inconnectMessagingWebhookReceipt" receipt
    ON ${META_PRICING_RECEIPT_JOIN}
  WHERE message."workspaceId"=$1 AND message.id=$2 AND message."providerConnectionId"=$3
    AND message.direction='OUTBOUND'
  ORDER BY receipt.id`;

export function deriveMetaDeliveryQualification(
  message: { account: string; providerMessageId: string },
  rawBillingEvidence: unknown,
  rawDeliveryEvidence: unknown,
): Qualification | null {
  const billing = metaBillingEvidenceSchema.safeParse(rawBillingEvidence);
  const observations = deliveryEvidence.safeParse(rawDeliveryEvidence);

  if (
    !billing.success ||
    billing.data.accountId !== message.account ||
    !observations.success ||
    summarizeMetaWhatsappPricing(
      observations.data.map(({ pricing }) => pricing),
    ) !== 'BILLABLE'
  ) {
    return null;
  }

  const deliveries = observations.data.filter(
    ({ status }) => status === 'delivered',
  );
  const [delivery] = deliveries;
  if (deliveries.length !== 1 || delivery.deliveredAt === null) return null;

  const { pricing } = delivery;
  if (
    (pricing.category !== 'marketing' && pricing.category !== 'service') ||
    pricing.pricing_model !== 'PMP' ||
    pricing.type !== 'regular'
  ) {
    return null;
  }

  const phone = parsePhoneNumberFromString(delivery.recipient, {
    extract: false,
  });
  if (
    phone?.country === undefined ||
    phone.number !== delivery.recipient ||
    !phone.isValid() ||
    !standaloneMarkets.has(phone.country)
  ) {
    return null;
  }

  return {
    kind: 'QUALIFICATION',
    classification: 'BILLABLE',
    component: 'META_DIRECT',
    providerAccountId: message.account,
    providerMessageId: message.providerMessageId,
    effectiveAt: delivery.deliveredAt,
    scope: {
      market: phone.country,
      category: pricing.category,
      pricingModel: 'PMP',
      pricingType: 'regular',
      volumeTier: 'NOT_APPLICABLE',
      contract: 'PUBLIC',
      direction: 'OUTBOUND',
      currency: billing.data.currency,
    },
    source: {
      kind: 'PROVIDER_EXPORT',
      reference: metaPricingReference,
      item: `${META_DELIVERY_SOURCE_ITEM_PREFIX}${delivery.receiptId}/waba-currency/${billing.data.graphVersion}/${billing.data.observedAt}`,
      observedAt: delivery.deliveredAt,
    },
  };
}

export async function findMetaDeliveryQualification(
  manager: EntityManager,
  message: z.infer<typeof costMessageSchema>,
): Promise<{ payload: Qualification } | { reason: string }> {
  if (
    message.transport !== 'META' ||
    message.direction !== 'OUTBOUND' ||
    message.account === null ||
    message.providerMessageId === null
  ) {
    return { reason: 'No supported Meta outbound billing evidence' };
  }

  // The share lock keeps the accredited account and same-scope tariff publication
  // stable until the qualification transaction commits.
  const [connection] = await manager.query<{ billing: unknown }[]>(
    `SELECT to_jsonb(connection)->'metaBillingEvidence' AS billing
   FROM core."inconnectMessagingProviderConnection" connection
   WHERE id=$1 AND "workspaceId"=$2 AND provider='META' AND channel='WHATSAPP'
     AND "externalAccountIdentifier"=$3
   FOR SHARE`,
    [message.providerConnectionId, message.workspaceId, message.account],
  );
  const observations: unknown = await manager.query(
    selectMetaDeliveryQualificationEvidence,
    [message.workspaceId, message.id, message.providerConnectionId],
  );
  const evidence = deriveMetaDeliveryQualification(
    {
      account: message.account,
      providerMessageId: message.providerMessageId,
    },
    connection?.billing,
    observations,
  );

  if (evidence === null) {
    return { reason: 'Meta delivery or billing authority is incomplete' };
  }

  const rates = await manager.query<{ sourceKind: string }[]>(
    `SELECT rate.source->>'kind' AS "sourceKind" FROM ${MESSAGING_RATE_TABLE} rate
   WHERE rate."workspaceId"=$1 AND rate."providerConnectionId"=$2
     AND rate.component='META_DIRECT' AND rate.scope=$3::jsonb
     AND rate."effectiveFrom"<=$4::timestamptz
     AND (rate."effectiveUntil" IS NULL OR $4::timestamptz<rate."effectiveUntil")
     AND NOT EXISTS (SELECT 1 FROM ${MESSAGING_RATE_TABLE} successor WHERE successor."supersedesId"=rate.id)
   LIMIT 2`,
    [
      message.workspaceId,
      message.providerConnectionId,
      JSON.stringify(evidence.scope),
      evidence.effectiveAt,
    ],
  );

  if (rates.length !== 1 || rates[0].sourceKind !== 'PROVIDER_EXPORT') {
    return { reason: 'No unique public tariff for the accredited delivery' };
  }

  const payload = messageFinancialEvidenceSchema.parse(evidence);

  if (payload.kind !== 'QUALIFICATION') {
    throw new Error('Expected Meta delivery qualification');
  }

  return { payload };
}
