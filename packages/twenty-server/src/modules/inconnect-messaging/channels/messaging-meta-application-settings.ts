import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type PlaintextString } from 'src/engine/core-modules/secret-encryption/branded-strings/plaintext-string.type';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import {
  decryptMetaApplication,
  metaApplicationTable,
  type MetaApplicationRow,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-configuration';
import {
  metaApplicationSecrets,
  metaGraphVersion,
  metaId,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

export const newMetaApplication = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('existing'), appId: metaId }),
  z.strictObject({
    kind: z.literal('new'),
    appId: metaId,
    graphVersion: metaGraphVersion,
    secrets: metaApplicationSecrets,
  }),
]);

export const rotateMetaApplication = z.strictObject({
  revision: z.string().regex(/^[1-9][0-9]{0,18}$/),
  graphVersion: metaGraphVersion,
  secrets: metaApplicationSecrets,
});

const encrypt = (
  encryption: SecretEncryptionService,
  workspaceId: string,
  secrets: z.infer<typeof metaApplicationSecrets>,
) =>
  encryption.encryptVersioned(JSON.stringify(secrets) as PlaintextString, {
    workspaceId,
  });

export const prepareMetaApplication = async (
  manager: EntityManager,
  encryption: SecretEncryptionService,
  workspaceId: string,
  application: z.infer<typeof newMetaApplication>,
) => {
  if (application.kind === 'new') {
    const inserted = await manager.query<{ appId: string }[]>(
      `INSERT INTO ${metaApplicationTable} ("appId", "workspaceId", "routingKey", "graphVersion", "encryptedCredentials")
        VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("appId") DO NOTHING RETURNING "appId"`,
      [
        application.appId,
        workspaceId,
        randomUUID(),
        application.graphVersion,
        encrypt(encryption, workspaceId, application.secrets),
      ],
    );
    if (inserted.length !== 1)
      throw new ConflictException('Meta application is unavailable');
  } else {
    const [app] = await manager.query<MetaApplicationRow[]>(
      `SELECT * FROM ${metaApplicationTable} WHERE "appId" = $1 AND "workspaceId" = $2 FOR SHARE`,
      [application.appId, workspaceId],
    );
    if (app === undefined)
      throw new UnprocessableEntityException('Meta application is unavailable');
    try {
      decryptMetaApplication(encryption, app);
      metaGraphVersion.parse(app.graphVersion);
    } catch {
      throw new UnprocessableEntityException(
        'Meta application credentials are unavailable',
      );
    }
  }

  return application.appId;
};

export const replaceMetaApplicationSecrets = async (
  manager: EntityManager,
  encryption: SecretEncryptionService,
  workspaceId: string,
  appId: string,
  input: z.infer<typeof rotateMetaApplication>,
) => {
  const results = await manager.query<{ appId: string }[]>(
    `WITH rotated AS (
       UPDATE ${metaApplicationTable}
       SET "encryptedCredentials" = $4, "graphVersion" = $5, revision = revision + 1
       WHERE "appId" = $1 AND "workspaceId" = $2 AND revision = $3
       RETURNING "appId"
     ) SELECT "appId" FROM rotated`,
    [
      appId,
      workspaceId,
      input.revision,
      encrypt(encryption, workspaceId, input.secrets),
      input.graphVersion,
    ],
  );
  if (results.length !== 1)
    throw new ConflictException('Meta application configuration has changed');
};
