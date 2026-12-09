import {
  Injectable,
  Optional,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { type ReadableStream } from 'stream/web';
import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';
import { DataSource } from 'typeorm';

import { ApplicationEntity } from 'src/engine/core-modules/application/application.entity';
import { FileEntity } from 'src/engine/core-modules/file/entities/file.entity';
import { FILE_STATUS } from 'src/engine/core-modules/file/types/file-status.types';
import {
  getVoiceConferenceConfig,
  type VoiceConferenceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { getVoiceInboundConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';
import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import {
  storeVoiceRecording,
  voiceRecordingPath,
} from 'src/modules/inconnect-voice/recording/voice-recording-files';
import { InvalidVoiceMedia } from 'src/modules/inconnect-voice/recording/voice-recording-mp3';
import {
  recordingRuntime,
  VOICE_RECORDING_MAX_BYTES,
} from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import {
  observeRecording,
  requestRecordingMp3,
} from 'src/modules/inconnect-voice/recording/voice-recording-provider';
import {
  VOICE_RECORDINGS,
  VoiceRecordingStore,
  type VoiceSegment,
} from 'src/modules/inconnect-voice/recording/voice-recording-store';

import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';

@Injectable()
export class VoiceRecordingRecoveryService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(VoiceRecordingRecoveryService.name);
  private stopped = false;
  private ready = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly recordings: VoiceRecordingStore,
    private readonly capture: VoiceRecordingCaptureService,
    @Optional() private readonly lines?: InconnectVoiceLinesService,
  ) {}

  onApplicationBootstrap() {
    const voice = getVoiceInboundConfig();
    const config = voice && getVoiceConferenceConfig(voice);
    const runtime = recordingRuntime();
    if (config && runtime?.recover) this.schedule(config, runtime.root);
  }

  onApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(config: VoiceConferenceConfig, root: string) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.recoverAll(config, root)
        .then(() => {
          if (!this.ready && !this.stopped) {
            this.ready = true;
            this.logger.log('Voice recording recovery ready');
          }
        })
        .catch(() => this.logger.warn('Voice recording recovery deferred'))
        .finally(() => this.schedule(config, root));
    }, 2_000);
    this.timer.unref();
  }

  private async recoverAll(config: VoiceConferenceConfig, root: string) {
    const configs = this.lines ? await this.lines.recoveryConfigs() : [config];
    for (const candidate of configs) await this.recover(candidate, root);
  }

  async recover(config: VoiceConferenceConfig, root: string) {
    for (const row of await this.recordings.due(config.voice)) {
      if (this.stopped) return;
      const claimed = await this.recordings.claim(row);
      if (!claimed) continue;
      try {
        if (claimed.capture === 'completed') {
          await this.ingest(config, root, claimed);
        } else {
          await this.capture.applyEvidence(
            config,
            row.callId,
            row.id,
            await observeRecording(config, claimed),
          );
          await this.recordings.release(claimed, null);
        }
      } catch (error) {
        const reason =
          error instanceof InvalidVoiceMedia
            ? 'invalid-media'
            : (error as NodeJS.ErrnoException).code === 'ENOSPC'
              ? 'storage-full'
              : 'retry';
        await this.recordings.release(
          claimed,
          reason,
          reason === 'invalid-media',
        );
        this.logger.warn(`Voice recording recovery: ${reason}`);
      }
    }
  }

  private async ingest(
    config: VoiceConferenceConfig,
    root: string,
    row: VoiceSegment,
  ) {
    if (!row.lease || row.durationSeconds === null)
      throw new Error('Incomplete Voice ingestion lease');
    // Verify an exact terminal recording before fetching media. The account media endpoint is fixed.
    const evidence = await observeRecording(config, row);
    if (
      evidence.status !== 'completed' ||
      evidence.duration !== row.durationSeconds
    )
      throw new Error('Voice media is not confirmed by provider');
    const response = await requestRecordingMp3(config.voice, row);
    if (!response.ok || response.status !== 200 || !response.body) {
      await response.body?.cancel();
      throw new Error('Voice media is unavailable');
    }
    const contentEncoding = response.headers.get('content-encoding');
    const mime = response.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();
    const length = response.headers.get('content-length');
    // For chunked media, HTTP confirms stream completion and the MP3 verifier bounds and measures the decoded body.
    if (
      length === null &&
      response.headers.get('transfer-encoding')?.toLowerCase() !== 'chunked'
    ) {
      await response.body.cancel();
      throw new Error('Voice media framing is unconfirmed');
    }
    const size =
      length === null ? null : /^\d{1,10}$/.test(length) ? Number(length) : 0;
    if (
      mime !== 'audio/mpeg' ||
      (contentEncoding && contentEncoding !== 'identity') ||
      (size !== null && (size < 1 || size > VOICE_RECORDING_MAX_BYTES))
    ) {
      await response.body.cancel();
      throw new InvalidVoiceMedia('Invalid Voice response type or size');
    }
    const integrity = await storeVoiceRecording(
      root,
      { ...row, lease: row.lease },
      Readable.fromWeb(response.body as unknown as ReadableStream<Uint8Array>),
      size,
      row.durationSeconds,
    );
    await this.dataSource.transaction(async (manager) => {
      const [claimed] = await manager.query(
        `SELECT id FROM ${VOICE_RECORDINGS} WHERE id=$1 AND "workspaceId"=$2
        AND lease=$3 AND capture='completed' AND ingestion='fetching' AND "leaseUntil">clock_timestamp() FOR UPDATE`,
        [row.id, row.workspaceId, row.lease],
      );
      if (!claimed) return;
      const applications = await manager.getRepository(ApplicationEntity).find({
        where: {
          workspaceId: row.workspaceId,
          universalIdentifier: TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
        },
        select: { id: true },
        take: 2,
      });
      if (applications.length !== 1)
        throw new Error('Voice file application is unavailable');
      const fileId = randomUUID();
      await manager.getRepository(FileEntity).insert({
        id: fileId,
        workspaceId: row.workspaceId,
        applicationId: applications[0].id,
        path: voiceRecordingPath(row.id),
        size: integrity.size,
        mimeType: 'audio/mpeg',
        status: FILE_STATUS.UPLOADED,
        settings: { isTemporaryFile: false, toDelete: false },
      });
      await manager.query(
        `UPDATE ${VOICE_RECORDINGS} SET ingestion='available', "fileId"=$5,
        size=$2, sha256=$3, lease=NULL, "leaseUntil"=NULL, error=NULL, "updatedAt"=clock_timestamp()
        WHERE id=$1 AND lease=$4`,
        [row.id, integrity.size, integrity.sha256, row.lease, fileId],
      );
    });
  }
}
