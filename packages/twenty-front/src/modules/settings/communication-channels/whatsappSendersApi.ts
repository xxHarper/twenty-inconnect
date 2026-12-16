import { requestChannels } from '@/settings/communication-channels/communicationChannelsApi';
import { z } from 'zod';

const senderSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  number: z.string(),
  isActive: z.boolean(),
  inbound: z.boolean(),
  outbound: z.boolean(),
  verified: z.boolean(),
  revision: z.string(),
  routingKey: z.string(),
  provider: z.enum(['TWILIO', 'META']).default('TWILIO'),
  metaAppId: z.string().optional(),
  wabaId: z.string().optional(),
  phoneNumberId: z.string().optional(),
  readiness: z.object({ inbound: z.boolean(), outbound: z.boolean() }),
});

const settingsSchema = z.object({
  activated: z.boolean(),
  metaApplications: z
    .array(
      z.object({
        appId: z.string(),
        revision: z.string(),
        routingKey: z.uuid(),
        graphVersion: z.enum(['v24.0', 'v25.0']),
      }),
    )
    .default([]),
  senders: z.array(senderSchema),
  connections: z.array(
    senderSchema.pick({ id: true, name: true, number: true }),
  ),
});

export type WhatsappSender = z.infer<typeof senderSchema>;
export type WhatsappSenderSettings = z.infer<typeof settingsSchema>;
export type WhatsappSenderDraft = Pick<
  WhatsappSender,
  'name' | 'isActive' | 'inbound' | 'outbound' | 'verified'
>;

const sendersPath = (channelId: string) => `/${channelId}/whatsapp-senders`;

export const fetchWhatsappSenders = (channelId: string, signal: AbortSignal) =>
  requestChannels(settingsSchema, signal, sendersPath(channelId));

export const saveWhatsappSender = (
  channelId: string,
  body: object,
  senderId: string | null,
  signal: AbortSignal,
) =>
  requestChannels(
    z.object({ id: z.uuid() }),
    signal,
    senderId === null
      ? sendersPath(channelId)
      : `${sendersPath(channelId)}/${senderId}`,
    {
      method: senderId === null ? 'POST' : 'PUT',
      body,
    },
  );

export const activateWhatsappChannels = (signal: AbortSignal) =>
  requestChannels(
    z.object({ activated: z.literal(true) }),
    signal,
    '/messaging/activate',
    {
      method: 'POST',
      body: { confirm: true },
    },
  );
