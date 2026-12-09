import { isAbsolute } from 'path';

import { z } from 'zod';

import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  conferenceParticipant,
  isJoined,
  openVoiceTransfer,
  type VoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  type VoiceInboundConfig,
  INCONNECT_VOICE_PATH,
} from 'src/modules/inconnect-voice/inconnect-voice-config';

export const VOICE_RECORDING_HOOK = `/${INCONNECT_VOICE_PATH}/recording-hook`;
export const VOICE_RECORDING_MAX_BYTES = 32 * 1024 * 1024;

const uuid = z.string().uuid();
const memberList = z
  .array(uuid)
  .max(64)
  .refine((ids) => new Set(ids).size === ids.length);
const revision = z.string().regex(/^(0|[1-9]\d{0,17})$/);

export const voiceRecordingPolicyInput = z
  .object({
    revision,
    notice: z.string().trim().min(1).max(2000),
    inbound: z.boolean(),
    outbound: z.boolean(),
    playbackMembers: memberList,
    downloadMembers: memberList,
  })
  .strict()
  .refine((policy) =>
    policy.downloadMembers.every((id) => policy.playbackMembers.includes(id)),
  );

export type VoiceRecordingPolicy = z.infer<typeof voiceRecordingPolicyInput>;

const pilotAuthorizationSchema = z
  .object({
    reference: uuid,
    workspaceId: uuid,
    number: z.string().regex(/^\+[1-9]\d{1,14}$/),
    agents: memberList.refine((agents) => agents.length === 2),
    revision,
    authorizedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
    connectionKeys: z
      .array(z.string().regex(/^[a-z][a-z0-9-]{0,39}$/))
      .min(1)
      .max(16)
      .optional(),
  })
  .strict();

const readPilotAuthorization = (input: string | undefined) => {
  if (!input || input.length > 2048) return undefined;
  try {
    return pilotAuthorizationSchema.safeParse(JSON.parse(input)).data;
  } catch {
    return undefined;
  }
};

export const recordingRuntime = (env: NodeJS.ProcessEnv = process.env) => {
  const root = env.INCONNECT_VOICE_RECORDING_STORAGE_ROOT;
  if (!root || !isAbsolute(root)) return null;
  return {
    root,
    pilotAuthorization: readPilotAuthorization(
      env.INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION,
    ),
    admission: env.INCONNECT_VOICE_RECORDING_ADMISSION === 'true',
    recover: env.INCONNECT_VOICE_RECORDING_RECOVERY === 'true',
    pilotNumber: env.INCONNECT_VOICE_RECORDING_PILOT_NUMBER,
    pilotAgents: memberList.safeParse(
      (env.INCONNECT_VOICE_RECORDING_PILOT_AGENTS ?? '')
        .toLowerCase()
        .split(','),
    ).data,
    admins: (env.INCONNECT_VOICE_RECORDING_ADMINS ?? '')
      .split(',')
      .filter((id) => uuid.safeParse(id).success),
  };
};

export const recordingPilotAllows = (
  runtime: NonNullable<ReturnType<typeof recordingRuntime>>,
  config: VoiceConferenceConfig,
  state: VoiceConference,
  customerNumber: string,
) => {
  const { pilotAgents, pilotNumber } = runtime;
  if (
    !pilotNumber ||
    !/^\+[1-9]\d{1,14}$/.test(pilotNumber) ||
    pilotNumber !== customerNumber ||
    pilotNumber !== config.voice.source ||
    pilotNumber !== config.voice.allowedDestination ||
    pilotAgents?.length !== 2 ||
    config.members.length !== pilotAgents.length ||
    !config.members.every((id) => pilotAgents.includes(id))
  )
    return false;
  // A linked call can only be recorded when every agent in its conference belongs to the pilot.
  return state.participants.every(
    ({ memberId, userWorkspaceId }) =>
      !memberId ||
      (userWorkspaceId !== null && pilotAgents.includes(userWorkspaceId)),
  );
};

export const activePilotAuthorization = (
  runtime: NonNullable<ReturnType<typeof recordingRuntime>>,
  config: VoiceConferenceConfig,
  state: VoiceConference,
  policyRevision: string,
  now: string,
) => {
  const approval = runtime.pilotAuthorization;
  if (
    !approval ||
    approval.workspaceId !== config.voice.workspaceId ||
    !(approval.connectionKeys ?? ['legacy']).includes(
      config.voice.connectionKey ?? 'legacy',
    ) ||
    approval.number !== runtime.pilotNumber ||
    !approval.agents.every((agent) => runtime.pilotAgents?.includes(agent)) ||
    approval.revision !== policyRevision ||
    !state.startedAt
  )
    return undefined;

  const authorizedAt = Date.parse(approval.authorizedAt);
  const connectedAt = Date.parse(state.startedAt);
  const evaluatedAt = Date.parse(now);
  if (
    !(authorizedAt <= connectedAt && connectedAt <= evaluatedAt) ||
    !(evaluatedAt < Date.parse(approval.expiresAt))
  )
    return undefined;
  return approval;
};

export const recordingHookUrl = (
  config: VoiceInboundConfig,
  callId: string,
  segmentId: string,
) =>
  new URL(
    `${VOICE_RECORDING_HOOK}?id=${callId}&segment=${segmentId}`,
    config.inboundUrl,
  ).href;

export const recordingEpoch = (state: VoiceConference) =>
  [...state.transfers]
    .reverse()
    .find((transfer) => transfer.mode === 'assisted' && transfer.endedAt)?.id ??
  'initial';

export const commercialAudioConnected = (state: VoiceConference) =>
  Boolean(
    state.sid &&
    state.startedAt &&
    !state.roomEndedAt &&
    !state.endedAt &&
    !state.hold &&
    !state.pendingHold &&
    !state.ownerHeld &&
    !openVoiceTransfer(state) &&
    isJoined(conferenceParticipant(state, state.customer)) &&
    isJoined(conferenceParticipant(state, state.owner)),
  );

export const consultationPrivacyDecision = (
  state: VoiceConference,
  capture:
    | 'starting'
    | 'recording'
    | 'stopping'
    | 'uncertain'
    | 'processing'
    | 'completed'
    | 'absent'
    | undefined,
) => {
  if (openVoiceTransfer(state)?.mode !== 'assisted' || !state.recording?.active)
    return 'allow';
  if (capture === 'recording') return 'seal';
  if (capture === 'starting' || capture === 'stopping') return 'wait';
  return 'block';
};
