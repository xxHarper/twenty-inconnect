import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { ApiPath } from 'twenty-shared/types';
import { z } from 'zod';

import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';

import {
  equalLeadCaptureSecrets,
  LeadCaptureMeta,
  parseLeadCaptureNotifications,
  verifyLeadCaptureSignature,
} from './lead-capture-meta';
import { LeadCaptureStore } from './lead-capture-store';

const challengeInput = z.object({
  'hub.mode': z.literal('subscribe'),
  'hub.challenge': z.string().regex(/^\d{1,64}$/),
  'hub.verify_token': z.string().max(1024),
});

export const assertLeadCaptureEnabled = () => {
  if (process.env.INCONNECT_LEAD_CAPTURE_ENABLED !== 'true')
    throw new ServiceUnavailableException({ code: 'LEAD_CAPTURE_DISABLED' });
};

@Controller(`${ApiPath.Webhooks}/inconnect-lead-capture/meta`)
@UseGuards(PublicEndpointGuard, NoPermissionGuard)
export class LeadCaptureWebhookController {
  constructor(
    private readonly meta: LeadCaptureMeta,
    private readonly store: LeadCaptureStore,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  verify(@Query() query: unknown) {
    assertLeadCaptureEnabled();
    const token = process.env.INCONNECT_LEAD_CAPTURE_META_VERIFY_TOKEN;
    const input = challengeInput.safeParse(query);
    if (
      !token ||
      !input.success ||
      !equalLeadCaptureSecrets(input.data['hub.verify_token'], token)
    )
      throw new ForbiddenException();
    return input.data['hub.challenge'];
  }

  @Post()
  @HttpCode(200)
  async ingest(@Req() request: RawBodyRequest<Request>) {
    assertLeadCaptureEnabled();
    const body = request.rawBody;
    const signatures = request.headersDistinct['x-hub-signature-256'];
    if (
      !body ||
      body.length > 1_048_576 ||
      !request.is('application/json') ||
      signatures?.length !== 1 ||
      (request.get('content-encoding') ?? 'identity').toLowerCase() !==
        'identity'
    )
      throw new BadRequestException();
    if (!verifyLeadCaptureSignature(body, signatures[0], this.meta.secret()))
      throw new ForbiddenException();

    let events;
    try {
      events = parseLeadCaptureNotifications(body);
      if (events.length > 1000) throw new Error('BATCH_LIMIT');
    } catch {
      throw new BadRequestException();
    }
    try {
      await this.store.accept(events);
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
