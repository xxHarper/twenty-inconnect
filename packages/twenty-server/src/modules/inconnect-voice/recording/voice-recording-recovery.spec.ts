import { type DataSource } from 'typeorm';

import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { type VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import { storeVoiceRecording } from 'src/modules/inconnect-voice/recording/voice-recording-files';
import { InvalidVoiceMedia } from 'src/modules/inconnect-voice/recording/voice-recording-mp3';
import {
  observeRecording,
  requestRecordingMp3,
} from 'src/modules/inconnect-voice/recording/voice-recording-provider';
import { VoiceRecordingRecoveryService } from 'src/modules/inconnect-voice/recording/voice-recording-recovery.service';
import {
  type VoiceRecordingStore,
  type VoiceSegment,
} from 'src/modules/inconnect-voice/recording/voice-recording-store';

jest.mock('src/modules/inconnect-voice/recording/voice-recording-files');
jest.mock('src/modules/inconnect-voice/recording/voice-recording-provider');

const config = { voice: {} } as VoiceConferenceConfig;
const evidence = { sid: 're-test', status: 'completed', duration: 1 } as const;

const fixture = () => {
  const row = {
    id: 'segment',
    callId: 'call',
    workspaceId: 'workspace',
    lease: 'lease',
    capture: 'completed',
    ingestion: 'fetching',
    durationSeconds: 1,
  } as VoiceSegment;
  const recordings = {
    due: jest.fn().mockResolvedValue([row]),
    claim: jest.fn().mockResolvedValue(row),
    release: jest.fn(),
  };
  const manager = {
    query: jest.fn().mockResolvedValue([{ id: row.id }]),
    getRepository: jest.fn().mockReturnValue({
      find: jest.fn().mockResolvedValue([{ id: 'application' }]),
      insert: jest.fn(),
    }),
  };
  const transaction = jest.fn(async (operation) => operation(manager));
  const capture = { applyEvidence: jest.fn() };
  const service = new VoiceRecordingRecoveryService(
    { transaction } as unknown as DataSource,
    recordings as unknown as VoiceRecordingStore,
    capture as unknown as VoiceRecordingCaptureService,
  );
  return { service, manager, transaction, recordings, row, capture };
};

describe('Voice recording durable recovery', () => {
  beforeEach(() => {
    jest.mocked(observeRecording).mockResolvedValue(evidence);
    jest.mocked(requestRecordingMp3).mockImplementation(
      async () =>
        new Response(new Uint8Array([1, 2]), {
          headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': '2' },
        }),
    );
    jest
      .mocked(storeVoiceRecording)
      .mockReset()
      .mockResolvedValue({ size: 2, sha256: 'a'.repeat(64) });
  });

  it('publishes FileEntity and availability in one transaction after media succeeds', async () => {
    const { service, row, manager, transaction, recordings } = fixture();
    await service.recover(config, '/test');
    expect(
      jest.mocked(storeVoiceRecording).mock.invocationCallOrder[0],
    ).toBeLessThan(transaction.mock.invocationCallOrder[0]);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(manager.query.mock.calls[0][0]).toContain(
      '"leaseUntil">clock_timestamp() FOR UPDATE',
    );
    expect(manager.getRepository).toHaveBeenCalledTimes(2);
    expect(manager.query.mock.calls[1][0]).toContain("ingestion='available'");
    expect(manager.query.mock.calls[1][1]).toEqual([
      row.id,
      2,
      'a'.repeat(64),
      row.lease,
      expect.any(String),
    ]);
    expect(recordings.release).not.toHaveBeenCalled();
  });

  it('ingests a complete chunked MP3 without a declared length', async () => {
    const { service, transaction, row, recordings } = fixture();
    jest.mocked(requestRecordingMp3).mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2]), {
        headers: {
          'Content-Type': 'audio/mpeg',
          'Transfer-Encoding': 'chunked',
        },
      }),
    );

    await service.recover(config, '/test');

    expect(storeVoiceRecording).toHaveBeenCalledWith(
      '/test',
      row,
      expect.anything(),
      null,
      1,
    );
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(recordings.release).not.toHaveBeenCalled();
  });

  it('keeps a response without explicit framing pending', async () => {
    const { service, transaction, row, recordings } = fixture();
    jest.mocked(requestRecordingMp3).mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2]), {
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
    );

    await service.recover(config, '/test');

    expect(storeVoiceRecording).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(recordings.release).toHaveBeenCalledWith(row, 'retry', false);
  });

  it('retries an interrupted chunked stream without making the file available', async () => {
    const { service, transaction, row, recordings } = fixture();
    jest.mocked(requestRecordingMp3).mockResolvedValueOnce(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            controller.error(new Error('Interrupted response'));
          },
        }),
        {
          headers: {
            'Content-Type': 'audio/mpeg',
            'Transfer-Encoding': 'chunked',
          },
        },
      ),
    );
    jest
      .mocked(storeVoiceRecording)
      .mockImplementationOnce(async (_root, _identity, audio) => {
        await audio.toArray();
        throw new Error('Unexpected successful download');
      });

    await service.recover(config, '/test');

    expect(storeVoiceRecording).toHaveBeenCalledTimes(1);
    expect(transaction).not.toHaveBeenCalled();
    expect(recordings.release).toHaveBeenCalledWith(row, 'retry', false);
  });

  it.each([
    [
      Object.assign(new Error('full'), { code: 'ENOSPC' }),
      'storage-full',
      false,
    ],
    [new Error('stream interrupted'), 'retry', false],
    [new InvalidVoiceMedia('invalid frames'), 'invalid-media', true],
  ] as const)(
    'keeps ambiguous or invalid writes unavailable and classifies %s',
    async (error, reason, permanent) => {
      const { service, row, transaction, recordings } = fixture();
      jest.mocked(storeVoiceRecording).mockRejectedValue(error);
      await service.recover(config, '/test');
      expect(transaction).not.toHaveBeenCalled();
      expect(recordings.release).toHaveBeenCalledWith(row, reason, permanent);
    },
  );

  it('does not duplicate a download when another process holds the lease and fences late finalization', async () => {
    const { service, manager, recordings, transaction, row } = fixture();
    recordings.claim.mockResolvedValueOnce(null);
    await service.recover(config, '/test');
    expect(requestRecordingMp3).not.toHaveBeenCalled();
    manager.query.mockResolvedValueOnce([]);
    await service.recover(config, '/test');
    expect(requestRecordingMp3).toHaveBeenCalledWith(config.voice, row);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(manager.getRepository).not.toHaveBeenCalled();
  });

  it('reconciles provider completion without ingesting before the database records completion', async () => {
    const { service, row, capture, recordings } = fixture();
    row.capture = 'processing';
    row.ingestion = 'waiting';
    await service.recover(config, '/test');
    expect(capture.applyEvidence).toHaveBeenCalledWith(
      config,
      row.callId,
      row.id,
      evidence,
    );
    expect(requestRecordingMp3).not.toHaveBeenCalled();
    expect(recordings.release).toHaveBeenCalledWith(row, null);
  });
});
