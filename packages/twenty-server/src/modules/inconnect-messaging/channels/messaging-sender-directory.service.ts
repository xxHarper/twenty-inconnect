import { Injectable } from '@nestjs/common';

import { DataSource, type EntityManager } from 'typeorm';

import { isUserAuthContext } from 'src/engine/core-modules/auth/guards/is-user-auth-context.guard';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { communicationChannelMemberEligibility } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import {
  messagingChannelJoin,
  messagingChannelsActivated,
  messagingConnectionTable,
  messagingSenderReady,
} from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { hasConfiguredMessagingSender } from 'src/modules/inconnect-messaging/channels/messaging-sender-credentials';
import { type InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

type SenderDirectoryRow = Pick<
  InconnectMessagingProviderConnectionEntity,
  | 'workspaceId'
  | 'externalAccountIdentifier'
  | 'encryptedCredentials'
  | 'id'
  | 'provider'
> & {
  channelId: string;
  channelName: string;
  name: string;
  number: string;
  outboundReady: boolean;
  inboundReady: boolean;
};

@Injectable()
export class MessagingSenderDirectoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
    private readonly encryption: SecretEncryptionService,
  ) {}

  async list(authContext: WorkspaceAuthContext) {
    if (
      !isUserAuthContext(authContext) ||
      !(await this.authorization.canAccessMessaging(authContext))
    ) {
      return { activated: false, senders: [] };
    }

    const [mode] = await this.dataSource.query<{ activated: boolean }[]>(
      `SELECT ${messagingChannelsActivated('$1::uuid')} AS activated`,
      [authContext.workspace.id],
    );
    if (!mode.activated) return { activated: false, senders: [] };

    const [hasSendPermission, senders] = await Promise.all([
      this.authorization.canStageOutboundUpload(authContext),
      this.findEligible(
        authContext.workspace.id,
        authContext.workspaceMemberId,
        this.dataSource.manager,
      ),
    ]);

    return {
      activated: true,
      senders: await Promise.all(
        senders.map(async (row) => {
          const configured = await hasConfiguredMessagingSender(
            this.dataSource.manager,
            this.encryption,
            row,
          );

          return {
            id: row.id,
            channelId: row.channelId,
            channelName: row.channelName,
            name: row.name,
            number: row.number,
            outboundReady: configured && row.outboundReady,
            inboundReady: configured && row.inboundReady,
            canSend: hasSendPermission && configured && row.outboundReady,
          };
        }),
      ),
    };
  }

  async canSendFrom(
    authContext: WorkspaceAuthContext,
    senderId: string,
    manager: EntityManager,
    { lockSender = true }: { lockSender?: boolean } = {},
  ) {
    if (
      !isUserAuthContext(authContext) ||
      !(await this.authorization.canStageOutboundUpload(authContext))
    )
      return false;

    const [sender] = await this.findEligible(
      authContext.workspace.id,
      authContext.workspaceMemberId,
      manager,
      senderId,
      lockSender,
    );

    return (
      sender !== undefined &&
      sender.outboundReady &&
      (await hasConfiguredMessagingSender(manager, this.encryption, sender))
    );
  }

  private async findEligible(
    workspaceId: string,
    memberId: string,
    manager: EntityManager,
    senderId?: string,
    lockSender = false,
  ) {
    return manager.query<SenderDirectoryRow[]>(
      `SELECT sender.id, sender."workspaceId", channel.id AS "channelId",
              channel.name AS "channelName", sender."displayName" AS name,
              sender.provider, sender."normalizedSenderAddress" AS number, sender."encryptedCredentials", sender."externalAccountIdentifier",
              (${messagingSenderReady('outbound')}) AS "outboundReady",
              (${messagingSenderReady('inbound')}) AS "inboundReady"
       FROM ${messagingConnectionTable} sender JOIN ${messagingChannelJoin}
       WHERE sender."workspaceId" = $1 AND ($3::uuid IS NULL OR sender.id = $3)
         AND ${messagingChannelsActivated('$1::uuid')}
         AND channel."isActive" AND ${communicationChannelMemberEligibility('$2')}
       ORDER BY channel.name, sender."displayName", sender.id
       ${lockSender ? 'FOR SHARE OF sender' : ''}`,
      [workspaceId, memberId, senderId ?? null],
    );
  }
}
