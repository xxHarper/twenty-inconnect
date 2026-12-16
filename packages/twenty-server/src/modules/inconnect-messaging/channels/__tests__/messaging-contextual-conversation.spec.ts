import { FieldMetadataType } from 'twenty-shared/types';
import { type EntityManager } from 'typeorm';

import { MessagingContextualConversationService } from 'src/modules/inconnect-messaging/channels/messaging-contextual-conversation.service';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const anchorId = '22222222-2222-4222-8222-222222222222';
const primaryFieldId = '33333333-3333-4333-8333-333333333333';
const recordId = '44444444-4444-4444-8444-444444444444';
const authContext = {
  type: 'user',
  workspace: { id: workspaceId, databaseSchema: 'workspace_synthetic' },
} as never;
const target = { objectMetadataId: anchorId, recordId };

const fixture = () => {
  const rows = new Map<string, InconnectMessagingConversationEntity>();
  const insert = {
    insert: jest.fn().mockReturnThis(),
    values: jest.fn(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue(undefined),
  };
  insert.values.mockImplementation(
    (row: InconnectMessagingConversationEntity) => {
      if (!rows.has(row.providerConnectionId))
        rows.set(
          row.providerConnectionId,
          Object.assign(new InconnectMessagingConversationEntity(), row, {
            linkedRecordObjectMetadataId: null,
            linkedRecordId: null,
            lastInboundAt: null,
            pendingAt: null,
          }),
        );

      return insert;
    },
  );
  const recordQuery = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getRawOne: jest
      .fn()
      .mockResolvedValue({ number: '2025550101', callingCode: '+1' }),
  };
  const outboxInsert = jest.fn().mockResolvedValue(undefined);
  const manager = {
    query: jest.fn(async (sql: string) =>
      sql.includes('AS linked') ? [{ linked: true }] : [],
    ),
    createQueryBuilder: jest.fn().mockReturnValue(recordQuery),
    findOne: jest.fn().mockResolvedValue({ anchorObjectMetadataId: anchorId }),
    findOneBy: jest.fn().mockResolvedValue({
      id: primaryFieldId,
      name: 'telephone',
      type: FieldMetadataType.PHONES,
    }),
    find: jest.fn().mockResolvedValue([
      {
        workspaceId,
        objectMetadataId: anchorId,
        fieldMetadataId: primaryFieldId,
        ordinal: 0,
        role: 'PRIMARY',
      },
    ]),
    getRepository: jest.fn((entity) =>
      entity === InconnectMessagingConversationEntity
        ? {
            createQueryBuilder: () => insert,
            findOne: async ({
              where,
            }: {
              where: { providerConnectionId: string };
            }) => rows.get(where.providerConnectionId) ?? null,
          }
        : { insert: outboxInsert },
    ),
  };
  const senders = { canSendFrom: jest.fn().mockResolvedValue(true) };
  const authorization = {
    canStageOutboundUpload: jest.fn().mockResolvedValue(true),
    canUseManualLinking: jest.fn().mockResolvedValue(true),
    filterReadableFieldMetadataIds: jest
      .fn()
      .mockResolvedValue(new Set([primaryFieldId])),
    buildAuthorizedConversationQuery: jest
      .fn()
      .mockResolvedValue({ getExists: jest.fn().mockResolvedValue(true) }),
    authorizedConversationSql: jest.fn().mockResolvedValue({
      sql: 'SELECT 1 FROM authorized_conversation',
      parameters: [],
    }),
  };
  const recordAccess = {
    applyReadScopeToQueryBuilder: jest
      .fn()
      .mockResolvedValue({ kind: 'owner-scoped' }),
  };
  const workspaceCache = {
    getOrRecompute: jest.fn().mockResolvedValue({
      flatObjectMetadataMaps: {
        universalIdentifierById: { [anchorId]: 'dynamic-anchor' },
        byUniversalIdentifier: {
          'dynamic-anchor': {
            id: anchorId,
            workspaceId,
            nameSingular: 'dynamicObject',
          },
        },
      },
    }),
  };
  const outbox = { requestPublication: jest.fn().mockResolvedValue(true) };
  const service = new MessagingContextualConversationService(
    {
      manager,
      transaction: async (run: (manager: EntityManager) => unknown) =>
        run(manager as never),
    } as never,
    senders as never,
    authorization as never,
    recordAccess as never,
    workspaceCache as never,
    outbox as never,
  );

  return {
    service,
    rows,
    senders,
    authorization,
    recordAccess,
    recordQuery,
    outboxInsert,
  };
};

describe('CC-03 contextual conversation', () => {
  it('reuses the exact conversation and starts another for a different sender under the same CRM record', async () => {
    const { service, rows, outboxInsert, recordQuery } = fixture();
    const first = await service.open(authContext, target, 'first-sender');
    await expect(
      service.open(authContext, target, 'first-sender'),
    ).resolves.toEqual(first);
    const second = await service.open(authContext, target, 'second-sender');

    expect(second.conversationId).not.toBe(first.conversationId);
    expect([...rows.values()]).toEqual([
      expect.objectContaining({
        providerConnectionId: 'first-sender',
        externalAddressNormalized: '+12025550101',
        linkedRecordId: recordId,
        lastInboundAt: null,
        pendingAt: null,
      }),
      expect.objectContaining({
        providerConnectionId: 'second-sender',
        externalAddressNormalized: '+12025550101',
        linkedRecordId: recordId,
        lastInboundAt: null,
        pendingAt: null,
      }),
    ]);
    expect(outboxInsert).toHaveBeenCalledTimes(2);
    expect(outboxInsert).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'CONVERSATION_LINKED' }),
    );
    expect(recordQuery.from).toHaveBeenCalledWith(
      'workspace_synthetic._dynamicObject',
      'messaging_context_record',
    );
  });

  it('asks for explicit confirmation before linking an existing unassigned conversation', async () => {
    const { service, rows, outboxInsert } = fixture();
    rows.set(
      'unassigned',
      Object.assign(new InconnectMessagingConversationEntity(), {
        id: 'existing-conversation',
        workspaceId,
        providerConnectionId: 'unassigned',
        linkedRecordObjectMetadataId: null,
        linkedRecordId: null,
      }),
    );

    await expect(
      service.open(authContext, target, 'unassigned'),
    ).resolves.toEqual({ requiresLinkConfirmation: true });
    expect(outboxInsert).not.toHaveBeenCalled();
    await expect(
      service.open(authContext, target, 'unassigned', true),
    ).resolves.toEqual({ conversationId: 'existing-conversation' });
    expect(rows.get('unassigned')?.linkedRecordId).toBe(recordId);
    expect(outboxInsert).toHaveBeenCalledTimes(1);
  });

  it('denies a revoked sender or record before creating a conversation', async () => {
    const { service, rows, senders, recordAccess } = fixture();
    senders.canSendFrom.mockResolvedValueOnce(false);
    await expect(
      service.open(authContext, target, 'revoked'),
    ).rejects.toThrow();

    recordAccess.applyReadScopeToQueryBuilder.mockResolvedValueOnce({
      kind: 'denied',
    });
    await expect(
      service.open(authContext, target, 'inaccessible'),
    ).rejects.toThrow();
    expect(rows.size).toBe(0);
  });

  it('preserves an existing link when a different authorized CRM record shares the primary phone', async () => {
    const { service, rows, outboxInsert } = fixture();
    await service.open(authContext, target, 'first-sender');

    await expect(
      service.open(
        authContext,
        { ...target, recordId: 'other-record' },
        'first-sender',
      ),
    ).rejects.toThrow('The existing conversation requires review in Messaging');
    expect(rows.get('first-sender')?.linkedRecordId).toBe(recordId);
    expect(outboxInsert).toHaveBeenCalledTimes(1);
  });
});
