import { requestChannels } from '@/settings/communication-channels/communicationChannelsApi';
import { z } from 'zod';

const basePath = '/auth/inconnect-messaging/channels';

const senderSchema = z.object({
  id: z.uuid(),
  channelId: z.uuid(),
  channelName: z.string(),
  name: z.string(),
  number: z.string(),
  inboundReady: z.boolean(),
  outboundReady: z.boolean(),
  canSend: z.boolean(),
});

const conversationSchema = z.object({
  id: z.uuid(),
  senderId: z.uuid().optional(),
  externalAddress: z.string(),
  isLinked: z.boolean(),
  isFavorite: z.boolean(),
  isUnread: z.boolean(),
  isPending: z.boolean(),
  lastInboundAt: z.string().nullable(),
  createdAt: z.string(),
});

const pageSchema = z.object({
  edges: z.array(z.object({ cursor: z.string(), node: conversationSchema })),
  pageInfo: z.object({
    endCursor: z.string().nullable(),
    hasNextPage: z.boolean(),
  }),
});

export type MessagingSender = z.infer<typeof senderSchema>;
export type MessagingChannelPage = z.infer<typeof pageSchema>;
export type MessagingConversationFilters = {
  channelId?: string;
  senderId?: string;
  workState: string;
  search?: string;
  after?: string;
};
type RecordTarget = { objectMetadataId: string; recordId: string };

const query = (values: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(values).flatMap(([key, value]) =>
      value ? [[key, value]] : [],
    ),
  );

export const fetchMessagingSenderDirectory = (signal: AbortSignal) =>
  requestChannels(
    z.object({ activated: z.boolean(), senders: z.array(senderSchema) }),
    signal,
    '/senders',
    undefined,
    basePath,
  );

export const fetchMessagingChannelPage = (
  filters: MessagingConversationFilters,
  signal: AbortSignal,
) =>
  requestChannels(
    pageSchema,
    signal,
    `/conversations?${query(filters)}`,
    undefined,
    basePath,
  );

export const fetchMessagingConversationSender = (
  conversationId: string,
  signal: AbortSignal,
) =>
  requestChannels(
    conversationSchema.nullable(),
    signal,
    `/conversations/${conversationId}`,
    undefined,
    basePath,
  );

export const fetchContextualMessagingSenders = (
  record: RecordTarget,
  signal: AbortSignal,
) =>
  requestChannels(
    z.array(senderSchema),
    signal,
    `/contextual-senders?${query(record)}`,
    undefined,
    basePath,
  );

export const openContextualMessagingConversation = (
  record: RecordTarget,
  senderId: string,
  signal: AbortSignal,
  confirmLinkExisting?: true,
) =>
  requestChannels(
    z.union([
      z.object({ conversationId: z.uuid() }),
      z.object({ requiresLinkConfirmation: z.literal(true) }),
    ]),
    signal,
    '/open-conversation',
    {
      method: 'POST',
      body: { ...record, senderId, confirmLinkExisting },
    },
    basePath,
  );

const uploadSchema = z.object({
  uploadId: z.uuid(),
  state: z.string(),
  filename: z.string(),
  contentType: z.string().nullish(),
  uploadUrl: z.string().nullish(),
  uploadContentType: z.string().nullish(),
});

export const createConversationUpload = (
  input: {
    conversationId: string;
    clientUploadId: string;
    filename: string;
    size: number;
    type: string;
  },
  signal: AbortSignal,
) =>
  requestChannels(
    uploadSchema,
    signal,
    '/outbound-uploads',
    { method: 'POST', body: input },
    basePath,
  );
