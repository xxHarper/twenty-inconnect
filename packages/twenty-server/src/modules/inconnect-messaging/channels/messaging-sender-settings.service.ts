import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type CommunicationChannelAuth } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';
import { type EncryptedString } from 'src/engine/core-modules/secret-encryption/branded-strings/encrypted-string.type';
import { type PlaintextString } from 'src/engine/core-modules/secret-encryption/branded-strings/plaintext-string.type';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import {
  lockMessagingChannelSettings,
  lockMessagingSenderConfiguration,
  messagingChannelActivationTable,
  messagingChannelJoin,
  messagingChannelsActivated,
  messagingConnectionTable,
  messagingSenderReady,
} from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import {
  hasConfiguredMessagingSender,
  hasMessagingSenderCredentials,
  messagingTwilioAccountSid,
  messagingTwilioAuthToken,
} from 'src/modules/inconnect-messaging/channels/messaging-sender-credentials';

import {
  newMetaApplication,
  prepareMetaApplication,
  replaceMetaApplicationSecrets,
  rotateMetaApplication,
} from 'src/modules/inconnect-messaging/channels/messaging-meta-application-settings';
import {
  metaApplicationTable,
  type MetaApplicationRow,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-configuration';
import { metaId } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

const settings = z.object({
  name: z.string().trim().min(1).max(100),
  isActive: z.boolean(),
  inbound: z.boolean(),
  outbound: z.boolean(),
  verified: z.boolean(),
});

export const newMessagingSender = z.discriminatedUnion('kind', [
  settings
    .extend({
      kind: z.literal('meta'),
      number: z.string().trim().max(25),
      wabaId: metaId,
      phoneNumberId: metaId,
      application: newMetaApplication,
    })
    .strict(),
  settings
    .extend({
      kind: z.literal('new'),
      number: z.string().trim().max(25),
      accountSid: messagingTwilioAccountSid,
      authToken: messagingTwilioAuthToken.optional(),
    })
    .strict(),
  settings
    .extend({
      kind: z.literal('existing'),
      connectionId: z.uuid(),
    })
    .strict(),
]);

export const updateMessagingSender = settings
  .extend({
    revision: z.string().regex(/^[1-9][0-9]{0,18}$/),
    authToken: messagingTwilioAuthToken.optional(),
    metaApplication: rotateMetaApplication.optional(),
  })
  .strict();

type SenderSettings = z.infer<typeof settings>;

type SenderRow = {
  id: string;
  workspaceId: string;
  communicationChannelId: string | null;
  provider: string;
  metaAppId: string | null;
  providerSenderOrServiceIdentifier: string | null;
  displayName: string;
  normalizedSenderAddress: string;
  externalAccountIdentifier: string | null;
  inboundRoutingKey: string;
  encryptedCredentials: EncryptedString | null;
  channelActive: boolean;
  channelInbound: boolean;
  channelOutbound: boolean;
  channelVerified: boolean;
  channelRevision: string;
  lifecycleStatus: string;
};

@Injectable()
export class MessagingSenderSettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly channelSettings: CommunicationChannelSettingsService,
    private readonly channelAuthorization: CommunicationChannelAuthorizationService,
    private readonly encryption: SecretEncryptionService,
  ) {}

  async list(auth: CommunicationChannelAuth, channelId: string) {
    const actor = await this.channelSettings.requireAdministrator(auth);

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await this.channelAuthorization.assertCurrentActor(manager, actor);
      const channel = await this.getChannel(
        manager,
        actor.workspaceId,
        channelId,
      );
      const [mode] = await manager.query<{ activated: boolean }[]>(
        `SELECT ${messagingChannelsActivated('$1::uuid')} AS activated`,
        [actor.workspaceId],
      );
      const rows = await manager.query<SenderRow[]>(
        `SELECT * FROM ${messagingConnectionTable}
         WHERE "workspaceId" = $1 AND provider IN ('TWILIO', 'META') AND channel = 'WHATSAPP'
           AND ("communicationChannelId" = $2 OR "communicationChannelId" IS NULL)
         ORDER BY "displayName", id`,
        [actor.workspaceId, channelId],
      );

      const metaApplications = await manager.query<
        Pick<
          MetaApplicationRow,
          'appId' | 'revision' | 'routingKey' | 'graphVersion'
        >[]
      >(
        `SELECT "appId", revision, "routingKey", "graphVersion"
           FROM ${metaApplicationTable} WHERE "workspaceId" = $1 ORDER BY "appId"`,
        [actor.workspaceId],
      );
      const senders = await Promise.all(
        rows
          .filter((row) => row.communicationChannelId !== null)
          .map(async (row) => {
            const ready =
              channel.isActive &&
              row.channelActive &&
              row.channelVerified &&
              row.lifecycleStatus === 'ENABLED' &&
              (await hasConfiguredMessagingSender(
                manager,
                this.encryption,
                row,
              ));
            const metaApplication = metaApplications.find(
              (app) => app.appId === row.metaAppId,
            );

            return {
              provider: row.provider,
              ...(metaApplication === undefined
                ? {}
                : {
                    metaAppId: metaApplication.appId,
                    wabaId: row.externalAccountIdentifier,
                    phoneNumberId: row.providerSenderOrServiceIdentifier,
                  }),
              id: row.id,
              name: row.displayName,
              number: row.normalizedSenderAddress,
              isActive: row.channelActive,
              inbound: row.channelInbound,
              outbound: row.channelOutbound,
              verified: row.channelVerified,
              revision: row.channelRevision,
              readiness: {
                inbound: ready && row.channelInbound,
                outbound: ready && row.channelOutbound,
              },
              routingKey: metaApplication?.routingKey ?? row.inboundRoutingKey,
            };
          }),
      );

      return {
        activated: mode.activated,
        metaApplications,
        senders,
        connections: rows.flatMap((row) =>
          row.communicationChannelId === null
            ? [
                {
                  id: row.id,
                  name: row.displayName,
                  number: row.normalizedSenderAddress,
                },
              ]
            : [],
        ),
      };
    });
  }

  async create(
    auth: CommunicationChannelAuth,
    channelId: string,
    input: z.infer<typeof newMessagingSender>,
  ) {
    const actor = await this.channelSettings.requireAdministrator(auth);
    const { workspaceId } = actor;

    return this.dataSource.transaction(async (manager) => {
      await this.channelAuthorization.assertCurrentActor(manager, actor);
      await this.lockSettings(manager, workspaceId);
      await this.getChannel(manager, workspaceId, channelId);

      if (input.kind === 'existing') {
        const row = await this.lockSender(
          manager,
          workspaceId,
          input.connectionId,
        );

        if (row.communicationChannelId !== null || row.provider === 'META')
          throw new ConflictException();
        const accountSid = this.requireSenderAccount(
          row.externalAccountIdentifier,
          row.normalizedSenderAddress,
        );
        await this.assertUniqueSender(
          manager,
          accountSid,
          row.normalizedSenderAddress,
          row.id,
        );
        this.assertVerified(input, row);

        await manager.query(
          `UPDATE ${messagingConnectionTable}
           SET "communicationChannelId" = $3, "channelLegacyEligible" = true,
               "displayName" = $4, "channelActive" = $5, "channelInbound" = $6,
               "channelOutbound" = $7, "channelVerified" = $8, "updatedAt" = now()
           WHERE "workspaceId" = $1 AND id = $2 AND "communicationChannelId" IS NULL`,
          [
            workspaceId,
            row.id,
            channelId,
            input.name,
            input.isActive,
            input.inbound,
            input.outbound,
            input.verified,
          ],
        );

        return { id: row.id };
      }

      const number = normalizePhoneIdentity(input.number);
      if (number === null)
        throw new UnprocessableEntityException('Invalid WhatsApp number');

      if (input.kind === 'meta')
        return this.createMetaSender(
          manager,
          workspaceId,
          channelId,
          number,
          input,
        );

      const id = randomUUID();
      const encryptedCredentials =
        input.authToken === undefined
          ? null
          : this.encrypt(workspaceId, input.accountSid, input.authToken);

      this.assertVerified(input, {
        workspaceId,
        externalAccountIdentifier: input.accountSid,
        encryptedCredentials,
      });
      await this.assertUniqueSender(manager, input.accountSid, number, id);
      await manager.query(
        `INSERT INTO ${messagingConnectionTable} (
           id, "workspaceId", provider, channel, "displayName", "externalAccountIdentifier",
           "normalizedSenderAddress", "inboundRoutingKey", "encryptedCredentials", "credentialsVersion",
           "communicationChannelId", "channelActive", "channelInbound", "channelOutbound", "channelVerified"
         ) VALUES ($1, $2, 'TWILIO', 'WHATSAPP', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          id,
          workspaceId,
          input.name,
          input.accountSid,
          number,
          randomUUID(),
          encryptedCredentials,
          encryptedCredentials === null ? null : 1,
          channelId,
          input.isActive,
          input.inbound,
          input.outbound,
          input.verified,
        ],
      );

      return { id };
    });
  }

  async update(
    auth: CommunicationChannelAuth,
    channelId: string,
    id: string,
    input: z.infer<typeof updateMessagingSender>,
  ) {
    const actor = await this.channelSettings.requireAdministrator(auth);
    const { workspaceId } = actor;

    return this.dataSource.transaction(async (manager) => {
      await this.channelAuthorization.assertCurrentActor(manager, actor);
      await this.lockSettings(manager, workspaceId);
      const row = await this.lockSender(manager, workspaceId, id);

      if (row.communicationChannelId !== channelId)
        throw new NotFoundException();
      if (row.channelRevision !== input.revision)
        throw new ConflictException('Sender configuration has changed');
      if (row.provider === 'META') {
        if (input.authToken !== undefined || row.metaAppId === null)
          throw new UnprocessableEntityException(
            'Invalid Meta sender configuration',
          );
        if (input.metaApplication !== undefined) {
          await replaceMetaApplicationSecrets(
            manager,
            this.encryption,
            workspaceId,
            row.metaAppId,
            input.metaApplication,
          );
        }
        if (
          input.verified &&
          !(await hasConfiguredMessagingSender(manager, this.encryption, row))
        ) {
          throw new UnprocessableEntityException(
            'Valid credentials are required before verifying the sender',
          );
        }
      } else if (input.metaApplication !== undefined) {
        throw new UnprocessableEntityException(
          'Invalid Twilio sender configuration',
        );
      }
      const credentials =
        input.authToken === undefined
          ? null
          : this.encrypt(
              workspaceId,
              this.requireSenderAccount(
                row.externalAccountIdentifier,
                row.normalizedSenderAddress,
              ),
              input.authToken,
            );

      if (row.provider !== 'META') {
        this.requireSenderAccount(
          row.externalAccountIdentifier,
          row.normalizedSenderAddress,
        );
        this.assertVerified(input, {
          ...row,
          encryptedCredentials: credentials ?? row.encryptedCredentials,
        });
      }
      await manager.query(
        `UPDATE ${messagingConnectionTable}
         SET "displayName" = $4, "channelActive" = $5, "channelInbound" = $6, "channelOutbound" = $7,
             "channelVerified" = $8, "encryptedCredentials" = COALESCE($9, "encryptedCredentials"),
             "credentialsVersion" = CASE WHEN $9::text IS NULL THEN "credentialsVersion"
               ELSE COALESCE("credentialsVersion", 0) + 1 END,
             "channelRevision" = "channelRevision" + 1, "updatedAt" = now()
         WHERE "workspaceId" = $1 AND id = $2 AND "communicationChannelId" = $3 AND "channelRevision" = $10`,
        [
          workspaceId,
          id,
          channelId,
          input.name,
          input.isActive,
          input.inbound,
          input.outbound,
          input.verified,
          credentials,
          input.revision,
        ],
      );

      return { id };
    });
  }

  async activate(auth: CommunicationChannelAuth) {
    const actor = await this.channelSettings.requireAdministrator(auth);
    const { workspaceId } = actor;

    return this.dataSource.transaction(async (manager) => {
      await this.channelAuthorization.assertCurrentActor(manager, actor);
      await this.lockSettings(manager, workspaceId);
      const [state] = await manager.query<
        { activated: boolean; unmapped: boolean }[]
      >(
        `SELECT ${messagingChannelsActivated('$1::uuid')} AS activated,
           EXISTS (
             SELECT 1 FROM ${messagingConnectionTable} sender WHERE sender."workspaceId" = $1
               AND sender."communicationChannelId" IS NULL
               AND (sender."lifecycleStatus" = 'ENABLED' OR EXISTS (
                 SELECT 1 FROM core."inconnectMessagingConversation" conversation
                 WHERE conversation."workspaceId" = $1 AND conversation."providerConnectionId" = sender.id
               ))
           ) AS unmapped`,
        [workspaceId],
      );

      if (state.activated) return { activated: true };
      if (state.unmapped)
        throw new ConflictException(
          'Associate existing Messaging connections before activation',
        );

      const candidates = await manager.query<SenderRow[]>(
        `SELECT sender.* FROM ${messagingConnectionTable} sender JOIN ${messagingChannelJoin}
         WHERE sender."workspaceId" = $1 AND channel."isActive"
           AND ((${messagingSenderReady('inbound')}) OR (${messagingSenderReady('outbound')}))`,
        [workspaceId],
      );
      const configured = await Promise.all(
        candidates.map((candidate) =>
          hasConfiguredMessagingSender(manager, this.encryption, candidate),
        ),
      );
      if (!configured.some(Boolean)) {
        throw new ConflictException(
          'Configure an active and verified WhatsApp sender before activation',
        );
      }
      await manager.query(
        `INSERT INTO ${messagingChannelActivationTable} ("workspaceId", "activatedByWorkspaceMemberId") VALUES ($1, $2)`,
        [workspaceId, actor.workspaceMemberId],
      );

      return { activated: true };
    });
  }

  private async createMetaSender(
    manager: EntityManager,
    workspaceId: string,
    channelId: string,
    number: string,
    input: Extract<z.infer<typeof newMessagingSender>, { kind: 'meta' }>,
  ) {
    const appId = await prepareMetaApplication(
      manager,
      this.encryption,
      workspaceId,
      input.application,
    );
    const id = randomUUID();
    const inserted = await manager.query<{ id: string }[]>(
      `INSERT INTO ${messagingConnectionTable} (
        id, "workspaceId", provider, channel, "displayName", "normalizedSenderAddress",
        "externalAccountIdentifier", "providerSenderOrServiceIdentifier", "inboundRoutingKey",
        "metaAppId", "communicationChannelId", "channelActive", "channelInbound", "channelOutbound", "channelVerified"
      ) VALUES ($1, $2, 'META', 'WHATSAPP', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      ON CONFLICT DO NOTHING RETURNING id`,
      [
        id,
        workspaceId,
        input.name,
        number,
        input.wabaId,
        input.phoneNumberId,
        randomUUID(),
        appId,
        channelId,
        input.isActive,
        input.inbound,
        input.outbound,
        input.verified,
      ],
    );
    if (inserted.length !== 1)
      throw new ConflictException('Meta WhatsApp sender is unavailable');

    return { id };
  }

  private async lockSettings(manager: EntityManager, workspaceId: string) {
    await lockMessagingChannelSettings(manager, workspaceId, true);
    await lockMessagingSenderConfiguration(manager, workspaceId);
  }

  private async getChannel(
    manager: EntityManager,
    workspaceId: string,
    id: string,
  ) {
    const channel = await manager.findOneBy(CommunicationChannelEntity, {
      workspaceId,
      id,
    });
    if (channel === null) throw new NotFoundException();

    return channel;
  }

  private async lockSender(
    manager: EntityManager,
    workspaceId: string,
    id: string,
  ) {
    const [row] = await manager.query<SenderRow[]>(
      `SELECT * FROM ${messagingConnectionTable}
       WHERE "workspaceId" = $1 AND id = $2 AND provider IN ('TWILIO', 'META') AND channel = 'WHATSAPP'
       FOR UPDATE`,
      [workspaceId, id],
    );
    if (row === undefined) throw new NotFoundException();

    return row;
  }

  private requireSenderAccount(accountSid: string | null, number: string) {
    const account = messagingTwilioAccountSid.safeParse(accountSid);
    if (!account.success || normalizePhoneIdentity(number) !== number) {
      throw new UnprocessableEntityException(
        'Existing connection requires a canonical Twilio WhatsApp identity',
      );
    }

    return account.data;
  }

  private async assertUniqueSender(
    manager: EntityManager,
    accountSid: string | null,
    number: string,
    id: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [
        `inconnect-messaging-twilio-sender:${accountSid?.toLowerCase()}:${number}`,
      ],
    );
    const [row] = await manager.query<{ id: string }[]>(
      `SELECT id FROM ${messagingConnectionTable}
       WHERE provider = 'TWILIO' AND channel = 'WHATSAPP' AND lower("externalAccountIdentifier") = lower($1)
         AND "normalizedSenderAddress" = $2 AND id <> $3 LIMIT 1`,
      [accountSid, number, id],
    );
    if (row !== undefined)
      throw new ConflictException(
        'WhatsApp number is already configured for this account',
      );
  }

  private encrypt(workspaceId: string, accountSid: string, authToken: string) {
    return this.encryption.encryptVersioned(
      JSON.stringify({ accountSid, authToken }) as PlaintextString,
      { workspaceId },
    );
  }

  private assertVerified(
    input: SenderSettings,
    row: Parameters<typeof hasMessagingSenderCredentials>[1],
  ) {
    if (
      input.verified &&
      !hasMessagingSenderCredentials(this.encryption, row)
    ) {
      throw new UnprocessableEntityException(
        'Valid credentials are required before verifying the sender',
      );
    }
  }
}
