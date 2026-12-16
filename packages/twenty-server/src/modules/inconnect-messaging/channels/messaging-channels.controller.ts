import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { requireCommunicationChannelActor } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { MessagingContextualConversationService } from 'src/modules/inconnect-messaging/channels/messaging-contextual-conversation.service';
import { MessagingSenderDirectoryService } from 'src/modules/inconnect-messaging/channels/messaging-sender-directory.service';
import { InconnectMessagingConversationWorkStateFilter } from 'src/modules/inconnect-messaging/dtos/inconnect-messaging-work-state.dto';
import { InconnectMessagingOutboundUploadService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbound-upload.service';
import { InconnectMessagingReadService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-read.service';

const filters = z.strictObject({
  channelId: z.uuid().optional(),
  senderId: z.uuid().optional(),
  after: z.string().max(1024).optional(),
  search: z.string().max(150).optional(),
  workState: z.enum(InconnectMessagingConversationWorkStateFilter).optional(),
});
const target = z.strictObject({
  objectMetadataId: z.uuid(),
  recordId: z.uuid(),
});
const existing = target.extend({ senderId: z.uuid() });
const start = existing
  .extend({
    confirmLinkExisting: z.literal(true).optional(),
  })
  .strict();

const upload = z.strictObject({
  conversationId: z.uuid(),
  clientUploadId: z.uuid(),
  filename: z.string().max(180),
  type: z.string().max(20),
  size: z.number().int().positive(),
});

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException();

  return result.data;
};

@Controller('auth/inconnect-messaging/channels')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, NoPermissionGuard)
export class MessagingChannelsController {
  constructor(
    private readonly directory: MessagingSenderDirectoryService,
    private readonly contextual: MessagingContextualConversationService,
    private readonly read: InconnectMessagingReadService,
    private readonly uploads: InconnectMessagingOutboundUploadService,
  ) {}

  @Get('senders')
  @Header('Cache-Control', 'private, no-store')
  senders(@Req() request: Request) {
    return this.withRequestAuth(request, (authContext) =>
      this.directory.list(authContext),
    );
  }

  @Get('conversations')
  @Header('Cache-Control', 'private, no-store')
  conversations(@Req() request: Request, @Query() query: unknown) {
    return this.withRequestAuth(request, (authContext) =>
      this.read.getConversations({ authContext, ...parse(filters, query) }),
    );
  }

  @Get('conversations/:id')
  @Header('Cache-Control', 'private, no-store')
  conversation(@Req() request: Request, @Param('id') id: string) {
    return this.withRequestAuth(request, (authContext) =>
      this.read.getConversation({
        authContext,
        conversationId: parse(z.uuid(), id),
      }),
    );
  }

  @Get('contextual-senders')
  @Header('Cache-Control', 'private, no-store')
  contextualSenders(@Req() request: Request, @Query() query: unknown) {
    return this.withRequestAuth(request, (authContext) =>
      this.contextual.listSenders(authContext, parse(target, query)),
    );
  }

  @Get('contextual-conversation')
  @Header('Cache-Control', 'private, no-store')
  contextualConversation(@Req() request: Request, @Query() query: unknown) {
    const { senderId, ...record } = parse(existing, query);

    return this.withRequestAuth(request, (authContext) =>
      this.contextual.resolveExisting(authContext, record, senderId),
    );
  }

  @Post('outbound-uploads')
  @Header('Cache-Control', 'private, no-store')
  createUpload(@Req() request: Request, @Body() body: unknown) {
    if (!request.is('application/json')) throw new BadRequestException();

    return this.withRequestAuth(request, (authContext) =>
      this.uploads.createUpload({ authContext, ...parse(upload, body) }),
    );
  }

  @Post('open-conversation')
  @Header('Cache-Control', 'private, no-store')
  open(@Req() request: Request, @Body() body: unknown) {
    if (!request.is('application/json')) throw new BadRequestException();
    const { senderId, confirmLinkExisting, ...record } = parse(start, body);

    return this.withRequestAuth(request, (authContext) =>
      this.contextual.open(authContext, record, senderId, confirmLinkExisting),
    );
  }

  private withRequestAuth<T>(
    request: Request,
    run: (authContext: UserWorkspaceAuthContext) => Promise<T>,
  ) {
    const { workspace, user, workspaceMember } = request;
    const { userWorkspaceId, workspaceMemberId } =
      requireCommunicationChannelActor(request);

    if (!workspace || !user || !workspaceMember) {
      throw new ForbiddenException();
    }

    const authContext = buildUserAuthContext({
      workspace,
      user,
      workspaceMember,
      userWorkspaceId,
      workspaceMemberId,
    });

    // The JWT guard hydrates these routes without setting the workspace storage.
    return withWorkspaceAuthContext(authContext, () => run(authContext));
  }
}
