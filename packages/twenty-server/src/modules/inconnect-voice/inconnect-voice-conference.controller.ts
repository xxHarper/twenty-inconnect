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
import { getVoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { InconnectVoiceConferenceService } from 'src/modules/inconnect-voice/inconnect-voice-conference.service';
import { forbiddenConference } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceConferenceWebhookService } from 'src/modules/inconnect-voice/inconnect-voice-conference-webhook.service';
import {
  getVoiceInboundConfig,
  INCONNECT_VOICE_PATH,
} from 'src/modules/inconnect-voice/inconnect-voice-config';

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

const getConfig = () => {
  const voice = getVoiceInboundConfig();
  return voice && getVoiceConferenceConfig(voice);
};
const requireConfig = () => {
  const config = getConfig();
  if (!config) throw forbiddenConference();
  return config;
};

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
  ) {}

  @Post('conference-hook')
  @UseGuards(PublicEndpointGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  hook(@Req() request: Request & { rawBody?: Buffer }) {
    return run(() => this.webhook.webhook(requireConfig(), request));
  }

  @Get('conference/:id')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  state(@Req() request: Request, @Param('id') id: string) {
    const config = getConfig();
    if (!config) return { conference: null };
    return run(async () => ({
      conference: await this.conference.status(
        request,
        config,
        parse(uuid, id),
      ),
    }));
  }

  @Get('conference/:id/recipients')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @Header('Cache-Control', 'no-store')
  recipients(@Req() request: Request, @Param('id') id: string) {
    return run(() =>
      this.conference.recipients(request, requireConfig(), parse(uuid, id)),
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
    return run(() =>
      this.conference.command(
        request,
        requireConfig(),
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
    return run(() =>
      this.conference.offer(
        request,
        requireConfig(),
        parse(uuid, id),
        parse(uuid, participant),
        sessionId,
        action,
      ),
    );
  }
}
