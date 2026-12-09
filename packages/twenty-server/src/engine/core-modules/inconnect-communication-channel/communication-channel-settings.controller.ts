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

import {
  communicationChannelIdSchema,
  createCommunicationChannelSchema,
  updateCommunicationChannelSchema,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-input';
import { CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

const respond = async <T>(operation: () => Promise<T>) => {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }
    throw new ServiceUnavailableException();
  }
};

@Controller('auth/inconnect-communication-channels')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class CommunicationChannelSettingsController {
  constructor(private readonly channels: CommunicationChannelSettingsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() request: Request) {
    return respond(() => this.channels.list(request));
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(@Req() request: Request, @Body() body: unknown) {
    const input = createCommunicationChannelSchema.safeParse(body);

    if (!request.is('application/json') || !input.success) {
      throw new BadRequestException({ code: 'INVALID_CHANNEL_INPUT' });
    }

    return respond(() => this.channels.save(request, input.data));
  }

  @Put(':id')
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const input = updateCommunicationChannelSchema.safeParse(body);
    const channelId = communicationChannelIdSchema.safeParse(id);

    if (
      !request.is('application/json') ||
      !input.success ||
      !channelId.success
    ) {
      throw new BadRequestException({ code: 'INVALID_CHANNEL_INPUT' });
    }

    const { revision, ...values } = input.data;

    return respond(() =>
      this.channels.save(request, values, { id: channelId.data, revision }),
    );
  }
}
