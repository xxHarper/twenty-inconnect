import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  HttpException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { INCONNECT_VOICE_PATH } from 'src/modules/inconnect-voice/inconnect-voice-config';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';
import {
  InconnectVoiceInboundService,
  runInboundCallback,
} from 'src/modules/inconnect-voice/inconnect-voice-inbound.service';

import { voicePreferences } from 'src/modules/inconnect-voice/inconnect-voice-availability';

import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';
import { voiceConnectionKey } from 'src/modules/inconnect-voice/inconnect-voice-lines.config';

import { unavailableInbound } from 'src/modules/inconnect-voice/inconnect-voice-inbound.store';

const selection = (key?: string) => {
  if (key === undefined) return undefined;
  const parsed = voiceConnectionKey.safeParse(key);
  if (!parsed.success)
    throw new BadRequestException('Invalid Voice connection');
  return parsed.data;
};

const uuid = z.string().uuid();
const sessionUpdate = z
  .object({
    id: uuid,
    state: z.enum(['registered', 'offline', 'stop']),
    refresh: z.boolean().default(false),
  })
  .strict();

const offerInput = z
  .object({
    sessionId: uuid,
    action: z.enum(['accept', 'decline', 'reconcile']).optional(),
  })
  .strict();

const authenticated = async <T>(operation: () => Promise<T>) => {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('Inbound Voice is unavailable');
  }
};

@Controller(INCONNECT_VOICE_PATH)
export class InconnectVoiceInboundController {
  constructor(
    private readonly inbound: InconnectVoiceInboundService,
    private readonly sessions: InconnectVoiceInboundSessionService,
    private readonly lines: InconnectVoiceLinesService,
  ) {}

  @Get('inbound-connections')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  connections(@Req() request: Request) {
    return authenticated(() => this.lines.receptionOptions(request));
  }

  @Get('inbound-access')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  access(@Req() request: Request, @Query('connection') key?: string) {
    return authenticated(async () =>
      this.sessions.availability(
        request,
        await this.lines.reception(request, selection(key)),
      ),
    );
  }

  @Post('inbound-preference')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  preference(
    @Req() request: Request,
    @Body() body: unknown,
    @Query('connection') key?: string,
  ) {
    const input = z
      .object({ preference: z.enum(voicePreferences) })
      .strict()
      .safeParse(body);
    if (!input.success)
      throw new BadRequestException('Invalid Voice preference');
    return authenticated(async () =>
      this.sessions.availability(
        request,
        await this.lines.reception(request, selection(key)),
        input.data.preference,
      ),
    );
  }

  @Post('inbound-session')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  start(@Req() request: Request, @Query('connection') key?: string) {
    return authenticated(async () =>
      this.sessions.start(
        request,
        await this.lines.reception(request, selection(key)),
      ),
    );
  }

  @Post('inbound-session/update')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  update(
    @Req() request: Request,
    @Body() body: unknown,
    @Query('connection') key?: string,
  ) {
    const input = sessionUpdate.safeParse(body);
    if (!input.success)
      throw new BadRequestException('Invalid Voice session update');
    const { id, state, refresh } = input.data;
    return authenticated(async () => {
      const connection = selection(key);
      const config =
        state === 'stop'
          ? this.lines.retireReception(request, connection)
          : await this.lines.reception(request, connection);
      return this.sessions.update(request, config, id, state, refresh);
    });
  }

  @Post('inbound-offer/:id')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
  @HttpCode(200)
  offer(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const input = offerInput.safeParse(body);
    if (!uuid.safeParse(id).success || !input.success)
      throw new BadRequestException('Invalid Voice offer');
    const { sessionId, action } = input.data;
    return authenticated(async () => {
      if (!request.workspace?.id) throw unavailableInbound();
      const original = await this.lines.existing(
        id,
        'id',
        request.workspace.id,
      );
      if (!original?.reception) throw unavailableInbound();
      return this.inbound.offer(
        request,
        original.reception,
        id,
        sessionId,
        action,
      );
    });
  }

  @Post('inbound')
  @Header('Cache-Control', 'no-store')
  @UseGuards(PublicEndpointGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  receive(@Req() request: Request & { rawBody?: Buffer }) {
    return runInboundCallback(async () => {
      const hints = this.lines.webhookHints(request);
      const original = await this.lines.existing(
        hints.get('CallSid') ?? '',
        'root',
        undefined,
        hints.get('AccountSid') ?? '',
      );
      if (original?.reception) {
        return this.inbound.receive(request, original.reception, true);
      }
      return this.inbound.receive(request, await this.lines.incoming(request));
    });
  }

  @Post('inbound-progress')
  @Header('Cache-Control', 'no-store')
  @UseGuards(PublicEndpointGuard, CustomPermissionGuard)
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  progress(@Req() request: Request & { rawBody?: Buffer }) {
    return runInboundCallback(async () => {
      const hints = this.lines.webhookHints(request);
      const query = new URLSearchParams(request.originalUrl.split('?')[1]);
      const parent = query.get('parent') ?? hints.get('CallSid') ?? '';
      const original = await this.lines.existing(
        parent,
        'root',
        undefined,
        hints.get('AccountSid') ?? '',
      );
      return this.inbound.callback(
        request,
        original?.reception ?? (await this.lines.incoming(request)),
      );
    });
  }
}
