import { createHash } from 'node:crypto';

import { z } from 'zod';

const pricingToken = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);

const providerPricingSchema = z.object({
  billable: z.boolean().nullable().catch(null).optional(),
  pricing_model: pricingToken.nullable().catch(null).optional(),
  category: pricingToken.nullable().catch(null).optional(),
  type: pricingToken.nullable().catch(null).optional(),
  subtype: pricingToken.nullable().catch(null).optional(),
});

export const metaWhatsappPricingSchema = z.strictObject({
  billable: z.boolean().nullable().optional(),
  pricing_model: pricingToken.nullable().optional(),
  category: pricingToken.nullable().optional(),
  type: pricingToken.nullable().optional(),
  subtype: pricingToken.nullable().optional(),
  malformed: z.literal(true).optional(),
});

export type MetaWhatsappPricing = z.infer<typeof metaWhatsappPricingSchema>;

export const normalizeMetaWhatsappPricing = (
  input: unknown,
): MetaWhatsappPricing | undefined => {
  if (input === undefined) return undefined;

  const parsed = providerPricingSchema.safeParse(input);

  return parsed.success ? parsed.data : { malformed: true };
};

const PRICING_RECEIPT_SEPARATOR = ':pricing:';
const PRICING_FIELDS = [
  'billable',
  'pricing_model',
  'category',
  'type',
  'subtype',
  'malformed',
] as const;

export const metaPricingReceiptKey = (
  statusKey: string,
  pricing: MetaWhatsappPricing,
): string => {
  const digest = createHash('sha256')
    .update(JSON.stringify(pricing, [...PRICING_FIELDS]))
    .digest('hex');

  return `${statusKey}${PRICING_RECEIPT_SEPARATOR}${digest}`;
};

export const metaDeliveryStatusKey = (receiptKey: string): string =>
  receiptKey.split(PRICING_RECEIPT_SEPARATOR, 1)[0];

const PRICING_CATEGORIES = new Set([
  'authentication',
  'authentication-international',
  'group_marketing',
  'group_service',
  'group_utility',
  'marketing',
  'marketing_lite',
  'referral_conversion',
  'service',
  'utility',
]);

const BILLABLE_BY_TYPE = new Map([
  ['regular', true],
  ['free_customer_service', false],
  ['free_entry_point', false],
  ['free_group_customer_service', false],
]);

type PricingClassification = 'BILLABLE' | 'FREE' | 'UNKNOWN' | 'CONTRADICTORY';

export const classifyMetaWhatsappPricing = (
  pricing: MetaWhatsappPricing,
): PricingClassification => {
  const { billable, pricing_model, category, type, subtype, malformed } =
    pricing;
  const billableByType = type == null ? undefined : BILLABLE_BY_TYPE.get(type);
  const hasFreeServiceSubtype =
    subtype === 'free_tier' || subtype === 'paid_exempt';

  if (
    (typeof billable === 'boolean' &&
      billableByType !== undefined &&
      billable !== billableByType) ||
    (hasFreeServiceSubtype && (billable === true || billableByType === true))
  ) {
    return 'CONTRADICTORY';
  }

  if (
    malformed ||
    pricing_model !== 'PMP' ||
    category == null ||
    !PRICING_CATEGORIES.has(category) ||
    billable === null ||
    billableByType === undefined ||
    (subtype !== undefined && !hasFreeServiceSubtype)
  ) {
    return 'UNKNOWN';
  }

  if (
    hasFreeServiceSubtype &&
    !(
      (type === 'free_customer_service' && category === 'service') ||
      (type === 'free_group_customer_service' && category === 'group_service')
    )
  ) {
    return 'CONTRADICTORY';
  }

  return billableByType ? 'BILLABLE' : 'FREE';
};

export const summarizeMetaWhatsappPricing = (
  observations: MetaWhatsappPricing[],
): PricingClassification | 'NO_EVIDENCE' => {
  if (observations.length === 0) return 'NO_EVIDENCE';

  const classifications = new Set(
    observations.map(classifyMetaWhatsappPricing),
  );
  const hasConflictingFields = PRICING_FIELDS.some(
    (field) =>
      new Set(
        observations
          .map((pricing) => pricing[field])
          .filter((value) => value != null),
      ).size > 1,
  );

  if (
    classifications.has('CONTRADICTORY') ||
    (classifications.has('BILLABLE') && classifications.has('FREE')) ||
    hasConflictingFields
  ) {
    return 'CONTRADICTORY';
  }

  if (classifications.has('UNKNOWN')) return 'UNKNOWN';

  return classifications.has('BILLABLE') ? 'BILLABLE' : 'FREE';
};
