import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpException,
  Param,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { type Request } from 'express';
import { z } from 'zod';

import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

import {
  leadCaptureFormConfiguration,
  leadCaptureFormInput,
  leadCaptureMetaId,
  leadCaptureMetaValues,
  leadCaptureRevision,
  leadCaptureStatuses,
  leadCaptureUuid,
  LeadCaptureReview,
} from './lead-capture-input';
import { leadCaptureAnswers, LeadCaptureMetaError } from './lead-capture-meta';
import { LeadCaptureSettings } from './lead-capture-settings';

const parse = <T>(schema: z.ZodType<T>, input: unknown) => {
  const value = schema.safeParse(input);
  if (!value.success)
    throw new BadRequestException({ code: 'INVALID_LEAD_CAPTURE_INPUT' });
  return value.data;
};

const dispatch = async <T>(operation: () => Promise<T>) => {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    if (
      error instanceof LeadCaptureReview ||
      error instanceof LeadCaptureMetaError
    ) {
      throw new UnprocessableEntityException({ code: error.reason });
    }
    throw new ServiceUnavailableException({ code: 'LEAD_CAPTURE_UNAVAILABLE' });
  }
};

const formHistory = z
  .object({
    formId: leadCaptureUuid.optional(),
    status: z.enum(leadCaptureStatuses).optional(),
    pageId: leadCaptureMetaId.optional(),
    since: z.string().datetime().optional(),
    until: z.string().datetime().optional(),
    before: leadCaptureUuid.optional(),
    receiptId: leadCaptureUuid.optional(),
  })
  .strict();

@Controller('auth/inconnect-lead-capture')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class LeadCaptureSettingsController {
  constructor(private readonly settings: LeadCaptureSettings) {}

  @Post('identity/publish')
  publishIdentity(@Req() request: Request, @Body() body: unknown) {
    this.requireJson(request);
    parse(z.object({ confirmed: z.literal(true) }).strict(), body);
    return dispatch(() => this.settings.publishIdentity(request));
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() request: Request) {
    return dispatch(() => this.settings.list(request));
  }

  @Post('oauth/start')
  oauthStart(@Req() request: Request) {
    this.requireJson(request);
    return dispatch(() => this.settings.oauthStart(request));
  }

  @Post('oauth/complete')
  oauthComplete(@Req() request: Request, @Body() body: unknown) {
    this.requireJson(request);
    return dispatch(() =>
      this.settings.oauthComplete(
        request,
        parse(
          z
            .object({
              code: z.string().min(1).max(4096),
              state: z.string().min(20).max(1024),
            })
            .strict(),
          body,
        ),
      ),
    );
  }

  @Get('accounts/:accountId/pages')
  @Header('Cache-Control', 'private, no-store')
  pages(@Req() request: Request, @Param('accountId') accountId: string) {
    return dispatch(() =>
      this.settings.availablePages(
        request,
        parse(leadCaptureMetaId, accountId),
      ),
    );
  }

  @Post('pages')
  connectPage(@Req() request: Request, @Body() body: unknown) {
    this.requireJson(request);
    const { accountId, pageId } = parse(
      z
        .object({ accountId: leadCaptureMetaId, pageId: leadCaptureMetaId })
        .strict(),
      body,
    );
    return dispatch(() =>
      this.settings.connectPage(request, accountId, pageId),
    );
  }

  @Post('pages/:pageId/subscribe')
  subscribe(@Req() request: Request, @Param('pageId') pageId: string) {
    this.requireJson(request);
    return dispatch(() =>
      this.settings.subscribe(request, parse(leadCaptureMetaId, pageId)),
    );
  }

  @Get('pages/:pageId/forms')
  @Header('Cache-Control', 'private, no-store')
  forms(@Req() request: Request, @Param('pageId') pageId: string) {
    return dispatch(() =>
      this.settings.availableForms(request, parse(leadCaptureMetaId, pageId)),
    );
  }

  @Post('forms')
  save(@Req() request: Request, @Body() body: unknown) {
    this.requireJson(request);
    return dispatch(() =>
      this.settings.save(request, parse(leadCaptureFormInput, body)),
    );
  }

  @Post('forms/preview')
  @Header('Cache-Control', 'private, no-store')
  preview(@Req() request: Request, @Body() body: unknown) {
    this.requireJson(request);
    const { configuration, answers, metadata } = parse(
      z
        .object({
          configuration: leadCaptureFormConfiguration,
          answers: leadCaptureAnswers,
          metadata: leadCaptureMetaValues.optional(),
        })
        .strict(),
      body,
    );
    return dispatch(() =>
      this.settings.preview(request, configuration, answers, metadata),
    );
  }

  @Post('forms/:id/pause')
  pause(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    this.requireJson(request);
    const { revision } = parse(
      z.object({ revision: leadCaptureRevision }).strict(),
      body,
    );
    return dispatch(() =>
      this.settings.pause(request, parse(leadCaptureUuid, id), revision),
    );
  }

  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  history(@Req() request: Request, @Query() query: unknown) {
    return dispatch(() =>
      this.settings.history(request, parse(formHistory, query)),
    );
  }

  @Post('history/:id/retry')
  retry(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    this.requireJson(request);
    const input = parse(
      z.object({ useCurrentRevision: z.boolean().optional() }).strict(),
      body,
    );
    return dispatch(() =>
      this.settings.retry(
        request,
        parse(leadCaptureUuid, id),
        input.useCurrentRevision === true,
      ),
    );
  }

  @Get('history/:id/record')
  @Header('Cache-Control', 'private, no-store')
  recordLink(@Req() request: Request, @Param('id') id: string) {
    return dispatch(() =>
      this.settings.recordLink(request, parse(leadCaptureUuid, id)),
    );
  }

  @Post('forms/:id/historical')
  startHistorical(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    this.requireJson(request);
    const { startAt, endAt } = parse(
      z
        .object({
          startAt: z.string().datetime(),
          endAt: z.string().datetime(),
          confirmed: z.literal(true),
        })
        .strict(),
      body,
    );
    return dispatch(() =>
      this.settings.startHistorical(request, parse(leadCaptureUuid, id), {
        startAt,
        endAt,
      }),
    );
  }

  private requireJson(request: Request) {
    if (!request.is('application/json')) throw new BadRequestException();
  }
}
