import { type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type EncryptedString } from 'src/engine/core-modules/secret-encryption/branded-strings/encrypted-string.type';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';

import { readMetaSenderCredentials } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-configuration';
import { type InconnectMessagingJson } from 'src/modules/inconnect-messaging/types/inconnect-messaging-domain.type';

export const messagingTwilioAccountSid = z
  .string()
  .regex(/^AC[0-9a-fA-F]{32}$/);
export const messagingTwilioAuthToken = z.string().regex(/^[0-9a-fA-F]{32}$/);

const credentialsSchema = z.object({
  accountSid: messagingTwilioAccountSid,
  authToken: messagingTwilioAuthToken,
});

type SenderCredentialsRow = {
  id?: string;
  workspaceId: string;
  provider?: string;
  externalAccountIdentifier: string | null;
  encryptedCredentials: EncryptedString | null;
};

export const usesSharedMessagingCredentials = (row: { provider?: string }) =>
  row.provider === 'META';

export const readMessagingSenderCredentials = async (
  manager: EntityManager,
  encryption: SecretEncryptionService,
  row: SenderCredentialsRow,
): Promise<InconnectMessagingJson> => {
  if (usesSharedMessagingCredentials(row) && row.id !== undefined) {
    return readMetaSenderCredentials(manager, encryption, {
      id: row.id,
      workspaceId: row.workspaceId,
    });
  }
  if (
    usesSharedMessagingCredentials(row) ||
    row.encryptedCredentials === null
  ) {
    throw new Error('Missing Messaging provider credentials');
  }
  const value: unknown = JSON.parse(
    encryption.decryptVersionedOrThrow(row.encryptedCredentials, {
      workspaceId: row.workspaceId,
    }),
  );
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid Messaging provider credentials');
  }

  return value as InconnectMessagingJson;
};

export const hasMessagingSenderCredentials = (
  encryption: SecretEncryptionService,
  row: SenderCredentialsRow,
): boolean => {
  if (usesSharedMessagingCredentials(row) || row.encryptedCredentials === null)
    return false;

  try {
    const credentials = credentialsSchema.safeParse(
      JSON.parse(
        encryption.decryptVersionedOrThrow(row.encryptedCredentials, {
          workspaceId: row.workspaceId,
        }),
      ),
    );

    return (
      credentials.success &&
      credentials.data.accountSid === row.externalAccountIdentifier
    );
  } catch {
    return false;
  }
};

export const hasConfiguredMessagingSender = async (
  manager: EntityManager,
  encryption: SecretEncryptionService,
  row: SenderCredentialsRow,
): Promise<boolean> => {
  if (!usesSharedMessagingCredentials(row))
    return hasMessagingSenderCredentials(encryption, row);
  try {
    await readMessagingSenderCredentials(manager, encryption, row);
    return true;
  } catch {
    return false;
  }
};
