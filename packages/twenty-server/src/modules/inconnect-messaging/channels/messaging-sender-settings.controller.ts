import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpException,
  Param,
  Post,
  Put,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import {
  MessagingSenderSettingsService,
  newMessagingSender,
  updateMessagingSender,
} from 'src/modules/inconnect-messaging/channels/messaging-sender-settings.service';

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const input = schema.safeParse(value);
  if (!input.success)
    throw new BadRequestException('Invalid WhatsApp sender configuration');

  return input.data;
};

const safeResponse = async <T>(action: () => Promise<T>) => {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException();
  }
};

@Controller('auth/inconnect-communication-channels')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class MessagingSenderSettingsController {
  constructor(private readonly senders: MessagingSenderSettingsService) {}

  @Get(':channelId/whatsapp-senders')
  @Header('Cache-Control', 'private, no-store')
  list(@Req() request: Request, @Param('channelId') channelId: string) {
    return safeResponse(() =>
      this.senders.list(request, parse(z.uuid(), channelId)),
    );
  }

  @Post(':channelId/whatsapp-senders')
  @Header('Cache-Control', 'private, no-store')
  create(
    @Req() request: Request,
    @Param('channelId') channelId: string,
    @Body() body: unknown,
  ) {
    if (!request.is('application/json')) throw new BadRequestException();

    return safeResponse(() =>
      this.senders.create(
        request,
        parse(z.uuid(), channelId),
        parse(newMessagingSender, body),
      ),
    );
  }

  @Put(':channelId/whatsapp-senders/:id')
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() request: Request,
    @Param('channelId') channelId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    if (!request.is('application/json')) throw new BadRequestException();

    return safeResponse(() =>
      this.senders.update(
        request,
        parse(z.uuid(), channelId),
        parse(z.uuid(), id),
        parse(updateMessagingSender, body),
      ),
    );
  }

  @Post('messaging/activate')
  @Header('Cache-Control', 'private, no-store')
  activate(@Req() request: Request, @Body() body: unknown) {
    if (!request.is('application/json')) throw new BadRequestException();
    parse(z.strictObject({ confirm: z.literal(true) }), body);

    return safeResponse(() => this.senders.activate(request));
  }
}
