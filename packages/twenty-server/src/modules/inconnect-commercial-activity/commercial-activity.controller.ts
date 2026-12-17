import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import {
  CommonQueryRunnerException,
  CommonQueryRunnerExceptionCode,
} from 'src/engine/api/common/common-query-runners/errors/common-query-runner.exception';
import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { decodeCommercialActivityCursor } from 'src/modules/inconnect-commercial-activity/commercial-activity-cursor';
import { CommercialActivityService } from 'src/modules/inconnect-commercial-activity/commercial-activity.service';

const activityRequestSchema = z.object({
  objectMetadataId: z.uuid(),
  recordId: z.uuid(),
  view: z.enum(['summary', 'history']).default('summary'),
  channelId: z.uuid().optional(),
});

@Controller('auth/inconnect-commercial-activity')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class CommercialActivityController {
  constructor(private readonly activity: CommercialActivityService) {}

  @Get(':objectMetadataId/:recordId')
  @Header('Cache-Control', 'private, no-store')
  async read(
    @Req() request: Request,
    @Param('objectMetadataId') objectMetadataId: string,
    @Param('recordId') recordId: string,
    @Query('view') view?: string,
    @Query('before') before?: string,
    @Query('channelId') channelId?: string,
  ) {
    const {
      workspace,
      user,
      workspaceMember,
      workspaceMemberId,
      userWorkspaceId,
    } = request;

    if (
      request.tokenType !== JwtTokenTypeEnum.ACCESS ||
      !workspace ||
      !user ||
      !workspaceMember ||
      !workspaceMemberId ||
      !userWorkspaceId ||
      workspaceMember.id !== workspaceMemberId ||
      workspaceMember.userId !== user.id ||
      request.application ||
      request.apiKey ||
      request.impersonationContext?.impersonatorUserWorkspaceId ||
      request.impersonationContext?.impersonatedUserWorkspaceId
    ) {
      throw new ForbiddenException();
    }

    const input = activityRequestSchema.safeParse({
      objectMetadataId,
      recordId,
      view,
      channelId,
    });

    if (!input.success)
      throw new BadRequestException('Invalid activity request');

    const authContext = buildUserAuthContext({
      workspace,
      user,
      workspaceMember,
      workspaceMemberId,
      userWorkspaceId,
    });
    const scope = {
      request,
      authContext,
      objectMetadataId: input.data.objectMetadataId.toLowerCase(),
      recordId: input.data.recordId.toLowerCase(),
    };
    const cursor =
      input.data.view === 'history'
        ? decodeCommercialActivityCursor(before)
        : undefined;
    const selectedChannelId = input.data.channelId?.toLowerCase();

    if (cursor && cursor.communicationChannelId !== selectedChannelId)
      throw new BadRequestException('Invalid activity cursor');

    return withWorkspaceAuthContext(authContext, async () => {
      try {
        await this.activity.assertRecordReadable(scope);
      } catch (error) {
        if (
          error instanceof ForbiddenException ||
          (error instanceof CommonQueryRunnerException &&
            error.code === CommonQueryRunnerExceptionCode.RECORD_NOT_FOUND) ||
          (error instanceof PermissionsException &&
            error.code === PermissionsExceptionCode.PERMISSION_DENIED)
        ) {
          throw new ForbiddenException();
        }

        throw new ServiceUnavailableException();
      }

      return input.data.view === 'history'
        ? this.activity.history(scope, cursor, selectedChannelId)
        : this.activity.summary(scope, selectedChannelId);
    });
  }
}
