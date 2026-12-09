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
  InconnectVoiceLinesService,
  voiceLineInput,
  voiceLineUpdate,
} from 'src/modules/inconnect-voice/inconnect-voice-lines.service';

const uuid = z.string().uuid();
const dispatch = async <T>(action: () => Promise<T>) => {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException();
  }
};
const parse = <T>(schema: z.ZodType<T>, value: unknown) => {
  const input = schema.safeParse(value);
  if (!input.success)
    throw new BadRequestException('Invalid Voice line configuration');
  return input.data;
};

@Controller('auth/inconnect-communication-channels/:channelId/voice-lines')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class InconnectVoiceLinesController {
  constructor(private readonly lines: InconnectVoiceLinesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() request: Request, @Param('channelId') channelId: string) {
    return dispatch(() =>
      this.lines.listSettings(request, parse(uuid, channelId)),
    );
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(
    @Req() request: Request,
    @Param('channelId') channelId: string,
    @Body() body: unknown,
  ) {
    if (!request.is('application/json')) throw new BadRequestException();
    return dispatch(() =>
      this.lines.save(
        request,
        parse(uuid, channelId),
        parse(voiceLineInput, body),
      ),
    );
  }

  @Put(':id')
  @Header('Cache-Control', 'private, no-store')
  update(
    @Req() request: Request,
    @Param('channelId') channelId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    if (!request.is('application/json')) throw new BadRequestException();
    const { revision, ...values } = parse(voiceLineUpdate, body);
    return dispatch(() =>
      this.lines.save(request, parse(uuid, channelId), values, {
        id: parse(uuid, id),
        revision,
      }),
    );
  }
}
