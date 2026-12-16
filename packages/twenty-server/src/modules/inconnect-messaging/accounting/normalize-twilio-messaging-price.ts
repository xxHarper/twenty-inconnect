import { z } from 'zod';

import {
  financialSource,
  messageFinancialEvidenceSchema,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import {
  monetaryDecimal,
  moneyCurrency,
} from 'src/modules/inconnect-messaging/accounting/messaging-money';

const twilioMessagePrice = z.object({
  sid: z.string().regex(/^(?:SM|MM)[a-fA-F0-9]{32}$/),
  account_sid: z.string().regex(/^AC[a-fA-F0-9]{32}$/),
  api_version: z.literal('2010-04-01'),
  price: monetaryDecimal.nullish(),
  price_unit: z
    .string()
    .transform((value) => value.toUpperCase())
    .pipe(moneyCurrency)
    .nullish(),
});

export const normalizeTwilioMessagingPrice = (
  input: unknown,
  source: z.input<typeof financialSource>,
) => {
  const payload = twilioMessagePrice.parse(input);

  if (payload.price == null || payload.price_unit == null) return null;

  // The API publishes negative debit examples. Positive values need a signed billing explanation.
  const amount = payload.price.startsWith('-')
    ? payload.price.slice(1)
    : payload.price === '0'
      ? '0'
      : null;

  return messageFinancialEvidenceSchema.parse({
    kind: 'OBSERVED',
    component: 'TWILIO_COMBINED',
    coverage: 'UNVERIFIED',
    providerMessageId: payload.sid,
    providerAccountId: payload.account_sid,
    providerAmount: payload.price,
    amount,
    currency: payload.price_unit,
    source: { ...source, kind: 'TWILIO_MESSAGE_RESOURCE' },
  });
};
