import Twilio from 'twilio';

import {
  conferenceHookUrl,
  VOICE_CONFERENCE_TIME_LIMIT,
  type VoiceConferenceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { type VoiceConferenceParticipant } from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import { type LockedConference } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { getVoiceInboundIdentity } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';
import { isTwilioCallSid } from 'src/modules/inconnect-voice/inconnect-voice-lifecycle';

export const voiceConferenceClient = ({ voice }: VoiceConferenceConfig) =>
  Twilio(voice.apiKeySid, voice.apiKeySecret, {
    accountSid: voice.accountSid,
    autoRetry: false,
    timeout: 4_000,
  });

const missing = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'status' in error &&
  error.status === 404;

export const renderVoiceConference = (
  config: VoiceConferenceConfig,
  callId: string,
  participant: VoiceConferenceParticipant,
) => {
  const customer = !participant.memberId;
  const response = new Twilio.twiml.VoiceResponse();
  response
    .dial({
      action: conferenceHookUrl(config.voice, callId, 'root', participant.id),
      method: 'POST',
      timeLimit: VOICE_CONFERENCE_TIME_LIMIT,
      record: 'do-not-record',
    })
    .conference(
      {
        beep: 'false',
        participantLabel: participant.id,
        startConferenceOnEnter: !customer,
        endConferenceOnExit: customer,
        record: 'do-not-record',
        statusCallback: conferenceHookUrl(config.voice, callId, 'room'),
        statusCallbackMethod: 'POST',
        statusCallbackEvent: ['start', 'end', 'join', 'leave'],
        maxParticipants: 3,
      },
      `inconnect-${callId}`,
    );
  response.hangup();
  return response.toString();
};

export const getConferenceDestination = (
  config: VoiceConferenceConfig,
  call: Pick<LockedConference, 'id' | 'destination' | 'direction'>,
  participant: VoiceConferenceParticipant,
  transfer: boolean,
) => {
  if (!participant.memberId) {
    if (
      call.direction !== 'outbound' ||
      call.destination !== config.voice.allowedDestination
    )
      throw new Error('Voice Conference destination is unavailable');
    return call.destination;
  }
  if (
    !participant.sessionId ||
    !participant.userWorkspaceId ||
    !config.members.includes(participant.userWorkspaceId)
  )
    throw new Error('Voice Conference agent is unavailable');
  const identity = getVoiceInboundIdentity(
    config.voice,
    participant.sessionId,
    participant.userWorkspaceId,
  );
  const parameters = new URLSearchParams({ inconnectVoiceCallId: call.id });
  if (transfer) parameters.set('inconnectVoiceTransferId', participant.id);
  return `client:${identity}?${parameters}`;
};

export const dialConferenceParticipant = async (
  config: VoiceConferenceConfig,
  call: Pick<LockedConference, 'id' | 'destination' | 'direction'>,
  participant: VoiceConferenceParticipant,
  transfer: boolean,
) => {
  const leg = await voiceConferenceClient(config).calls.create({
    to: getConferenceDestination(config, call, participant, transfer),
    from: config.voice.callerId,
    url: conferenceHookUrl(config.voice, call.id, 'join', participant.id),
    method: 'POST',
    statusCallback: conferenceHookUrl(
      config.voice,
      call.id,
      'progress',
      participant.id,
    ),
    statusCallbackMethod: 'POST',
    statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
    timeout:
      participant.ringSeconds ?? config.voice.distribution?.ringSeconds ?? 20,
    timeLimit: VOICE_CONFERENCE_TIME_LIMIT,
    record: false,
  });
  if (leg.accountSid !== config.voice.accountSid || !isTwilioCallSid(leg.sid))
    throw new Error('Invalid Voice Conference leg');
  return leg.sid;
};

export class VoiceConferenceHoldRejected extends Error {}

export const confirmConferenceHold = async (
  config: VoiceConferenceConfig,
  conferenceSid: string,
  callSid: string,
  hold: boolean,
) => {
  const resource = voiceConferenceClient(config)
    .conferences(conferenceSid)
    .participants(callSid);
  const observe = async () => {
    const participant = await resource.fetch();
    if (
      participant.accountSid !== config.voice.accountSid ||
      participant.conferenceSid !== conferenceSid ||
      participant.callSid !== callSid ||
      participant.status !== 'connected'
    )
      throw new Error('Uncorrelated Voice Conference participant');
    return participant.hold;
  };
  if ((await observe()) === hold) return;
  try {
    const updated = await resource.update({
      hold,
      ...(hold ? { holdUrl: config.holdUrl, holdMethod: 'GET' as const } : {}),
    });
    if (
      updated.accountSid !== config.voice.accountSid ||
      updated.conferenceSid !== conferenceSid ||
      updated.callSid !== callSid ||
      updated.status !== 'connected' ||
      updated.hold !== hold
    )
      throw new Error('Unconfirmed Voice Conference hold');
  } catch (error) {
    if (
      typeof error === 'object' &&
      error &&
      'status' in error &&
      (error.status === 400 || error.status === 403 || error.status === 422)
    ) {
      if ((await observe()) === hold) return;
      throw new VoiceConferenceHoldRejected('Twilio rejected the hold update');
    }
    throw error;
  }
};

export const observeConferenceLeg = async (
  config: VoiceConferenceConfig,
  sid: string,
) => {
  try {
    const call = await voiceConferenceClient(config).calls(sid).fetch();
    if (call.sid !== sid || call.accountSid !== config.voice.accountSid)
      throw new Error('Uncorrelated Voice Conference leg');
    return call.status;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
};

export const stopConferenceLeg = async (
  config: VoiceConferenceConfig,
  sid: string,
) => {
  const status = await observeConferenceLeg(config, sid);
  if (status !== 'queued' && status !== 'ringing' && status !== 'in-progress')
    return status;
  const call = await voiceConferenceClient(config)
    .calls(sid)
    .update({
      status: status === 'in-progress' ? 'completed' : 'canceled',
    });
  if (
    call.sid !== sid ||
    call.accountSid !== config.voice.accountSid ||
    (call.status !== 'completed' && call.status !== 'canceled')
  )
    throw new Error('Unconfirmed Voice Conference disconnect');
  return call.status;
};

export const readConferenceParticipants = async (
  config: VoiceConferenceConfig,
  sid: string,
) => {
  const participants = await voiceConferenceClient(config)
    .conferences(sid)
    .participants.list({ limit: 4 });
  if (
    participants.length > 3 ||
    participants.some(
      (entry) =>
        entry.accountSid !== config.voice.accountSid ||
        entry.conferenceSid !== sid ||
        !isTwilioCallSid(entry.callSid),
    )
  )
    throw new Error('Uncorrelated Voice Conference roster');
  return participants.filter(
    (participant) => participant.status === 'connected',
  );
};

export const findConferenceRoom = async (
  config: VoiceConferenceConfig,
  id: string,
) => {
  const name = `inconnect-${id}`;
  const rooms = await voiceConferenceClient(config).conferences.list({
    friendlyName: name,
    limit: 2,
  });
  if (rooms.length > 1) throw new Error('Ambiguous Voice Conference');
  const room = rooms[0];
  if (!room) return null;
  if (
    room.friendlyName !== name ||
    room.accountSid !== config.voice.accountSid ||
    !/^CF[0-9a-f]{32}$/i.test(room.sid)
  )
    throw new Error('Uncorrelated Voice Conference');
  return room;
};

export const observeConferenceRoom = async (
  config: VoiceConferenceConfig,
  sid: string,
) => {
  const room = await voiceConferenceClient(config).conferences(sid).fetch();
  if (room.sid !== sid || room.accountSid !== config.voice.accountSid)
    throw new Error('Uncorrelated Voice Conference');
  return room.status;
};

export const stopConferenceRoom = async (
  config: VoiceConferenceConfig,
  sid: string,
) => {
  if ((await observeConferenceRoom(config, sid)) === 'completed') return;
  const room = await voiceConferenceClient(config)
    .conferences(sid)
    .update({ status: 'completed' });
  if (
    room.sid !== sid ||
    room.accountSid !== config.voice.accountSid ||
    room.status !== 'completed'
  )
    throw new Error('Unconfirmed Voice Conference termination');
};
