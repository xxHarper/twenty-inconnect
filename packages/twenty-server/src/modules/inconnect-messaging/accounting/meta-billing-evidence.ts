import { z } from 'zod';

import { billingInstant } from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { moneyCurrency } from 'src/modules/inconnect-messaging/accounting/messaging-money';
import {
  metaGraphVersion,
  metaId,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

export const metaBillingEvidenceSchema = z.strictObject({
  kind: z.literal('META_GRAPH_WABA_CURRENCY'),
  accountId: metaId,
  currency: moneyCurrency,
  graphVersion: metaGraphVersion,
  observedAt: billingInstant,
  recordedByWorkspaceMemberId: z.uuid(),
});
