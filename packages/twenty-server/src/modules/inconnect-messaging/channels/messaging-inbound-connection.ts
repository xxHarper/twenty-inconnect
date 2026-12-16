import { type EntityManager } from 'typeorm';

import {
  canUseMessagingConnection,
  messagingConnectionTable,
  messagingChannelJoin,
} from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { type InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingWebhookException } from 'src/modules/inconnect-messaging/exceptions/inconnect-messaging-webhook.exception';

export const assertMessagingInboundConnection = async (
  manager: EntityManager,
  workspaceId: string,
  connectionId: string,
  verified?: InconnectMessagingProviderConnectionEntity,
) => {
  const [current] = await manager.query<
    Pick<
      InconnectMessagingProviderConnectionEntity,
      | 'credentialsVersion'
      | 'encryptedCredentials'
      | 'externalAccountIdentifier'
      | 'normalizedSenderAddress'
      | 'inboundRoutingKey'
      | 'provider'
      | 'providerSenderOrServiceIdentifier'
    >[]
  >(
    `SELECT "credentialsVersion", "encryptedCredentials", "externalAccountIdentifier",
            "normalizedSenderAddress", "inboundRoutingKey", provider, "providerSenderOrServiceIdentifier"
     FROM ${messagingConnectionTable}
     WHERE id = $1 AND "workspaceId" = $2 AND provider IN ('TWILIO', 'META') AND channel = 'WHATSAPP'
     FOR SHARE`,
    [connectionId, workspaceId],
  );

  if (current !== undefined) {
    await manager.query(
      `SELECT channel.id FROM ${messagingConnectionTable} sender JOIN ${messagingChannelJoin}
       WHERE sender.id = $1 AND sender."workspaceId" = $2 FOR SHARE OF channel`,
      [connectionId, workspaceId],
    );
  }

  if (
    current === undefined ||
    (verified !== undefined &&
      (current.credentialsVersion !== verified.credentialsVersion ||
        current.encryptedCredentials !== verified.encryptedCredentials ||
        current.externalAccountIdentifier !==
          verified.externalAccountIdentifier ||
        current.normalizedSenderAddress !== verified.normalizedSenderAddress ||
        current.inboundRoutingKey !== verified.inboundRoutingKey ||
        (verified.provider === 'META' &&
          (current.provider !== verified.provider ||
            current.providerSenderOrServiceIdentifier !==
              verified.providerSenderOrServiceIdentifier)))) ||
    !(await canUseMessagingConnection(
      manager,
      workspaceId,
      connectionId,
      'inbound',
    ))
  ) {
    throw new InconnectMessagingWebhookException('CONNECTION_DISABLED', false);
  }
};
