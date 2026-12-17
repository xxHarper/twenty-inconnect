import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Header,
  HttpException,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import { type Request } from 'express';
import { z } from 'zod';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { requireCommunicationChannelActor } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { MetaBillingEvidenceService } from 'src/modules/inconnect-messaging/accounting/meta-billing-evidence.service';

@Controller('auth/inconnect-messaging/financial-evidence')
@UseGuards(JwtAuthGuard, WorkspaceAuthGuard, CustomPermissionGuard)
export class MessagingFinancialEvidenceController {
  constructor(
    private readonly billing: MetaBillingEvidenceService,
    private readonly catalog: MessagingAccountingCatalogService,
  ) {}

  @Post('meta-connections/:id/currency')
  @Header('Cache-Control', 'private, no-store')
  attestCurrency(@Req() request: Request, @Param('id') id: string) {
    return this.run(request, id, (auth, connectionId) =>
      this.billing.attestCurrency(auth, connectionId),
    );
  }

  @Post('meta-messages/:id/qualification')
  @Header('Cache-Control', 'private, no-store')
  qualifyMessage(@Req() request: Request, @Param('id') id: string) {
    return this.run(request, id, (auth, messageId) =>
      this.catalog.qualifyDeliveredMetaMessage(auth, messageId),
    );
  }

  private async run<T>(
    request: Request,
    id: string,
    operation: (auth: UserWorkspaceAuthContext, id: string) => Promise<T>,
  ) {
    const actor = requireCommunicationChannelActor(request);
    const { workspace, user, workspaceMember } = request;
    if (!workspace || !user || !workspaceMember) throw new ForbiddenException();

    const resourceId = z.uuid().safeParse(id);
    if (
      !resourceId.success ||
      !request.is('application/json') ||
      !z.strictObject({}).safeParse(request.body).success
    ) {
      throw new BadRequestException();
    }

    const auth = buildUserAuthContext({
      workspace,
      user,
      workspaceMember,
      userWorkspaceId: actor.userWorkspaceId,
      workspaceMemberId: actor.workspaceMemberId,
    });

    try {
      return await withWorkspaceAuthContext(auth, () =>
        operation(auth, resourceId.data),
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    }
  }
}
