import { type EntityManager, type QueryRunner } from 'typeorm';

import { AddInconnectMessagingMetaFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797274800000-add-inconnect-messaging-meta';
import { AddInconnectMessagingChannelsFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796842800000-add-inconnect-messaging-channels';
import { messagingChannelScope } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { MessagingSenderDirectoryService } from 'src/modules/inconnect-messaging/channels/messaging-sender-directory.service';
import {
  MessagingSenderSettingsService,
  updateMessagingSender,
} from 'src/modules/inconnect-messaging/channels/messaging-sender-settings.service';
import { FakeInconnectMessagingProvider } from 'src/modules/inconnect-messaging/providers/testing/fake-messaging-provider';
import { InconnectMessagingTemplateCatalogService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-template-catalog.service';
import { isInconnectMessagingFreeformWindowOpen } from 'src/modules/inconnect-messaging/services/inconnect-messaging-session-window.policy';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const channelId = '22222222-2222-4222-8222-222222222222';
const firstSender = '33333333-3333-4333-8333-333333333333';
const secondSender = '44444444-4444-4444-8444-444444444444';
const memberId = '55555555-5555-4555-8555-555555555555';
const account = `AC${'a'.repeat(32)}`;
const anotherAccount = `AC${'b'.repeat(32)}`;
const token = '1'.repeat(32);
const authContext = {
  type: 'user',
  workspace: { id: workspaceId },
  workspaceMemberId: memberId,
};

describe('CC-03 sender boundaries', () => {
  it('composes eligibility before counting while preserving paused sender history', () => {
    const read = messagingChannelScope({
      workspace: 'conversation."workspaceId"',
      connection: 'conversation."providerConnectionId"',
      member: ':memberId',
      operation: 'read',
    });
    const send = messagingChannelScope({
      workspace: 'conversation."workspaceId"',
      connection: 'conversation."providerConnectionId"',
      member: ':memberId',
      operation: 'outbound',
    });

    expect(read).toContain('sender.id = conversation."providerConnectionId"');
    expect(read).toContain('sender."workspaceId" = conversation."workspaceId"');
    expect(read).toContain('channel."isActive"');
    expect(read).toContain('inconnectCommunicationChannelMember');
    expect(read).toContain('inconnectCommercialTeamMembership');
    expect(read).toContain('membership."deletedAt" IS NULL');
    expect(read).not.toContain('sender."channelActive"');
    expect(send).toContain(
      'sender."channelActive" AND sender."channelVerified"',
    );
    expect(send).toContain('sender."channelOutbound"');
    expect(send).toContain('sender."channelLegacyEligible"');
  });

  it('keeps two accounts inside one channel and returns safe options under the exact member predicate', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ activated: true }])
      .mockResolvedValueOnce([
        {
          id: firstSender,
          workspaceId,
          channelId,
          channelName: 'Digital',
          name: 'First',
          number: '+12025550101',
          outboundReady: true,
          inboundReady: false,
          externalAccountIdentifier: account,
          encryptedCredentials: 'first-ciphertext',
        },
        {
          id: secondSender,
          workspaceId,
          channelId,
          channelName: 'Digital',
          name: 'Second',
          number: '+12025550102',
          outboundReady: true,
          inboundReady: true,
          externalAccountIdentifier: anotherAccount,
          encryptedCredentials: 'second-ciphertext',
        },
      ]);
    const encryption = {
      decryptVersionedOrThrow: jest.fn((value: string) =>
        JSON.stringify({
          accountSid: value === 'first-ciphertext' ? account : anotherAccount,
          authToken: token,
        }),
      ),
    };
    const service = new MessagingSenderDirectoryService(
      { query, manager: { query } } as never,
      {
        canAccessMessaging: jest.fn().mockResolvedValue(true),
        canStageOutboundUpload: jest.fn().mockResolvedValue(false),
      } as never,
      encryption as never,
    );

    const directory = await service.list(authContext as never);
    expect(directory.senders).toEqual([
      expect.objectContaining({
        id: firstSender,
        channelId,
        outboundReady: true,
        canSend: false,
      }),
      expect.objectContaining({
        id: secondSender,
        channelId,
        outboundReady: true,
        canSend: false,
      }),
    ]);
    expect(JSON.stringify(directory)).not.toContain('ciphertext');
    expect(JSON.stringify(directory)).not.toContain(account);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('grant_row."channelId" = channel."id"'),
      [workspaceId, memberId, null],
    );
  });

  it('validates an exact sender without a row lock only for a read-only lookup', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        id: firstSender,
        workspaceId,
        outboundReady: true,
        externalAccountIdentifier: account,
        encryptedCredentials: 'ciphertext',
      },
    ]);
    const manager = { query } as never;
    const service = new MessagingSenderDirectoryService(
      { manager } as never,
      { canStageOutboundUpload: jest.fn().mockResolvedValue(true) } as never,
      {
        decryptVersionedOrThrow: () =>
          JSON.stringify({ accountSid: account, authToken: token }),
      } as never,
    );

    await expect(
      service.canSendFrom(authContext as never, firstSender, manager, {
        lockSender: false,
      }),
    ).resolves.toBe(true);
    await expect(
      service.canSendFrom(authContext as never, firstSender, manager),
    ).resolves.toBe(true);

    expect(query.mock.calls[0][0]).not.toContain('FOR SHARE');
    expect(query.mock.calls[1][0]).toContain('FOR SHARE OF sender');
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([
      [workspaceId, memberId, firstSender],
      [workspaceId, memberId, firstSender],
    ]);
  });

  it('keeps local template IDs and session windows independent for the same contact', async () => {
    const provider = new FakeInconnectMessagingProvider(
      { provider: 'FAKE', channel: 'WHATSAPP' },
      { kind: 'UNKNOWN' },
    );
    provider.setTemplates([
      {
        providerReference: 'shared-content-reference',
        displayName: 'Reminder',
        language: 'en',
        availability: 'AVAILABLE',
        content: { kind: 'TEXT', body: 'Reminder' },
        variables: [],
      },
    ]);
    const now = new Date('2026-12-09T15:00:00.000Z');
    const contact = '+12025550103';
    const conversations = [
      {
        id: 'first-conversation',
        providerConnectionId: firstSender,
        externalAddressNormalized: contact,
        lastInboundAt: new Date('2026-12-09T14:00:00.000Z'),
      },
      {
        id: 'second-conversation',
        providerConnectionId: secondSender,
        externalAddressNormalized: contact,
        lastInboundAt: null,
      },
    ];
    const service = new InconnectMessagingTemplateCatalogService({
      getAuthorizedContext: jest
        .fn()
        .mockResolvedValueOnce({
          conversation: conversations[0],
          provider,
          credentials: { accountSid: account },
        })
        .mockResolvedValueOnce({
          conversation: conversations[1],
          provider,
          credentials: { accountSid: anotherAccount },
        }),
    } as never);

    const [a, b] = await Promise.all(
      conversations.map(({ id }) =>
        service.getTemplates({
          authContext: authContext as never,
          conversationId: id,
        }),
      ),
    );
    expect(a?.[0]?.id).toBeDefined();
    expect(a?.[0]?.id).not.toBe(b?.[0]?.id);
    expect(
      provider.templateCatalogCalls.map(
        ({ credentials }) => credentials.accountSid,
      ),
    ).toEqual([account, anotherAccount]);
    expect(
      conversations.map(({ lastInboundAt }) =>
        isInconnectMessagingFreeformWindowOpen({ lastInboundAt, now }),
      ),
    ).toEqual([true, false]);
  });

  it('creates a separate local identity with encrypted credentials and rejects identity edits', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const manager = {
      query,
      findOneBy: jest.fn().mockResolvedValue({ isActive: true }),
    };
    const encryption = {
      encryptVersioned: jest.fn().mockReturnValue('enc:v2:synthetic'),
      decryptVersionedOrThrow: jest
        .fn()
        .mockReturnValue(
          JSON.stringify({ accountSid: account, authToken: token }),
        ),
    };
    const service = new MessagingSenderSettingsService(
      {
        transaction: async (run: (manager: EntityManager) => unknown) =>
          run(manager as never),
      } as never,
      {
        requireAdministrator: jest
          .fn()
          .mockResolvedValue({ workspaceId, workspaceMemberId: memberId }),
      } as never,
      { assertCurrentActor: jest.fn().mockResolvedValue(undefined) } as never,
      encryption as never,
    );
    const draft = {
      name: 'Work sender',
      isActive: true,
      inbound: true,
      outbound: true,
      verified: true,
    };
    const result = await service.create({} as never, channelId, {
      ...draft,
      kind: 'new',
      number: '+12025550101',
      accountSid: account,
      authToken: token,
    });

    expect(encryption.encryptVersioned).toHaveBeenCalledWith(
      expect.any(String),
      { workspaceId },
    );
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'INSERT INTO core."inconnectMessagingProviderConnection"',
      ),
      expect.arrayContaining([
        result.id,
        channelId,
        workspaceId,
        '+12025550101',
        'enc:v2:synthetic',
      ]),
    );
    expect(JSON.stringify(query.mock.calls)).not.toContain(token);
    expect(
      updateMessagingSender.safeParse({
        ...draft,
        revision: '2',
        accountSid: anotherAccount,
      }).success,
    ).toBe(false);
    expect(
      updateMessagingSender.safeParse({
        ...draft,
        revision: '2',
        number: '+12025550102',
      }).success,
    ).toBe(false);
  });

  it('shares encrypted application credentials across two Meta senders in the same workspace', async () => {
    const appId = '1001';
    const secrets = {
      appSecret: 'a'.repeat(32),
      verifyToken: 'synthetic-verify-token',
      accessToken: 'synthetic-test-token',
    };
    const query = jest.fn(async (sql: string, values: string[]) => {
      if (sql.includes('INSERT INTO core."inconnectMessagingMetaApplication"'))
        return [{ appId }];
      if (sql.includes('FROM core."inconnectMessagingMetaApplication"')) {
        return [
          {
            appId,
            workspaceId,
            graphVersion: 'v24.0',
            encryptedCredentials: 'enc:v2:synthetic',
          },
        ];
      }
      if (
        sql.includes('INSERT INTO core."inconnectMessagingProviderConnection"')
      )
        return [{ id: values[0] }];
      return [];
    });
    const manager = {
      query,
      findOneBy: jest.fn().mockResolvedValue({ isActive: true }),
    };
    const encryption = {
      encryptVersioned: jest.fn().mockReturnValue('enc:v2:synthetic'),
      decryptVersionedOrThrow: jest
        .fn()
        .mockReturnValue(JSON.stringify(secrets)),
    };
    const service = new MessagingSenderSettingsService(
      {
        transaction: async (run: (manager: EntityManager) => unknown) =>
          run(manager as never),
      } as never,
      {
        requireAdministrator: jest
          .fn()
          .mockResolvedValue({ workspaceId, workspaceMemberId: memberId }),
      } as never,
      { assertCurrentActor: jest.fn().mockResolvedValue(undefined) } as never,
      encryption as never,
    );
    const draft = {
      kind: 'meta' as const,
      number: '+12025550101',
      wabaId: '2001',
      name: 'Sender Cloud',
      isActive: true,
      inbound: true,
      outbound: true,
      verified: true,
    };
    const first = await service.create({} as never, channelId, {
      ...draft,
      phoneNumberId: '3001',
      application: { kind: 'new', appId, graphVersion: 'v24.0', secrets },
    });
    const second = await service.create({} as never, channelId, {
      ...draft,
      number: '+12025550102',
      phoneNumberId: '3002',
      application: { kind: 'existing', appId },
    });

    expect(first.id).not.toBe(second.id);
    expect(encryption.encryptVersioned).toHaveBeenCalledTimes(1);
    expect(encryption.encryptVersioned).toHaveBeenCalledWith(
      JSON.stringify(secrets),
      { workspaceId },
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('FROM core."inconnectMessagingMetaApplication"'),
      [appId, workspaceId],
    );
    expect(JSON.stringify(query.mock.calls)).not.toContain(secrets.accessToken);
  });

  it('keeps the Twilio identity check and prevents rollback of configured Meta senders', async () => {
    const query = jest.fn();
    const runner = { query } as unknown as QueryRunner;
    const command = new AddInconnectMessagingMetaFastInstanceCommand();
    await command.up(runner);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('FOREIGN KEY ("metaAppId", "workspaceId")'),
    );
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining("provider = 'TWILIO'"),
    );
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('CREATE UNIQUE INDEX "IDX_IM_META_PHONE"'),
    );
    await command.down(runner);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'Preserve configured Messaging Meta applications and senders',
      ),
    );
  });

  it('prepares additive DDL and disallows dropping durable attribution', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const fast = new AddInconnectMessagingChannelsFastInstanceCommand();
    await fast.up({ query } as unknown as QueryRunner);

    const statements = query.mock.calls.flat().join('\n');
    expect(statements).toContain(
      'REFERENCES core."inconnectCommunicationChannel"(id, "workspaceId")',
    );
    expect(statements).toContain(
      'CREATE UNIQUE INDEX "IDX_IM_CC_ACCOUNT_NUMBER"',
    );
    expect(statements).toContain('Messaging sender identity is immutable');
    expect(statements).not.toContain(
      'UPDATE core."inconnectMessagingConversation"',
    );

    await fast.down({ query } as unknown as QueryRunner);
    expect(String(query.mock.lastCall?.[0])).toContain(
      'Cannot revert populated CC-03 configuration or upload attribution',
    );
  });
});
