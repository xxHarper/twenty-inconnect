import { communicationChannelMemberEligibility } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { type InconnectVoiceConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';

export const VOICE_LINE = 'core."inconnectVoiceLine"';

export const voiceLineColumns = (config: InconnectVoiceConfig) =>
  config.line ? ', "lineId", "channelId", "connectionKey", "lineNumber"' : '';

export const voiceLineValues = (config: InconnectVoiceConfig, start: number) =>
  config.line
    ? Array.from({ length: 4 }, (_, index) => `, $${index + start}`).join('')
    : '';

export const voiceLineParameters = ({ line }: InconnectVoiceConfig) =>
  line ? [line.id, line.channelId, line.connectionKey, line.number] : [];

// History follows the call's original channel even when its line is paused.
export const voiceHistoryChannelAllows = (member: string) => `(
  call."channelId" IS NULL OR EXISTS (
    SELECT 1 FROM core."inconnectCommunicationChannel" channel
    WHERE channel.id = call."channelId"
      AND channel."workspaceId" = call."workspaceId"
      AND channel."isActive"
      AND ${communicationChannelMemberEligibility(member)}
  )
)`;

// The existing record predicate and this live configuration predicate both run in the write.
export const voiceLineAllows = (
  lineId: string,
  workspace: string,
  member: string,
  direction: 'inbound' | 'outbound',
  requireTeam = false,
) => `EXISTS (
  SELECT FROM ${VOICE_LINE} line
  JOIN core."inconnectCommunicationChannel" channel
    ON channel.id=line."channelId" AND channel."workspaceId"=line."workspaceId"
  WHERE line.id=${lineId}::uuid AND line."workspaceId"=${workspace}::uuid
    AND line."isActive" AND line.${direction} AND channel."isActive"
    AND ${communicationChannelMemberEligibility(member)}
    ${
      requireTeam
        ? `AND EXISTS (
      SELECT FROM core."inconnectCommercialTeamMembership" m
      JOIN core."inconnectCommercialTeam" t
        ON t.id=m."teamId" AND t."workspaceId"=m."workspaceId" AND t."deletedAt" IS NULL
      WHERE m."workspaceId"=line."workspaceId" AND m."workspaceMemberId"=${member}::uuid
        AND m."deletedAt" IS NULL
        AND m."membershipType" IN ('COORDINATOR', 'EXECUTIVE')
    )`
        : ''
    }
)`;
