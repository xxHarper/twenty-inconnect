import { z } from 'zod';

import { type InconnectMessagingNormalizedWebhook } from 'src/modules/inconnect-messaging/providers/messaging-provider';
import {
  canonicalMetaPhone,
  metaCallbackKey,
  metaId,
  metaWamid,
  verifyMetaToken,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';
import { formatMetaContacts } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-contacts';
import {
  metaPricingReceiptKey,
  normalizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';
import { type InconnectMessagingAttachmentType } from 'src/modules/inconnect-messaging/types/inconnect-messaging-domain.type';

const item = z
  .object({
    id: metaWamid,
    timestamp: z.string().regex(/^[0-9]{1,12}$/),
  })
  .passthrough();

const transportContact = z.object({
  wa_id: z
    .string()
    .regex(/^[1-9][0-9]{6,15}$/)
    .optional(),
  user_id: z.string().max(128).optional(),
});

const messages = z.object({
  messaging_product: z.literal('whatsapp'),
  metadata: z.object({ phone_number_id: metaId }),
  messages: z.array(z.unknown()).default([]),
  statuses: z.array(z.unknown()).default([]),
  contacts: z.array(transportContact).default([]),
});

const envelope = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      id: metaId,
      changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
    }),
  ),
});

const attachmentTypes = new Map<string, InconnectMessagingAttachmentType>([
  ['image', 'IMAGE'],
  ['audio', 'AUDIO'],
  ['video', 'VIDEO'],
  ['document', 'DOCUMENT'],
  ['sticker', 'STICKER'],
]);

const media = z.object({
  id: metaId,
  mime_type: z.string().max(150).optional(),
  caption: z.string().max(4096).optional(),
  filename: z.string().max(255).optional(),
});

const sharedLocation = z.object({
  latitude: z.number().min(-90).max(90).transform(String),
  longitude: z.number().min(-180).max(180).transform(String),
  name: z.string().max(255).optional(),
  address: z.string().max(512).optional(),
});

const statusCodes = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
} as const;

const inbound = item.extend({
  type: z.string(),
  from: z.string().optional(),
  from_user_id: z.string().max(128).optional(),
});
const status = item.extend({
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  recipient_id: z.string(),
  recipient_type: z.string().optional(),
  biz_opaque_callback_data: z.string().max(512).optional(),
  errors: z.array(z.object({ code: z.number().int() })).optional(),
  pricing: z.unknown().optional(),
});

export const normalizeMetaWebhook = (
  payload: unknown,
  receivedAt: Date,
  appSecret: string,
) => {
  const result: {
    wabaId: string;
    phoneNumberId: string;
    events: InconnectMessagingNormalizedWebhook[];
  }[] = [];

  for (const entry of envelope.parse(payload).entry) {
    for (const change of entry.changes) {
      if (change.field !== 'messages') continue;

      const value = messages.parse(change.value);
      const events = [
        ...value.messages.flatMap((message) =>
          normalizeInbound(message, receivedAt, value.contacts),
        ),
        ...value.statuses.flatMap((event) =>
          normalizeStatus(event, receivedAt, appSecret),
        ),
      ];

      result.push({
        wabaId: entry.id,
        phoneNumberId: value.metadata.phone_number_id,
        events,
      });
    }
  }

  return result;
};

const normalizeInbound = (
  input: unknown,
  receivedAt: Date,
  senderContacts: z.infer<typeof transportContact>[],
): InconnectMessagingNormalizedWebhook[] => {
  const data = inbound.parse(input);
  if (data.from === undefined || typeof data.group_id === 'string') return [];
  const phone = canonicalMetaPhone(data.from);

  if (phone === null) return [];

  const matchedWaIds = new Set(
    senderContacts.flatMap(({ wa_id, user_id }) =>
      wa_id !== undefined &&
      (canonicalMetaPhone(wa_id) === phone ||
        (data.from_user_id !== undefined && user_id === data.from_user_id))
        ? [wa_id]
        : [],
    ),
  );
  const waId =
    matchedWaIds.size === 1
      ? [...matchedWaIds][0]
      : data.from.replace(/^\+/, '');
  const location =
    data.type === 'location' ? sharedLocation.parse(data.location) : null;
  const type = attachmentTypes.get(data.type);
  const attachment = type === undefined ? null : media.parse(data[data.type]);
  const contacts =
    data.type === 'contacts' ? formatMetaContacts(data.contacts) : null;
  const text =
    data.type === 'text'
      ? z.object({ body: z.string().max(4096) }).parse(data.text).body
      : (contacts ?? attachment?.caption ?? '');

  if (
    data.type !== 'text' &&
    contacts === null &&
    location === null &&
    type === undefined
  )
    return [];

  const occurredAt = new Date(Number(data.timestamp) * 1000);
  const useProviderTime = occurredAt.getTime() > 0 && occurredAt <= receivedAt;

  return [
    {
      kind: 'INBOUND_MESSAGE',
      idempotencyKey: data.id,
      providerMessageId: data.id,
      externalAddressNormalized: phone,
      waId,
      body: text,
      messageType:
        type ??
        (location !== null
          ? 'LOCATION'
          : contacts !== null
            ? 'CONTACT'
            : 'TEXT'),
      serverReceivedAt: receivedAt.toISOString(),
      providerOccurredAt: occurredAt.toISOString(),
      effectiveInboundAt: (useProviderTime
        ? occurredAt
        : receivedAt
      ).toISOString(),
      timestampSource: useProviderTime ? 'PROVIDER' : 'SERVER',
      attachments:
        attachment === null || type === undefined
          ? []
          : [
              {
                ordinal: 0,
                type,
                providerMediaLocator: attachment.id,
                declaredMimeType: attachment.mime_type?.toLowerCase() ?? null,
                safeFilename:
                  attachment.filename
                    ?.replace(/[^a-zA-Z0-9._-]/g, '_')
                    .replace(/^\.+/, '')
                    .slice(0, 180) || `whatsapp-${data.type}`,
              },
            ],
      providerMetadata: {
        provider: 'META',
        ...(location === null ? {} : { location }),
      },
    },
  ];
};

const normalizeStatus = (
  input: unknown,
  receivedAt: Date,
  appSecret: string,
): InconnectMessagingNormalizedWebhook[] => {
  const parsed = status.safeParse(input);
  if (!parsed.success) return [];
  const data = parsed.data;
  if (data.recipient_type === 'group') return [];
  const recipient = canonicalMetaPhone(data.recipient_id);
  if (recipient === null) return [];
  const opaque = data.biz_opaque_callback_data?.match(
    /^inconnect:([^:]+):[a-f0-9]{64}$/,
  );
  const localId = z.uuid().safeParse(opaque?.[1]);
  const statusKey = `${data.id}:${data.status}:${data.timestamp}`;
  const pricing = normalizeMetaWhatsappPricing(data.pricing);

  return [
    {
      kind: 'STATUS_CALLBACK',
      idempotencyKey:
        pricing === undefined
          ? statusKey
          : metaPricingReceiptKey(statusKey, pricing),
      providerMessageId: data.id,
      localMessageIdHint:
        localId.success &&
        data.biz_opaque_callback_data !== undefined &&
        verifyMetaToken(
          data.biz_opaque_callback_data,
          metaCallbackKey(localId.data, appSecret),
        )
          ? localId.data
          : null,
      originalStatus: data.status,
      normalizedStatus: statusCodes[data.status],
      serverReceivedAt: receivedAt.toISOString(),
      providerOccurredAt: new Date(Number(data.timestamp) * 1000).toISOString(),
      error:
        data.status === 'failed'
          ? { code: data.errors?.[0]?.code ?? null }
          : null,
      correlation: {
        recipientAddressNormalized: recipient,
        reportsDeliveryFailure: true,
      },
      providerMetadata: { provider: 'META' },
      ...(pricing === undefined ? {} : { pricing }),
    },
  ];
};
