import { z } from 'zod';

import {
  monetaryDecimal,
  moneyCurrency,
} from 'src/modules/inconnect-messaging/accounting/messaging-money';

export const ACCOUNTING_COMPONENTS = [
  'META_DIRECT',
  'META_PASSTHROUGH',
  'TWILIO_HANDLING',
  'TWILIO_COMBINED',
] as const;
export const estimableComponent = z.enum([
  'META_DIRECT',
  'META_PASSTHROUGH',
  'TWILIO_HANDLING',
]);
export type AccountingComponent = (typeof ACCOUNTING_COMPONENTS)[number];
export type EstimableComponent = z.infer<typeof estimableComponent>;
export type Transport = 'META' | 'TWILIO';

export const accountingComponents = {
  META_DIRECT: { transport: 'META', economicOrigin: 'META', billedBy: 'META' },
  META_PASSTHROUGH: {
    transport: 'TWILIO',
    economicOrigin: 'META',
    billedBy: 'TWILIO',
  },
  TWILIO_HANDLING: {
    transport: 'TWILIO',
    economicOrigin: 'TWILIO',
    billedBy: 'TWILIO',
  },
  TWILIO_COMBINED: {
    transport: 'TWILIO',
    economicOrigin: 'UNALLOCATED',
    billedBy: 'TWILIO',
  },
} as const;

export const componentsForTransport = (
  transport: Transport,
): EstimableComponent[] =>
  transport === 'META'
    ? ['META_DIRECT']
    : ['META_PASSTHROUGH', 'TWILIO_HANDLING'];

export const billingInstant = z.iso
  .datetime()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/)
  .transform((value) => {
    const [seconds, micros = ''] = value.slice(0, -1).split('.');

    return `${seconds}.${micros.padEnd(6, '0')}Z`;
  });

const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/);
const dimension = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const direction = z.enum(['INBOUND', 'OUTBOUND']);
const tariffScope = z.strictObject({
  market: z.string().regex(/^(?:[A-Z]{2}|GLOBAL|REGION-[A-Z0-9-]{1,24})$/),
  category: dimension,
  pricingModel: dimension,
  pricingType: dimension,
  volumeTier: dimension,
  contract: dimension,
  direction,
  currency: moneyCurrency,
});

export const financialSource = z.strictObject({
  kind: z.enum([
    'CONTRACT',
    'PROVIDER_EXPORT',
    'TWILIO_MESSAGE_RESOURCE',
    'META_PRICING_ANALYTICS',
    'INVOICE_LINE',
  ]),
  reference,
  item: reference,
  observedAt: billingInstant,
});

export const messagingTariffSchema = z
  .strictObject({
    component: estimableComponent,
    scope: tariffScope,
    amount: monetaryDecimal.refine((value) => !value.startsWith('-')),
    effectiveFrom: billingInstant,
    effectiveUntil: billingInstant.nullable(),
    source: financialSource,
    version: dimension,
    supersedesId: z.uuid().optional(),
  })
  .refine(
    (rate) =>
      rate.effectiveUntil === null || rate.effectiveFrom < rate.effectiveUntil,
  );

export type MessagingTariff = z.infer<typeof messagingTariffSchema>;
export type TariffScope = z.infer<typeof tariffScope>;

const messageIdentity = {
  providerMessageId: z.string().min(1).max(500),
  providerAccountId: z.string().min(1).max(100),
  source: financialSource,
  supersedesId: z.uuid().optional(),
};

export const messageFinancialEvidenceSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      ...messageIdentity,
      kind: z.literal('QUALIFICATION'),
      component: estimableComponent,
      classification: z.enum(['FREE', 'BILLABLE']).nullable(),
      scope: tariffScope,
      effectiveAt: billingInstant.nullable(),
    }),
    z.strictObject({
      ...messageIdentity,
      kind: z.enum(['OBSERVED', 'RECONCILED']),
      component: z.enum(ACCOUNTING_COMPONENTS),
      amount: monetaryDecimal.nullable(),
      providerAmount: monetaryDecimal.optional(),
      currency: moneyCurrency,
      coverage: z.enum(['COMPONENT', 'TOTAL', 'UNVERIFIED']),
    }),
  ])
  .superRefine((evidence, context) => {
    const valid =
      evidence.source.kind !== 'META_PRICING_ANALYTICS' &&
      (evidence.kind === 'QUALIFICATION'
        ? ['CONTRACT', 'PROVIDER_EXPORT', 'INVOICE_LINE'].includes(
            evidence.source.kind,
          )
        : evidence.source.kind !== 'CONTRACT' &&
          (evidence.kind !== 'RECONCILED' ||
            evidence.source.kind === 'INVOICE_LINE') &&
          (evidence.component === 'TWILIO_COMBINED'
            ? evidence.coverage !== 'COMPONENT'
            : evidence.coverage === 'COMPONENT') &&
          (evidence.amount !== null ||
            evidence.source.kind === 'TWILIO_MESSAGE_RESOURCE') &&
          (evidence.source.kind !== 'TWILIO_MESSAGE_RESOURCE' ||
            (evidence.kind === 'OBSERVED' &&
              evidence.component === 'TWILIO_COMBINED' &&
              evidence.coverage === 'UNVERIFIED' &&
              evidence.providerAmount !== undefined &&
              evidence.amount ===
                (evidence.providerAmount.startsWith('-')
                  ? evidence.providerAmount.slice(1)
                  : evidence.providerAmount === '0'
                    ? '0'
                    : null))));

    if (!valid)
      context.addIssue({
        code: 'custom',
        message: 'Invalid financial evidence scope or source',
      });
  });

export type MessageFinancialEvidence = z.infer<
  typeof messageFinancialEvidenceSchema
>;
export type Qualification = Extract<
  MessageFinancialEvidence,
  { kind: 'QUALIFICATION' }
>;
export type MonetaryEvidence = Extract<
  MessageFinancialEvidence,
  { kind: 'OBSERVED' | 'RECONCILED' }
>;

export const providerAggregateSchema = z
  .strictObject({
    source: financialSource,
    providerAccountId: reference,
    component: z.enum(ACCOUNTING_COMPONENTS),
    periodFrom: billingInstant,
    periodUntil: billingInstant,
    granularity: z.enum(['HALF_HOUR', 'DAILY', 'MONTHLY', 'INVOICE_PERIOD']),
    dimensions: z.strictObject({
      sender: reference.optional(),
      country: dimension.optional(),
      pricingCategory: dimension.optional(),
      pricingType: dimension.optional(),
      tier: dimension.optional(),
    }),
    amount: monetaryDecimal,
    currency: moneyCurrency,
    volume: z
      .string()
      .regex(/^(?:0|[1-9][0-9]{0,19})$/)
      .optional(),
    supersedesId: z.uuid().optional(),
  })
  .refine(
    (value) =>
      value.periodFrom < value.periodUntil &&
      ['META_PRICING_ANALYTICS', 'INVOICE_LINE', 'PROVIDER_EXPORT'].includes(
        value.source.kind,
      ) &&
      (value.source.kind !== 'META_PRICING_ANALYTICS' ||
        value.component === 'META_DIRECT'),
  );
