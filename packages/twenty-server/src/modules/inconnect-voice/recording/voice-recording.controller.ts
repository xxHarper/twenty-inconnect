import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Optional,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { type Request, type Response } from 'express';
import { pipeline } from 'stream/promises';
import { z } from 'zod';

import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { InconnectVoiceCallStore } from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';
import { forbiddenConference } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { INCONNECT_VOICE_PATH } from 'src/modules/inconnect-voice/inconnect-voice-config';
import { InconnectVoiceService } from 'src/modules/inconnect-voice/inconnect-voice.service';
import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import {
  getVoiceAudioRange,
  openVerifiedVoiceRecording,
} from 'src/modules/inconnect-voice/recording/voice-recording-files';
import {
  recordingRuntime,
  voiceRecordingPolicyInput,
} from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import { VoiceRecordingStore } from 'src/modules/inconnect-voice/recording/voice-recording-store';

const input = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new BadRequestException('Invalid Voice recording request');
  return parsed.data;
};
const uuid = z.string().uuid();

@Controller(INCONNECT_VOICE_PATH)
export class VoiceRecordingController {
  constructor(
    private readonly voice: InconnectVoiceService,
    private readonly calls: InconnectVoiceCallStore,
    private readonly recordings: VoiceRecordingStore,
    private readonly capture: VoiceRecordingCaptureService,
    @Optional() private readonly lines?: InconnectVoiceLinesService,
  ) {}

  @Post('recording-hook')
  @UseGuards(PublicEndpointGuard, CustomPermissionGuard)
  @HttpCode(204)
  async hook(@Req() request: Request & { rawBody?: Buffer }) {
    const id = new URLSearchParams(request.originalUrl.split('?')[1]).get('id');
    const config = id && (await this.lines?.existing(id))?.conference;
    if (!config) throw forbiddenConference();
    await this.capture.callback(config, request);
  }

  @Get('recording-settings')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  async settings(@Req() request: Request) {
    const actor = await this.voice.recordingAdministrator(
      request,
      recordingRuntime()?.admins ?? [],
    );
    return (
      (await this.recordings.policy(actor.workspace.id)) ?? {
        revision: '0',
        inbound: false,
        outbound: false,
        notice: '',
        playbackMembers: [],
        downloadMembers: [],
      }
    );
  }

  @Post('recording-settings')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async update(@Req() request: Request, @Body() body: unknown) {
    const actor = await this.voice.recordingAdministrator(
      request,
      recordingRuntime()?.admins ?? [],
    );
    return this.recordings.savePolicy(
      actor.workspace.id,
      actor.workspaceMemberId,
      input(voiceRecordingPolicyInput, body),
    );
  }

  @Get('history/:recordId/call/:callId/recordings')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() request: Request,
    @Param('recordId') recordId: string,
    @Param('callId') callId: string,
  ) {
    if (!recordingRuntime()) return [];
    const record = input(uuid, recordId);
    const id = input(uuid, callId);
    const { actor, config, scope } = await this.voice.recordingAuthority(
      request,
      record,
      false,
    );
    const rows = await this.calls.recordings(
      config,
      record,
      scope,
      id,
      actor.workspaceMemberId,
    );
    if (!Array.isArray(rows)) return [];
    const canDownload =
      rows.some((row) => row.canDownload) &&
      (await this.voice.canDownloadRecording(actor));
    return rows.map((row) => ({
      ...row,
      canDownload: canDownload && row.canDownload,
    }));
  }

  @Get('history/:recordId/call/:callId/recordings/:segment/:mode')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  async media(
    @Req() request: Request,
    @Res() response: Response,
    @Param('recordId') recordId: string,
    @Param('callId') callId: string,
    @Param('segment') segment: string,
    @Param('mode') mode: string,
  ) {
    response.setHeader('Cache-Control', 'private, no-store');
    const runtime = recordingRuntime();
    if (!runtime) throw new NotFoundException();
    const record = input(uuid, recordId);
    const id = input(uuid, callId);
    const segmentId = input(uuid, segment);
    const download = input(z.enum(['play', 'download']), mode) === 'download';
    const { actor, config, scope } = await this.voice.recordingAuthority(
      request,
      record,
      download,
    );
    const media = await this.calls.recordings(
      config,
      record,
      scope,
      id,
      actor.workspaceMemberId,
      { segmentId, download },
    );
    if (!media || Array.isArray(media)) throw new NotFoundException();
    const size = Number(media.size);
    const range = getVoiceAudioRange(request.headers.range, size);
    const file = await openVerifiedVoiceRecording(
      runtime.root,
      config.workspaceId,
      segmentId,
      size,
      media.sha256,
    ).catch(() => {
      throw new NotFoundException();
    });
    try {
      response.setHeader('Accept-Ranges', 'bytes');
      if (!range) {
        response.setHeader('Content-Range', `bytes */${size}`);
        response.status(416).end();
        return;
      }
      response.setHeader('Content-Type', 'audio/mpeg');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader(
        'Content-Disposition',
        download ? 'attachment; filename="recording.mp3"' : 'inline',
      );
      response.setHeader('Content-Length', range.end - range.start + 1);
      if (range.partial)
        response.setHeader(
          'Content-Range',
          `bytes ${range.start}-${range.end}/${size}`,
        );
      response.status(range.partial ? 206 : 200);
      if (request.method === 'HEAD') {
        response.end();
        return;
      }
      await pipeline(
        file.createReadStream({ start: range.start, end: range.end }),
        response,
      );
    } catch {
      response.destroy();
    } finally {
      await file.close();
    }
  }
}
