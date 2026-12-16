import {
  BadRequestException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Param,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { ApiPath } from 'twenty-shared/types';

import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { PublicEndpointGuard } from 'src/engine/guards/public-endpoint.guard';
import { MetaWhatsappWebhookIngress } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-webhook-ingress';

@Controller(`${ApiPath.Webhooks}/inconnect-messaging/meta/whatsapp/:routingKey`)
@UseGuards(PublicEndpointGuard, NoPermissionGuard)
export class MetaWhatsappWebhookController {
  constructor(private readonly ingress: MetaWhatsappWebhookIngress) {}

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async verify(
    @Param('routingKey') routingKey: string,
    @Query() query: unknown,
  ) {
    try {
      return await this.ingress.challenge(routingKey, query);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    }
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Param('routingKey') routingKey: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const signatures = request.headersDistinct['x-hub-signature-256'];
    if (
      request.rawBody === undefined ||
      !request.is('application/json') ||
      (request.get('content-encoding') ?? 'identity').toLowerCase() !==
        'identity' ||
      signatures?.length !== 1
    )
      throw new BadRequestException();

    try {
      await this.ingress.accept(
        routingKey,
        request.rawBody,
        signatures[0],
        new Date(),
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    }
  }
}
