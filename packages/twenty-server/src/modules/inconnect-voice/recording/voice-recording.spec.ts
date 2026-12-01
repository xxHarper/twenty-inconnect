import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  stat,
  symlink,
  writeFile,
} from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';

import { type Request } from 'express';
import Twilio from 'twilio';
import { type EntityManager } from 'typeorm';

import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  newConferenceParticipant,
  newVoiceConference,
  voiceConferenceSchema,
  type VoiceTransfer,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  type InconnectVoiceConferenceStore,
  type LockedConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import {
  getVoiceAudioRange,
  openVerifiedVoiceRecording,
  storeVoiceRecording,
  voiceRecordingPath,
} from 'src/modules/inconnect-voice/recording/voice-recording-files';
import {
  recordingHookUrl,
  recordingRuntime,
  voiceRecordingPolicyInput,
} from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import {
  VoiceRecordingStore,
  type VoiceSegment,
} from 'src/modules/inconnect-voice/recording/voice-recording-store';

const id = (value: number) =>
  `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const accountSid = `AC${'a'.repeat(32)}`;
const customerSid = `CA${'b'.repeat(32)}`;
const recordingSid = `RE${'c'.repeat(32)}`;
const conferenceSid = `CF${'d'.repeat(32)}`;
const applicationSid = `AP${'e'.repeat(32)}`;
const now = '2026-11-30T18:00:00.123456Z';
const pilotNumber = '+525500000001';
const pilotApproval = {
  reference: id(23),
  workspaceId: id(7),
  number: pilotNumber,
  agents: [id(4), id(14)],
  revision: '1',
  authorizedAt: '2026-11-30T17:00:00Z',
  expiresAt: '2026-11-30T20:00:00Z',
};
const config = {
  members: [id(4), id(14)],
  voice: {
    accountSid,
    workspaceId: id(7),
    source: pilotNumber,
    allowedDestination: pilotNumber,
    authToken: 'test-signing-secret',
    inboundUrl: 'https://voice.invalid/auth/inconnect-voice/inbound',
  },
} as VoiceConferenceConfig;

const fixture = (direction: 'inbound' | 'outbound' = 'inbound') => {
  const customer = newConferenceParticipant(
    id(1),
    {
      memberId: null,
      userWorkspaceId: null,
      sessionId: null,
      name: '',
    },
    direction === 'inbound' ? customerSid : null,
  );
  customer.sid = customerSid;
  customer.joinedAt = now;
  const owner = newConferenceParticipant(
    id(2),
    {
      memberId: id(3),
      userWorkspaceId: id(4),
      sessionId: id(5),
      name: 'Owner',
    },
    direction === 'outbound' ? `CA${'a'.repeat(32)}` : null,
  );
  owner.joinedAt = now;
  const state = newVoiceConference(customer, owner, null);
  state.sid = conferenceSid;
  state.startedAt = now;
  const call: LockedConference = {
    state,
    direction,
    now,
    id: id(6),
    workspaceId: id(7),
    recordId: id(8),
    actorMemberId: id(3),
    applicationSid,
    accountSid,
    destination: direction === 'outbound' ? pilotNumber : '',
    callerId: direction === 'inbound' ? pilotNumber : '',
    inboundDecision: null,
    offerExpired: false,
  };
  const row: VoiceSegment = {
    id: id(9),
    workspaceId: call.workspaceId,
    callId: call.id,
    conferenceSid,
    applicationSid,
    customerSid,
    accountSid,
    recordingSid,
    epoch: 'initial',
    capture: 'recording',
    ingestion: 'waiting',
    durationSeconds: null,
    fileId: null,
    size: null,
    sha256: null,
    error: null,
    lease: null,
    controlExpired: false,
    stopTransferId: null,
  };
  const policy = jest.fn().mockResolvedValue({
    revision: '1',
    notice: 'Test notice',
    inbound: true,
    outbound: true,
    playbackMembers: [],
    downloadMembers: [],
  });
  const query = jest.fn();
  const manager = { query } as unknown as EntityManager;
  const recordings = {
    policy,
    start: jest.fn().mockResolvedValue(row),
    getLocked: jest.fn().mockResolvedValue(row),
    changeControl: jest.fn(),
    recordEvidence: jest.fn().mockResolvedValue(true),
  };
  const conferences = {
    withConference: jest.fn(async (_config, _id, operation) =>
      operation(call, manager),
    ),
    save: jest.fn(),
  };
  const capture = new VoiceRecordingCaptureService(
    recordings as unknown as VoiceRecordingStore,
    conferences as unknown as InconnectVoiceConferenceStore,
  );
  const plan = () => capture.plan(config, call, manager, async () => true);
  const transfer = (
    mode: 'direct' | 'assisted',
    phase: VoiceTransfer['phase'] = 'holding',
  ) => {
    const attempt: VoiceTransfer = {
      id: id(10),
      mode,
      phase,
      from: owner.id,
      to: id(11),
      outcome: null,
      createdAt: now,
      endedAt: null,
    };
    state.transfers.push(attempt);
    return attempt;
  };
  return {
    call,
    row,
    manager,
    recordings,
    owner,
    conferences,
    capture,
    customer,
    plan,
    transfer,
    query,
  };
};

describe('Voice recording capture', () => {
  const savedEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...savedEnv,
      INCONNECT_VOICE_RECORDING_STORAGE_ROOT: '/srv/voice-test',
      INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION:
        JSON.stringify(pilotApproval),
      INCONNECT_VOICE_RECORDING_ADMISSION: 'true',
      INCONNECT_VOICE_RECORDING_RECOVERY: 'true',
      INCONNECT_VOICE_RECORDING_PILOT_NUMBER: pilotNumber,
      INCONNECT_VOICE_RECORDING_PILOT_AGENTS: config.members.join(','),
    };
  });

  afterEach(() => {
    process.env = savedEnv;
  });

  it('defaults to disabled and respects the persisted direction and linkage', async () => {
    expect(recordingRuntime({})).toBeNull();
    expect(
      voiceRecordingPolicyInput.safeParse({
        revision: '1',
        notice: 'Test notice',
        inbound: true,
        outbound: false,
        playbackMembers: [],
        downloadMembers: [id(5)],
      }).success,
    ).toBe(false);
    const { call, plan, recordings } = fixture();

    delete process.env.INCONNECT_VOICE_RECORDING_ADMISSION;
    expect(await plan()).toBeNull();
    expect(recordings.policy).not.toHaveBeenCalled();
    process.env.INCONNECT_VOICE_RECORDING_ADMISSION = 'true';
    recordings.policy.mockResolvedValueOnce({ revision: '1', inbound: false });
    expect(await plan()).toBeNull();
    call.recordId = null;
    expect(await plan()).toBeNull();
    expect(recordings.start).not.toHaveBeenCalled();
    expect(call.state.recording).toBeUndefined();
  });

  it.each([
    { workspaceId: id(99) },
    { number: '+525500000002' },
    { agents: [id(4), id(99)] },
    { revision: '2' },
    { reference: 'not-an-evidence-reference' },
    { authorizedAt: '2026-11-30T18:05:00Z' },
    { expiresAt: '2026-11-30T18:00:00Z' },
  ])('rejects missing or out-of-scope pilot authority %j', async (patch) => {
    process.env.INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION =
      JSON.stringify({ ...pilotApproval, ...patch });
    const { call, plan, recordings } = fixture();
    expect(await plan()).toBeNull();
    expect(recordings.start).not.toHaveBeenCalled();
    expect(call.state.recording).toBeUndefined();
  });

  it('fails closed for third parties, a wider roster, and unanswered calls', async () => {
    const { call, capture, manager, recordings, plan } = fixture();
    delete process.env.INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION;
    expect(await plan()).toBeNull();
    process.env.INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION =
      JSON.stringify(pilotApproval);
    call.callerId = '+525500000002';
    expect(await plan()).toBeNull();
    call.callerId = pilotNumber;
    expect(
      await capture.plan(
        { ...config, members: [...config.members, id(99)] },
        call,
        manager,
        async () => true,
      ),
    ).toBeNull();
    expect(
      await capture.plan(config, call, manager, async () => false),
    ).toBeNull();
    call.state.startedAt = null;
    expect(await plan()).toBeNull();
    expect(recordings.start).not.toHaveBeenCalled();
    expect(call.state.recording).toBeUndefined();
  });

  it.each(['inbound', 'outbound'] as const)(
    'reserves one server-triggered capture and persists the real pilot authorization for %s',
    async (direction) => {
      const { call, row, plan, recordings, capture, manager } =
        fixture(direction);
      expect(await plan()).toEqual({ type: 'start', row });
      expect(await plan()).toBeNull();
      expect(recordings.start).toHaveBeenCalledTimes(1);
      expect(call.state.recording).toEqual({
        active: row.id,
        policyRevision: '1',
        appliedAt: now,
        configuredNotice: 'Test notice',
        authorization: {
          kind: 'pilot-preauthorized',
          reference: pilotApproval.reference,
          authorizedAt: pilotApproval.authorizedAt,
        },
      });
      row.capture = 'starting';
      expect(await capture.liveView(call, manager)).toEqual({
        status: 'processing',
      });
      row.capture = 'recording';
      expect(await capture.liveView(call, manager)).toEqual({
        status: 'recording',
      });
    },
  );

  it('keeps manual consent history in its original format', () => {
    const { call } = fixture();
    const consent = {
      active: null,
      policyRevision: '1',
      attestedAt: now,
      attestedBy: id(3),
      notice: 'Historical notice',
    };
    call.state.recording = consent;
    expect(voiceConferenceSchema.parse(call.state).recording).toEqual(consent);
  });

  it('shows confirmed capture failure without retrying the same segment', async () => {
    const { call, row, plan, recordings, capture, manager } = fixture();
    await plan();
    await capture.applyEvidence(config, call.id, row.id, {
      sid: recordingSid,
      status: 'absent',
      duration: null,
    });
    expect(await capture.liveView(call, manager)).toEqual({ status: 'error' });
    expect(await plan()).toBeNull();
    expect(recordings.start).toHaveBeenCalledTimes(1);
  });

  it('continues through direct transfer and holds without starting a second segment', async () => {
    const { call, transfer, plan, recordings } = fixture();
    await plan();
    call.state.hold = true;
    transfer('direct');
    expect(await plan()).toBeNull();
    expect(recordings.changeControl).not.toHaveBeenCalled();
    expect(recordings.start).toHaveBeenCalledTimes(1);
  });

  it('requires exact terminal evidence before assisted consultation, then starts a new epoch after restoration', async () => {
    const { call, transfer, plan, recordings, row, capture, conferences } =
      fixture();
    await plan();
    const attempt = transfer('assisted');
    expect(await plan()).toEqual({ type: 'stop', row });
    row.capture = 'stopping';
    expect(await plan()).toEqual({ type: 'wait' });
    row.capture = 'uncertain';
    row.stopTransferId = attempt.id;
    expect(await plan()).toEqual({ type: 'blocked' });
    expect(call.state.recording?.active).toBe(row.id);
    await capture.applyEvidence(config, call.id, row.id, {
      sid: recordingSid,
      status: 'stopped',
      duration: null,
    });
    expect(conferences.save).toHaveBeenCalled();
    expect(call.state.recording?.active).toBeNull();
    attempt.phase = 'consulting';
    expect(await plan()).toBeNull();
    attempt.phase = 'restoring';
    call.state.hold = true;
    expect(await plan()).toBeNull();
    attempt.phase = 'finished';
    attempt.endedAt = now;
    attempt.outcome = 'canceled';
    expect(await plan()).toBeNull();
    call.state.hold = false;
    expect(await plan()).toEqual({ type: 'start', row });
    expect(recordings.start.mock.calls.slice(-1)[0]?.[3]).toBe(attempt.id);
  });

  it.each(['declined', 'completed', 'canceled'] as const)(
    'starts only after confirmed %s restoration and never after hangup',
    async (outcome) => {
      const { call, transfer, row, plan, customer } = fixture();
      const attempt = transfer('assisted', 'restoring');
      attempt.outcome = outcome;
      expect(await plan()).toBeNull();
      attempt.phase = 'finished';
      attempt.endedAt = now;
      customer.leftAt = now;
      expect(await plan()).toBeNull();
      customer.leftAt = null;
      expect(await plan()).toEqual({ type: 'start', row });
      expect(call.state.recording?.active).toBe(row.id);
    },
  );

  it('rejects invalid signatures and wrong-leg callbacks, and adopts a correctly signed terminal event before a REST response', async () => {
    const { capture, call, plan, row, recordings } = fixture();
    await plan();
    row.capture = 'starting';
    row.recordingSid = null;
    const url = recordingHookUrl(config.voice, call.id, row.id);
    const canonical = new URL(url);
    const post = (sid: string, sign: boolean) => {
      const fields = {
        AccountSid: accountSid,
        CallSid: sid,
        RecordingSource: 'StartCallRecordingAPI',
        RecordingSid: recordingSid,
        RecordingStatus: 'completed',
        RecordingDuration: '3',
        RecordingUrl: 'https://irrelevant.invalid/recording',
      };
      return {
        originalUrl: canonical.pathname + canonical.search,
        rawBody: Buffer.from(new URLSearchParams(fields).toString()),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'x-twilio-signature': sign
            ? Twilio.getExpectedTwilioSignature(
                config.voice.authToken,
                url,
                fields,
              )
            : '',
        },
      } as unknown as Request & { rawBody: Buffer };
    };
    await expect(
      capture.callback(config, post(customerSid, false)),
    ).rejects.toThrow();
    await expect(
      capture.callback(config, post(`CA${'1'.repeat(32)}`, true)),
    ).rejects.toThrow();
    expect(recordings.recordEvidence).not.toHaveBeenCalled();
    await capture.callback(config, post(customerSid, true));
    expect(recordings.recordEvidence.mock.calls[0][2]).toEqual({
      sid: recordingSid,
      status: 'completed',
      duration: 3,
    });
    expect(call.state.recording?.active).toBeNull();
  });

  it('keeps terminal state on late/duplicate events and rejects evidence for another Recording SID', async () => {
    const { row, manager, query } = fixture();
    const store = new VoiceRecordingStore({} as never);
    row.capture = 'completed';
    query.mockResolvedValue([{ durationSeconds: null }]);
    expect(
      await store.recordEvidence(
        manager,
        row,
        { sid: recordingSid, status: 'in-progress', duration: null },
        true,
      ),
    ).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain(
      'ON CONFLICT ("segmentId",status)',
    );
    await expect(
      store.recordEvidence(
        manager,
        row,
        { sid: `RE${'2'.repeat(32)}`, status: 'absent', duration: null },
        true,
      ),
    ).rejects.toThrow();
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('Voice recording private file storage', () => {
  jest.useRealTimers();
  const identity = { id: id(9), workspaceId: id(7), lease: id(12) };
  // Synthetic MPEG-2.5 mono framing exercises the parser without recording or decoding a call.
  const frame = Buffer.alloc(72);
  Buffer.from([0xff, 0xe3, 0x18, 0xc0]).copy(frame);
  const audio = Buffer.concat(Array<Buffer>(14).fill(frame));
  const root = () => mkdtemp(join(tmpdir(), 'voice-v4-test-'));

  it('publishes complete private audio, verifies digest, and adopts a complete file after a worker restart', async () => {
    const directory = await root();
    const first = await storeVoiceRecording(
      directory,
      identity,
      Readable.from([audio]),
      audio.length,
      1,
    );
    const second = await storeVoiceRecording(
      directory,
      { ...identity, lease: id(13) },
      Readable.from([audio]),
      audio.length,
      1,
    );
    expect(second).toEqual(first);
    expect(first.sha256).toMatch(/^[a-f0-9]{64}$/);
    const path = join(
      directory,
      identity.workspaceId,
      voiceRecordingPath(identity.id),
    );
    expect(await readFile(path)).toEqual(audio);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const file = await openVerifiedVoiceRecording(
      directory,
      identity.workspaceId,
      identity.id,
      first.size,
      first.sha256,
    );
    await file.close();
    await writeFile(path, Buffer.alloc(audio.length));
    await expect(
      openVerifiedVoiceRecording(
        directory,
        identity.workspaceId,
        identity.id,
        first.size,
        first.sha256,
      ),
    ).rejects.toThrow('integrity');
    await expect(
      openVerifiedVoiceRecording(
        directory,
        id(33),
        identity.id,
        first.size,
        first.sha256,
      ),
    ).rejects.toThrow();
  });

  it('accepts concurrent retries and never publishes interrupted or invalid audio', async () => {
    const directory = await root();
    const results = await Promise.all(
      [id(15), id(16)].map((lease) =>
        storeVoiceRecording(
          directory,
          { ...identity, lease },
          Readable.from([audio]),
          audio.length,
          1,
        ),
      ),
    );
    expect(results[0]).toEqual(results[1]);
    const invalid = { ...identity, id: id(18) };
    await expect(
      storeVoiceRecording(
        directory,
        invalid,
        Readable.from([Buffer.alloc(400)]),
        400,
        1,
      ),
    ).rejects.toThrow();
    await expect(
      storeVoiceRecording(
        directory,
        invalid,
        Readable.from([audio.subarray(0, 144)]),
        audio.length,
        1,
      ),
    ).rejects.toThrow();
    expect(
      await readdir(join(directory, identity.workspaceId, 'inconnect-voice')),
    ).toEqual([`${identity.id}.mp3`]);
  });

  it('fails closed on a write path outside the configured store', async () => {
    const directory = await root();
    const other = await root();
    await mkdir(join(directory, identity.workspaceId));
    await symlink(
      other,
      join(directory, identity.workspaceId, 'inconnect-voice'),
    );
    await expect(
      storeVoiceRecording(
        directory,
        identity,
        Readable.from([audio]),
        audio.length,
        1,
      ),
    ).rejects.toThrow();
    expect(await readdir(other)).toEqual([]);
  });

  it('authorizes a bounded single byte range including suffix ranges', () => {
    expect(getVoiceAudioRange(undefined, 50)).toEqual({
      start: 0,
      end: 49,
      partial: false,
    });
    expect(getVoiceAudioRange('bytes=10-99', 50)).toEqual({
      start: 10,
      end: 49,
      partial: true,
    });
    expect(getVoiceAudioRange('bytes=-5', 50)).toEqual({
      start: 45,
      end: 49,
      partial: true,
    });
    expect(getVoiceAudioRange('bytes=10-11,20-21', 50)).toBeNull();
    expect(getVoiceAudioRange('bytes=50-', 50)).toBeNull();
  });
});
