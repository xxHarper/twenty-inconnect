import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { pipeline } from 'node:stream/promises';

import { type Request, type Response } from 'express';
import { z } from 'zod';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { getContentDisposition } from 'src/engine/core-modules/file/utils/get-content-disposition.utils';
import { requireCommunicationChannelActor } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { InconnectMessagingAttachmentAccessService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-attachment-access.service';
import { getInconnectMessagingDownloadFilename } from 'src/modules/inconnect-messaging/utils/inconnect-messaging-download-filename';

@Controller([
  'auth/inconnect-messaging/attachments',
  'inconnect-messaging/attachments',
])
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, NoPermissionGuard)
export class InconnectMessagingAttachmentController {
  constructor(
    private readonly attachmentAccessService: InconnectMessagingAttachmentAccessService,
  ) {}

  @Get(':attachmentId')
  async getAttachment(
    @Param('attachmentId') attachmentId: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!z.uuid().safeParse(attachmentId).success) {
      throw new NotFoundException();
    }

    const { workspace, user, workspaceMember } = request;
    const { userWorkspaceId, workspaceMemberId } =
      requireCommunicationChannelActor(request);

    if (!workspace || !user || !workspaceMember) {
      throw new NotFoundException();
    }

    const authContext = buildUserAuthContext({
      workspace,
      user,
      workspaceMember,
      userWorkspaceId,
      workspaceMemberId,
    });

    // The REST JWT guard populates the request but does not set the workspace storage.
    const attachment = await withWorkspaceAuthContext(authContext, () =>
      this.attachmentAccessService.getAuthorizedAttachment({
        authContext,
        attachmentId,
      }),
    );

    if (attachment === null) throw new NotFoundException();

    const safeFilename = getInconnectMessagingDownloadFilename(
      attachment.filename.replace(/[\r\n]/g, '_').slice(0, 180),
      attachment.mimeType,
    );

    response.setHeader('Content-Type', attachment.mimeType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader(
      'Content-Disposition',
      `${getContentDisposition(attachment.mimeType)}; filename*=UTF-8''${encodeURIComponent(safeFilename)}`,
    );

    await pipeline(attachment.stream, response);
  }
}
