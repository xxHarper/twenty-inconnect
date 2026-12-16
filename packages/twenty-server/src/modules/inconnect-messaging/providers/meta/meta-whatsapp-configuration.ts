import { type EntityManager } from 'typeorm';

import { type EncryptedString } from 'src/engine/core-modules/secret-encryption/branded-strings/encrypted-string.type';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { messagingConnectionTable } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import {
  metaApplicationSecrets,
  metaSenderCredentials,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

export const metaApplicationTable = 'core."inconnectMessagingMetaApplication"';

export type MetaApplicationRow = {
  appId: string;
  workspaceId: string;
  routingKey: string;
  graphVersion: string;
  encryptedCredentials: EncryptedString;
  revision: string;
};

export const decryptMetaApplication = (
  encryption: SecretEncryptionService,
  app: MetaApplicationRow,
) => {
  const plaintext = encryption.decryptVersionedOrThrow(
    app.encryptedCredentials,
    {
      workspaceId: app.workspaceId,
    },
  );

  return metaApplicationSecrets.parse(JSON.parse(plaintext));
};

export const readMetaSenderCredentials = async (
  manager: EntityManager,
  encryption: SecretEncryptionService,
  connection: { id: string; workspaceId: string },
) => {
  const [app] = await manager.query<
    Array<MetaApplicationRow & { wabaId: string; phoneNumberId: string }>
  >(
    `SELECT app.*, sender."externalAccountIdentifier" AS "wabaId",
        sender."providerSenderOrServiceIdentifier" AS "phoneNumberId"
      FROM ${messagingConnectionTable} sender
      JOIN ${metaApplicationTable} app
        ON app."appId" = sender."metaAppId" AND app."workspaceId" = sender."workspaceId"
      WHERE sender.id = $1 AND sender."workspaceId" = $2
        AND sender.provider = 'META' AND sender.channel = 'WHATSAPP'`,
    [connection.id, connection.workspaceId],
  );

  if (app === undefined) throw new Error('Missing Meta sender configuration');

  return metaSenderCredentials.parse({
    ...decryptMetaApplication(encryption, app),
    appId: app.appId,
    graphVersion: app.graphVersion,
    wabaId: app.wabaId,
    phoneNumberId: app.phoneNumberId,
  });
};
