import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';
import { InconnectVoiceConferenceService } from 'src/modules/inconnect-voice/inconnect-voice-conference.service';
import { forbiddenConference } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceConferenceWebhookService } from 'src/modules/inconnect-voice/inconnect-voice-conference-webhook.service';
import { INCONNECT_VOICE_PATH } from 'src/modules/inconnect-voice/inconnect-voice-config';

const uuid = z.string().uuid();
const commandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['hold', 'resume']), commandId: uuid }).strict(),
  z
    .object({
      action: z.literal('transfer'),
      commandId: uuid,
      target: uuid,
      mode: z.enum(['direct', 'assisted']),
    })
    .strict(),
  z
    .object({ action: z.enum(['complete', 'cancel']), transferId: uuid })
    .strict(),
]);
const offerSchema = z
  .object({ sessionId: uuid, action: z.enum(['accept', 'decline']).optional() })
  .strict();

const parse = <T>(schema: z.ZodType<T>, input: unknown) => {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new BadRequestException('Invalid Voice Conference request');
  return parsed.data;
};

const run = async <T>(action: () => Promise<T>) => {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('Voice Conference is unavailable');
  }
};

@Controller(INCONNECT_VOICE_PATH)
export class InconnectVoiceConferenceController {
  constructor(
    private readonly conference: InconnectVoiceConferenceService,
    private readonly webhook: InconnectVoiceConferenceWebhookService,
    private readonly lines: InconnectVoiceLinesService,
  ) {}

  private async config(id: string, workspaceId?: string) {
    return (await this.lines.existing(id, 'id', workspaceId))?.conference;
  }

  private async requireConfig(id: string, workspaceId?: string) {
    const config = await this.config(id, workspaceId);
    if (!config) throw forbiddenConference();
    return config;
  }

  @Post('conference-hook')
  @UseGuards(PublicEndpointGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  hook(@Req() request: Request & { rawBody?: Buffer }) {
    const id = new URLSearchParams(request.originalUrl.split('?')[1]).get('id');
    return run(async () =>
      this.webhook.webhook(await this.requireConfig(id ?? ''), request),
    );
  }

  @Get('conference/:id')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  state(@Req() request: Request, @Param('id') id: string) {
    return run(async () => {
      const callId = parse(uuid, id);
      const config =
        request.workspace?.id &&
        (await this.config(callId, request.workspace.id));
      return {
        conference: config
          ? await this.conference.status(request, config, callId)
          : null,
      };
    });
  }

  @Get('conference/:id/recipients')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  recipients(@Req() request: Request, @Param('id') id: string) {
    return run(async () =>
      this.conference.recipients(
        request,
        await this.requireConfig(parse(uuid, id), request.workspace?.id),
        parse(uuid, id),
      ),
    );
  }

  @Post('conference/:id')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  command(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return run(async () =>
      this.conference.command(
        request,
        await this.requireConfig(parse(uuid, id), request.workspace?.id),
        parse(uuid, id),
        parse(commandSchema, body),
      ),
    );
  }

  @Post('conference/:id/offer/:participant')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  offer(
    @Req() request: Request,
    @Param('id') id: string,
    @Param('participant') participant: string,
    @Body() body: unknown,
  ) {
    const { sessionId, action } = parse(offerSchema, body);
    return run(async () =>
      this.conference.offer(
        request,
        await this.requireConfig(parse(uuid, id), request.workspace?.id),
        parse(uuid, id),
        parse(uuid, participant),
        sessionId,
        action,
      ),
    );
  }
}
