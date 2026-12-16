import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { getTokenPair } from '@/apollo/utils/getTokenPair';
import { z } from 'zod';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

const optionSchema = z.object({ id: z.uuid(), name: z.string() });

const channelSchema = optionSchema.extend({
  description: z.string().nullable(),
  isActive: z.boolean(),
  revision: z.string().regex(/^[1-9][0-9]*$/),
  teamIds: z.array(z.uuid()),
  workspaceMemberIds: z.array(z.uuid()),
});

const settingsSchema = z.object({
  channels: z.array(channelSchema),
  teams: z.array(optionSchema),
  members: z.array(optionSchema.extend({ email: z.string().nullable() })),
});

const errorSchema = z.object({ code: z.string() });

export type CommunicationChannelSettings = z.infer<typeof settingsSchema>;
export type CommunicationChannel = z.infer<typeof channelSchema>;
export type CommunicationChannelDraft = Pick<
  CommunicationChannel,
  'name' | 'description' | 'isActive' | 'teamIds' | 'workspaceMemberIds'
>;

export class CommunicationChannelsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Communication channels request failed');
  }
}

export const requestChannels = async <Data>(
  schema: z.ZodType<Data>,
  signal: AbortSignal,
  path = '',
  options?: {
    method: 'POST' | 'PUT';
    body: object;
  },
  basePath = '/auth/inconnect-communication-channels',
): Promise<Data> => {
  const headers = new Headers();
  const token = getIsCookieAuthActive()
    ? undefined
    : getTokenPair()?.accessOrWorkspaceAgnosticToken?.token;

  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options) headers.set('Content-Type', 'application/json');

  const response = await fetch(
    `${REACT_APP_SERVER_BASE_URL}${basePath}${path}`,
    {
      method: options?.method ?? 'GET',
      body: options ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers,
      signal,
    },
  );

  if (!response.ok) {
    const error = errorSchema.safeParse(
      await response.json().catch(() => null),
    );

    throw new CommunicationChannelsApiError(response.status, error.data?.code);
  }

  return schema.parse(await response.json());
};

export const fetchCommunicationChannels = (signal: AbortSignal) =>
  requestChannels(settingsSchema, signal);

export const saveCommunicationChannel = (
  draft: CommunicationChannelDraft,
  channel: CommunicationChannel | null,
  signal: AbortSignal,
) =>
  requestChannels(
    z.object({ id: z.uuid() }),
    signal,
    channel ? `/${encodeURIComponent(channel.id)}` : '',
    channel
      ? { method: 'PUT', body: { ...draft, revision: channel.revision } }
      : { method: 'POST', body: draft },
  );

const voiceLineDraftSchema = z.object({
  name: z.string(),
  number: z.string(),
  connectionKey: z.string(),
  isActive: z.boolean(),
  inbound: z.boolean(),
  outbound: z.boolean(),
});

const voiceLineSchema = voiceLineDraftSchema.extend({
  id: z.uuid(),
  revision: z.string().regex(/^[1-9][0-9]*$/),
  readiness: z.object({ inbound: z.boolean(), outbound: z.boolean() }),
});

const channelVoiceSettingsSchema = z.object({
  lines: z.array(voiceLineSchema),
  connections: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      existingNumber: z.string().nullable(),
    }),
  ),
});

export type ChannelVoiceSettings = z.infer<typeof channelVoiceSettingsSchema>;
export type ChannelVoiceLine = z.infer<typeof voiceLineSchema>;
export type ChannelVoiceLineDraft = z.infer<typeof voiceLineDraftSchema>;

const voiceLinesPath = (channelId: string) =>
  `/${encodeURIComponent(channelId)}/voice-lines`;

export const fetchChannelVoiceLines = (
  channelId: string,
  signal: AbortSignal,
) =>
  requestChannels(
    channelVoiceSettingsSchema,
    signal,
    voiceLinesPath(channelId),
  );

export const saveChannelVoiceLine = (
  channelId: string,
  draft: ChannelVoiceLineDraft,
  line: ChannelVoiceLine | null,
  signal: AbortSignal,
) =>
  requestChannels(
    channelVoiceSettingsSchema,
    signal,
    `${voiceLinesPath(channelId)}${line ? `/${encodeURIComponent(line.id)}` : ''}`,
    line
      ? { method: 'PUT', body: { ...draft, revision: line.revision } }
      : { method: 'POST', body: draft },
  );
