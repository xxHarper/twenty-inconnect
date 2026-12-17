import { ForbiddenException } from '@nestjs/common';

import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable, Writable } from 'stream';

import { type Request, type Response } from 'express';
import { DataSource, type ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { InconnectVoiceCallStore } from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import { type InconnectVoiceConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';
import { type InconnectVoiceService } from 'src/modules/inconnect-voice/inconnect-voice.service';
import { type VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import { storeVoiceRecording } from 'src/modules/inconnect-voice/recording/voice-recording-files';
import { type VoiceRecordingStore } from 'src/modules/inconnect-voice/recording/voice-recording-store';
import { VoiceRecordingController } from 'src/modules/inconnect-voice/recording/voice-recording.controller';

const id = (value: number) =>
  `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const workspaceId = id(1);
const objectId = id(2);
const memberId = id(3);
const recordId = id(4);
const callId = id(5);
const segmentId = id(6);
const scope = {
  sql: 'EXISTS (SELECT 1 FROM authorized_lead WHERE id=call."recordId" AND owner=:currentOwner)',
  parameters: { currentOwner: memberId },
};
const config = { workspaceId, objectId } as InconnectVoiceConfig;

describe('Voice recording media authorization', () => {
  afterEach(() => jest.restoreAllMocks());

  it('binds current lead scope, workspace, call, conference and file in the final select', async () => {
    const snapshot = jest.fn();
    jest
      .spyOn(SelectQueryBuilder.prototype, 'getRawOne')
      .mockImplementation(
        async function (this: SelectQueryBuilder<ObjectLiteral>) {
          snapshot(this.getQuery(), this.getParameters());
          return undefined;
        },
      );
    const calls = new InconnectVoiceCallStore(
      new DataSource({ type: 'postgres' }),
    );
    await calls.recordings(config, recordId, scope, callId, memberId, {
      segmentId,
      download: true,
    });
    const [query, parameters] = snapshot.mock.calls[0];
    expect(query).toContain(scope.sql);
    expect(query).toContain('call."workspaceId" = :voiceWorkspaceId');
    expect(query).toContain('call."objectMetadataId" = :voiceObjectId');
    expect(query).toContain('call.id=:callId');
    expect(query).toContain('channel.id = call."channelId"');
    expect(query).toContain('channel."workspaceId" = call."workspaceId"');
    expect(query).toContain('channel."isActive"');
    expect(query).toContain('membership."deletedAt" IS NULL');
    expect(query).toContain("call.conference->>'customer'");
    expect(query).toContain('file."workspaceId"=recording."workspaceId"');
    expect(query).toContain('ANY(policy."playbackMembers")');
    expect(query).toContain('ANY(policy."downloadMembers")');
    expect(parameters).toEqual(
      expect.objectContaining({
        voiceWorkspaceId: workspaceId,
        voiceObjectId: objectId,
        voiceRecordId: recordId,
        voicePlaybackMember: memberId,
        voiceHistoryChannelMember: memberId,
        currentOwner: memberId,
        segmentId,
        callId,
      }),
    );
  });

  it('streams a bounded range from storage, does not call Twilio, and stops serving after authority is revoked', async () => {
    jest.useRealTimers();
    const root = await mkdtemp(join(tmpdir(), 'voice-v4-access-'));
    const original = process.env.INCONNECT_VOICE_RECORDING_STORAGE_ROOT;
    process.env.INCONNECT_VOICE_RECORDING_STORAGE_ROOT = root;
    try {
      const frame = Buffer.alloc(72);
      Buffer.from([0xff, 0xe3, 0x18, 0xc0]).copy(frame);
      const audio = Buffer.concat(Array<Buffer>(14).fill(frame));
      const verified = await storeVoiceRecording(
        root,
        { id: segmentId, workspaceId, lease: id(7) },
        Readable.from([audio]),
        audio.length,
        1,
      );
      const recordingAuthority = jest.fn().mockResolvedValue({
        actor: { workspaceMemberId: memberId },
        config,
        scope,
      });
      const recordings = jest.fn().mockResolvedValue({
        size: String(verified.size),
        sha256: verified.sha256,
      });
      const fetch = jest
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('Outbound media traffic is unavailable'));
      const controller = new VoiceRecordingController(
        { recordingAuthority } as unknown as InconnectVoiceService,
        { recordings } as unknown as InconnectVoiceCallStore,
        {} as VoiceRecordingStore,
        {} as VoiceRecordingCaptureService,
      );
      const bytes: Buffer[] = [];
      const sink = new Writable({
        write(chunk: Buffer, _encoding, next) {
          bytes.push(chunk);
          next();
        },
      });
      const setHeader = jest.fn();
      const status = jest.fn().mockReturnValue(sink);
      const response = Object.assign(sink, {
        setHeader,
        status,
      }) as unknown as Response;
      const request = {
        method: 'GET',
        headers: { range: 'bytes=2-12' },
      } as Request;
      await controller.media(
        request,
        response,
        recordId,
        callId,
        segmentId,
        'play',
      );
      expect(Buffer.concat(bytes)).toEqual(audio.subarray(2, 13));
      expect(status).toHaveBeenCalledWith(206);
      expect(setHeader).toHaveBeenCalledWith(
        'Content-Range',
        `bytes 2-12/${audio.length}`,
      );
      expect(setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'private, no-store',
      );
      expect(fetch).not.toHaveBeenCalled();
      recordingAuthority.mockRejectedValue(new ForbiddenException());
      await expect(
        controller.media(
          request,
          response,
          recordId,
          callId,
          segmentId,
          'play',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        controller.media(
          request,
          response,
          recordId,
          callId,
          segmentId,
          'download',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(recordings).toHaveBeenCalledTimes(1);
      expect(recordingAuthority).toHaveBeenLastCalledWith(
        request,
        recordId,
        true,
      );
    } finally {
      if (original === undefined)
        delete process.env.INCONNECT_VOICE_RECORDING_STORAGE_ROOT;
      else process.env.INCONNECT_VOICE_RECORDING_STORAGE_ROOT = original;
    }
  });
});
