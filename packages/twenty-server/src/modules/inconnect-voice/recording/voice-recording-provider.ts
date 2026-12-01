import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { voiceConferenceClient } from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import { type VoiceInboundConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';
import { recordingHookUrl } from 'src/modules/inconnect-voice/recording/voice-recording-policy';

export const isRecordingSid = (sid: unknown): sid is string =>
  typeof sid === 'string' && /^RE[0-9a-f]{32}$/i.test(sid);

export type RecordingIdentity = {
  id: string;
  callId: string;
  accountSid: string;
  conferenceSid: string;
  customerSid: string;
  recordingSid: string | null;
};

export type RecordingEvidence = {
  sid: string;
  status: 'in-progress' | 'stopped' | 'completed' | 'absent';
  duration: number | null;
};

export const readRecordingDuration = (value: unknown) =>
  typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : null;

const readEvidence = (
  identity: RecordingIdentity,
  result: {
    accountSid: string;
    callSid: string;
    conferenceSid: string | null;
    sid: string;
    source: string;
    status: string;
    duration: string | null;
  },
): RecordingEvidence => {
  if (
    result.accountSid !== identity.accountSid ||
    result.callSid !== identity.customerSid ||
    (result.conferenceSid && result.conferenceSid !== identity.conferenceSid) ||
    result.source !== 'StartCallRecordingAPI' ||
    !isRecordingSid(result.sid) ||
    (identity.recordingSid && result.sid !== identity.recordingSid)
  ) {
    throw new Error('Voice recording identity mismatch');
  }
  const { status } = result;
  const duration = readRecordingDuration(result.duration);
  if (status === 'completed' && duration !== null)
    return { sid: result.sid, status, duration };
  if (status === 'in-progress' || status === 'stopped' || status === 'absent')
    return { sid: result.sid, status, duration: null };
  throw new Error('Voice capture state is unconfirmed');
};

const exactRecording = (
  config: VoiceConferenceConfig,
  identity: RecordingIdentity,
) => {
  if (!isRecordingSid(identity.recordingSid))
    throw new Error('Missing Voice recording identity');
  return voiceConferenceClient(config)
    .calls(identity.customerSid)
    .recordings(identity.recordingSid);
};

export const sendRecordingControl = async (
  config: VoiceConferenceConfig,
  identity: RecordingIdentity,
  action: 'start' | 'stop',
) => {
  const evidence = readEvidence(
    identity,
    action === 'start'
      ? await voiceConferenceClient(config)
          .calls(identity.customerSid)
          .recordings.create({
            recordingChannels: 'mono',
            recordingTrack: 'both',
            trim: 'do-not-trim',
            recordingStatusCallback: recordingHookUrl(
              config.voice,
              identity.callId,
              identity.id,
            ),
            recordingStatusCallbackMethod: 'POST',
            recordingStatusCallbackEvent: [
              'in-progress',
              'completed',
              'absent',
            ],
          })
      : await exactRecording(config, identity).update({ status: 'stopped' }),
  );
  if (action === 'stop' && evidence.status === 'in-progress')
    throw new Error('Voice recording is still active');
  return evidence;
};

export const observeRecording = async (
  config: VoiceConferenceConfig,
  identity: RecordingIdentity,
) => {
  const evidence = readEvidence(
    identity,
    await exactRecording(config, identity).fetch(),
  );
  // GET is not authoritative for in-flight pause/stop status.
  if (evidence.status !== 'completed' && evidence.status !== 'absent')
    throw new Error('Voice recording finalization is unconfirmed');
  return evidence;
};

export const requestRecordingMp3 = (
  config: VoiceInboundConfig,
  identity: RecordingIdentity,
) => {
  if (
    identity.accountSid !== config.accountSid ||
    !/^AC[0-9a-f]{32}$/i.test(identity.accountSid) ||
    !isRecordingSid(identity.recordingSid)
  )
    throw new Error('Invalid Voice media identity');
  const url = new URL(
    `/2010-04-01/Accounts/${identity.accountSid}/Recordings/${identity.recordingSid}.mp3`,
    'https://api.twilio.com',
  );
  url.searchParams.set('RequestedChannels', '1');
  return fetch(url, {
    redirect: 'error',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.apiKeySid}:${config.apiKeySecret}`).toString('base64')}`,
      'Accept-Encoding': 'identity',
    },
    signal: AbortSignal.timeout(45_000),
  });
};
