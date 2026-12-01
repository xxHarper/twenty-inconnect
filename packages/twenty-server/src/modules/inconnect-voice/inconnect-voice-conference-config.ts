import { isUUID } from 'class-validator';

import {
  type VoiceInboundConfig,
  INCONNECT_VOICE_PATH,
} from 'src/modules/inconnect-voice/inconnect-voice-config';

export const VOICE_CONFERENCE_PATH = `/${INCONNECT_VOICE_PATH}/conference-hook`;
export const VOICE_CONFERENCE_TIME_LIMIT = 300;

export const getVoiceConferenceConfig = (
  voice: VoiceInboundConfig,
  env: NodeJS.ProcessEnv = process.env,
) => {
  const teamId = env.INCONNECT_VOICE_V3_TEAM_ID?.toLowerCase();
  const holdUrl = env.INCONNECT_VOICE_V3_HOLD_URL;
  const members = env.INCONNECT_VOICE_V3_USER_WORKSPACE_IDS?.split(',').map(
    (id) => id.trim().toLowerCase(),
  );

  if (
    !voice.distribution ||
    !teamId ||
    !isUUID(teamId) ||
    !members ||
    members.length < 2 ||
    members.length > 8 ||
    new Set(members).size !== members.length ||
    members.some(
      (id) => !voice.distribution?.receiveUserWorkspaceIds.includes(id),
    ) ||
    !holdUrl
  )
    return null;

  try {
    const url = new URL(holdUrl);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      url.search
    )
      return null;
  } catch {
    return null;
  }

  return {
    voice,
    teamId,
    members,
    holdUrl,
    enabled: env.INCONNECT_VOICE_ENABLE_V3 === 'true',
    holdEnabled: env.INCONNECT_VOICE_V3_ENABLE_HOLD === 'true',
    transferEnabled: env.INCONNECT_VOICE_V3_ENABLE_TRANSFER === 'true',
    recover: env.INCONNECT_VOICE_V3_ENABLE_RECOVERY === 'true',
  };
};

export type VoiceConferenceConfig = NonNullable<
  ReturnType<typeof getVoiceConferenceConfig>
>;

export const conferenceHookUrl = (
  config: VoiceInboundConfig,
  id: string,
  kind: 'room' | 'root' | 'join' | 'progress',
  participant?: string,
) =>
  new URL(
    `${VOICE_CONFERENCE_PATH}?id=${id}&kind=${kind}${participant ? `&participant=${participant}` : ''}`,
    config.inboundUrl,
  ).href;
