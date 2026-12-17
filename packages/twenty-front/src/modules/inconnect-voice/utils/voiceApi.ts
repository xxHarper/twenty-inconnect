import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { getTokenPair } from '@/apollo/utils/getTokenPair';
import { communicationChannelOptionsSchema } from '@/inconnect-communication-channel/utils/communicationChannelOptionsSchema';
import { z } from 'zod';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

const connectionSchema = z.object({ key: z.string(), name: z.string() });
const lineSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  number: z.string(),
  channelName: z.string(),
});
const modeSchema = z.enum(['legacy', 'channels']);
const attributionSchema = {
  lineId: z.string().uuid().nullable().optional(),
  channelId: z.string().uuid().nullable().optional(),
  connectionKey: z.string().nullable().optional(),
};

export type VoiceDialLine = z.infer<typeof lineSchema>;

const statusSchema = z.object({
  status: z.enum(['not-configured', 'disabled', 'ready']),
});
const sessionSchema = z.object({
  token: z.string().min(1),
  intentId: z.string().uuid(),
  intentExpiresAt: z.number().int(),
  destination: z.string().regex(/^\+[1-9]\d{1,14}$/),
});
const progressSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['reserved', 'connecting', 'ringing', 'answered', 'finished']),
  result: z
    .enum(['answered', 'no-answer', 'busy', 'canceled', 'failed', 'declined'])
    .nullable(),
  answeredAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  durationSeconds: z.number().int().nonnegative().nullable(),
});
const callSchema = progressSchema.extend({ observedAt: z.number() });
const lookupSchema = z.object({
  destination: z.string().regex(/^\+[1-9]\d{1,14}$/),
  candidates: z.array(
    z.object({ recordId: z.string().uuid(), name: z.string().nullable() }),
  ),
  next: z.string().uuid().nullable(),
  canCall: z.boolean(),
  canCallUnlinked: z.boolean(),
});
const transferMode = z.enum(['direct', 'assisted']);
const transferOutcome = z.enum([
  'completed',
  'canceled',
  'no-answer',
  'declined',
  'failed',
  'disconnected',
]);
const conferenceHistorySchema = z.object({
  participants: z.array(
    z.object({
      name: z.string(),
      role: z.enum(['initiated', 'answered', 'participant']).optional(),
      joinedAt: z.string().nullable(),
      leftAt: z.string().nullable(),
      durationSeconds: z.number().int().nonnegative(),
    }),
  ),
  transfers: z.array(
    z.object({
      mode: transferMode,
      outcome: transferOutcome.nullable(),
      from: z.string(),
      to: z.string(),
      createdAt: z.string(),
      endedAt: z.string().nullable(),
    }),
  ),
});
const recentsSchema = z.object({
  channels: communicationChannelOptionsSchema.optional(),
  next: z.string().uuid().nullable(),
  rows: z.array(
    progressSchema.extend({
      createdAt: z.string(),
      ...attributionSchema,
      direction: z.enum(['outbound', 'inbound']),
      destination: z.string().regex(/^\+[1-9]\d{1,14}$/),
      name: z.string().nullable(),
      recordId: z.string().uuid().nullable(),
      conference: z.boolean().optional(),
      canRedial: z.boolean().optional(),
      hasRecording: z.boolean().optional(),
    }),
  ),
});
const historySchema = z.object({
  channels: communicationChannelOptionsSchema.optional(),
  attempts: z.number().int().nonnegative(),
  answered: z.number().int().nonnegative(),
  durationSeconds: z.string().regex(/^\d+$/),
  next: z.string().uuid().nullable(),
  rows: z.array(
    progressSchema.extend({
      createdAt: z.string(),
      actorLabel: z.string(),
      ...attributionSchema,
      direction: z.enum(['outbound', 'inbound']),
      canReconcile: z.boolean(),
      hasRecording: z.boolean().optional(),
      conference: conferenceHistorySchema.nullable().optional(),
    }),
  ),
});

const inboundOfferSchema = callSchema.extend({
  recordId: z.string().uuid().nullable(),
  number: z.string().regex(/^\+[1-9]\d{1,14}$/),
  name: z.string().nullable(),
  mode: transferMode.optional(),
  from: z.string().optional(),
  incomingLine: z
    .object({ name: z.string(), channelName: z.string() })
    .optional(),
});
export type VoiceInboundOffer = z.infer<typeof inboundOfferSchema>;

export type VoiceProviderProgress = z.infer<typeof progressSchema>;
export type VoiceCallHistory = z.infer<typeof historySchema>;
export type VoiceLookup = z.infer<typeof lookupSchema>;
export type VoiceRecents = z.infer<typeof recentsSchema>;

export type VoiceAvailability =
  | z.infer<typeof statusSchema>['status']
  | 'loading'
  | 'unavailable';

export class VoiceApiError extends Error {
  constructor(readonly status: number) {
    super('Voice request failed');
  }
}

const requestVoiceResponse = async (
  path: string,
  signal: AbortSignal,
  options?: { method: 'POST'; body?: object },
): Promise<Response> => {
  const token = getIsCookieAuthActive()
    ? undefined
    : getTokenPair()?.accessOrWorkspaceAgnosticToken?.token;
  const response = await fetch(
    `${REACT_APP_SERVER_BASE_URL}/auth/inconnect-voice/${path}`,
    {
      method: options?.method ?? 'GET',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options?.body ? JSON.stringify(options.body) : undefined,
    },
  );

  if (!response.ok) throw new VoiceApiError(response.status);

  return response;
};

const requestVoice = async (
  path: string,
  signal: AbortSignal,
  options?: { method: 'POST'; body?: object },
): Promise<unknown> =>
  (await requestVoiceResponse(path, signal, options)).json();

const recordingSegmentSchema = z.object({
  id: z.string().uuid(),
  capture: z.enum([
    'starting',
    'recording',
    'stopping',
    'uncertain',
    'processing',
    'completed',
    'absent',
  ]),
  ingestion: z.enum(['waiting', 'pending', 'fetching', 'available', 'error']),
  durationSeconds: z.number().int().nonnegative().nullable(),
  canDownload: z.boolean(),
});

export type VoiceRecordingSegment = z.infer<typeof recordingSegmentSchema>;

const recordingsPath = (recordId: string, callId: string) =>
  `history/${recordId}/call/${callId}/recordings`;

export const listVoiceRecordings = async (
  recordId: string,
  callId: string,
  signal: AbortSignal,
) =>
  z
    .array(recordingSegmentSchema)
    .parse(await requestVoice(recordingsPath(recordId, callId), signal));

export const getVoiceRecordingPath = (
  recordId: string,
  callId: string,
  segment: string,
  mode: 'play' | 'download',
) => `${recordingsPath(recordId, callId)}/${segment}/${mode}`;

export const getVoiceRecordingUrl = (path: string) =>
  `${REACT_APP_SERVER_BASE_URL}/auth/inconnect-voice/${path}`;

export const fetchVoiceRecording = async (
  path: string,
  signal: AbortSignal,
) => {
  const response = await requestVoiceResponse(path, signal);
  const length = Number(response.headers.get('content-length'));
  if (
    response.headers.get('content-type') !== 'audio/mpeg' ||
    !Number.isSafeInteger(length) ||
    length < 1 ||
    length > 32 * 1024 * 1024
  ) {
    await response.body?.cancel();
    throw new VoiceApiError(502);
  }
  const audio = await response.blob();
  if (audio.size !== length) throw new VoiceApiError(502);
  return audio;
};

const conferenceSchema = z.object({
  recording: z
    .discriminatedUnion('status', [
      z.object({
        status: z.literal('consent'),
        notice: z.string(),
        revision: z.string(),
      }),
      z.object({
        status: z.enum(['recording', 'paused', 'processing', 'error']),
      }),
    ])
    .nullish(),
  id: z.string().uuid(),
  connected: z.boolean(),
  ended: z.boolean(),
  answeredAt: z.string().nullable(),
  observedAt: z.number(),
  hold: z.boolean(),
  pendingHold: z.boolean().nullable(),
  canHold: z.boolean(),
  canTransfer: z.boolean(),
  transfer: z
    .object({
      id: z.string().uuid(),
      mode: transferMode,
      phase: z.enum([
        'holding',
        'offering',
        'consulting',
        'completing',
        'restoring',
      ]),
      target: z.string(),
      initiatedBySelf: z.boolean(),
    })
    .nullable(),
  lastOutcome: transferOutcome.nullable(),
  lastOutcomeAt: z.string().nullish(),
  error: z.enum(['provider', 'disconnected']).nullable(),
});
const recipientSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  team: z.string(),
  role: z.enum(['EXECUTIVE', 'COORDINATOR']),
  availability: z.enum([
    'available',
    'busy',
    'ringing',
    'unavailable',
    'offline',
  ]),
});

export type VoiceConferenceState = z.infer<typeof conferenceSchema>;
export type VoiceTransferMode = z.infer<typeof transferMode>;
export type VoiceTransferRecipient = z.infer<typeof recipientSchema>;
export type VoiceConferenceCommand =
  | { action: 'hold' | 'resume'; commandId: string }
  | {
      action: 'transfer';
      commandId: string;
      target: string;
      mode: VoiceTransferMode;
    }
  | { action: 'complete' | 'cancel'; transferId: string };

export const getVoiceConference = async (id: string, signal: AbortSignal) =>
  z
    .object({ conference: conferenceSchema.nullable() })
    .parse(await requestVoice(`conference/${id}`, signal)).conference;

export const getVoiceTransferRecipients = async (
  id: string,
  signal: AbortSignal,
) =>
  z
    .array(recipientSchema)
    .parse(await requestVoice(`conference/${id}/recipients`, signal));

export const sendVoiceConferenceCommand = async (
  id: string,
  body: VoiceConferenceCommand,
  signal: AbortSignal,
) =>
  conferenceSchema.parse(
    await requestVoice(`conference/${id}`, signal, { method: 'POST', body }),
  );

export const getVoiceTransferOffer = async (
  id: string,
  participant: string,
  sessionId: string,
  signal: AbortSignal,
  action?: 'accept' | 'decline',
) =>
  inboundOfferSchema.parse(
    await requestVoice(`conference/${id}/offer/${participant}`, signal, {
      method: 'POST',
      body: { sessionId, action },
    }),
  );

export const getVoiceStatus = async (signal: AbortSignal) =>
  statusSchema.parse(await requestVoice('status', signal)).status;

export const createVoiceSession = async (
  recordId: string,
  signal: AbortSignal,
  inboundSessionId?: string,
  lineId?: string,
) =>
  sessionSchema.parse(
    await requestVoice('session', signal, {
      method: 'POST',
      body: { recordId, inboundSessionId, lineId },
    }),
  );

export const getVoicePhoneAccess = async (signal: AbortSignal) =>
  z
    .object({ available: z.literal(true) })
    .parse(await requestVoice('phone-access', signal)).available;

export const lookupVoiceNumber = async (
  number: string,
  signal: AbortSignal,
  after?: string,
) =>
  lookupSchema.parse(
    await requestVoice('lookup', signal, {
      method: 'POST',
      body: { number, after },
    }),
  );

export const createManualVoiceSession = async (
  number: string,
  recordId: string | null,
  signal: AbortSignal,
  inboundSessionId?: string,
  lineId?: string,
) =>
  sessionSchema.parse(
    await requestVoice('manual-session', signal, {
      method: 'POST',
      body: { number, recordId, inboundSessionId, lineId },
    }),
  );

const withHistoryQuery = (
  path: string,
  before?: string,
  channelId?: string,
) => {
  const query = new URLSearchParams();

  if (before !== undefined) query.set('before', before);
  if (channelId !== undefined) query.set('channelId', channelId);

  return query.size ? `${path}?${query}` : path;
};

export const getVoiceRecents = async (
  signal: AbortSignal,
  before?: string,
  channelId?: string,
) =>
  recentsSchema.parse(
    await requestVoice(withHistoryQuery('recents', before, channelId), signal),
  );

export const getVoiceDialLines = async (
  signal: AbortSignal,
  recordId?: string,
) =>
  z
    .object({ mode: modeSchema, lines: z.array(lineSchema) })
    .parse(
      await requestVoice(
        `dial-lines${recordId ? `?recordId=${encodeURIComponent(recordId)}` : ''}`,
        signal,
      ),
    );

export const getVoiceInboundConnections = async (signal: AbortSignal) =>
  z
    .object({ mode: modeSchema, connections: z.array(connectionSchema) })
    .parse(await requestVoice('inbound-connections', signal));

const receptionRoute = (path: string, connection?: string) =>
  connection ? `${path}?connection=${encodeURIComponent(connection)}` : path;

const inboundPreferenceSchema = z.enum(['available', 'unavailable', 'offline']);
export type VoiceInboundPreference = z.infer<typeof inboundPreferenceSchema>;
const inboundAccessSchema = z.object({
  available: z.literal(true),
  preference: inboundPreferenceSchema.optional(),
  registered: z.boolean().optional(),
  effective: z
    .enum(['available', 'ringing', 'busy', 'unavailable', 'offline'])
    .optional(),
});

export const getVoiceInboundAccess = async (
  signal: AbortSignal,
  connection?: string,
) =>
  inboundAccessSchema.parse(
    await requestVoice(receptionRoute('inbound-access', connection), signal),
  );

export const setVoiceInboundPreference = async (
  preference: VoiceInboundPreference,
  signal: AbortSignal,
  connection?: string,
) =>
  inboundAccessSchema.parse(
    await requestVoice(
      receptionRoute('inbound-preference', connection),
      signal,
      {
        method: 'POST',
        body: { preference },
      },
    ),
  );

export const startVoiceInboundSession = async (
  signal: AbortSignal,
  connection?: string,
) =>
  z
    .object({ id: z.string().uuid(), token: z.string().min(1) })
    .parse(
      await requestVoice(
        receptionRoute('inbound-session', connection),
        signal,
        { method: 'POST' },
      ),
    );

export const updateVoiceInboundSession = async (
  id: string,
  state: 'registered' | 'offline' | 'stop',
  refresh: boolean,
  signal: AbortSignal,
  connection?: string,
) =>
  z.object({ token: z.string().min(1).optional() }).parse(
    await requestVoice(
      receptionRoute('inbound-session/update', connection),
      signal,
      {
        method: 'POST',
        body: { id, state, refresh },
      },
    ),
  );

export const getVoiceInboundOffer = async (
  id: string,
  sessionId: string,
  signal: AbortSignal,
  action?: 'accept' | 'decline' | 'reconcile',
) =>
  inboundOfferSchema.parse(
    await requestVoice(`inbound-offer/${encodeURIComponent(id)}`, signal, {
      method: 'POST',
      body: { sessionId, action },
    }),
  );

export const getVoiceHistoryObject = async (
  recordId: string,
  signal: AbortSignal,
) =>
  z
    .object({ objectMetadataId: z.string().uuid() })
    .parse(
      await requestVoice(
        `history-access/${encodeURIComponent(recordId)}`,
        signal,
      ),
    ).objectMetadataId;

export const getVoiceHistory = async (
  recordId: string,
  signal: AbortSignal,
  before?: string,
  channelId?: string,
) =>
  historySchema.parse(
    await requestVoice(
      withHistoryQuery(
        `history/${encodeURIComponent(recordId)}`,
        before,
        channelId,
      ),
      signal,
    ),
  );

export const getVoiceCallProgress = async (
  recordId: string,
  callId: string,
  signal: AbortSignal,
  action?: 'cancel' | 'reconcile',
) =>
  callSchema.parse(
    await requestVoice(
      `history/${encodeURIComponent(recordId)}/call/${encodeURIComponent(callId)}${action ? `/${action}` : ''}`,
      signal,
      action ? { method: 'POST' } : undefined,
    ),
  );

export const getManualVoiceCallProgress = async (
  recordId: string | null,
  callId: string,
  signal: AbortSignal,
  action?: 'cancel' | 'reconcile',
) =>
  callSchema.parse(
    await requestVoice(
      `manual-call/${encodeURIComponent(callId)}${action ? `/${action}` : ''}${recordId ? `?recordId=${encodeURIComponent(recordId)}` : ''}`,
      signal,
      action ? { method: 'POST' } : undefined,
    ),
  );
