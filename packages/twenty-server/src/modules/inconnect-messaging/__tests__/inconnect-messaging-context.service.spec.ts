import { FieldMetadataType } from 'twenty-shared/types';

import { InconnectMessagingContextState } from 'src/modules/inconnect-messaging/dtos/inconnect-messaging-context.dto';
import { InconnectMessagingContextService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-context.service';

jest.mock(
  'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service',
  () => ({ InconnectMessagingAuthorizationService: class {} }),
);

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const OBJECT_ID = '22222222-2222-4222-8222-222222222222';
const RECORD_ID = '33333333-3333-4333-8333-333333333333';
const CONVERSATION_ID = '44444444-4444-4444-8444-444444444444';
const FIELD_A_ID = '55555555-5555-4555-8555-555555555555';
const FIELD_B_ID = '66666666-6666-4666-8666-666666666666';
const FIELD_C_ID = '77777777-7777-4777-8777-777777777777';
const authContext = {
  type: 'user',
  workspace: {
    id: WORKSPACE_ID,
    databaseSchema: 'workspace_test',
  },
} as never;
const linkedConversation = {
  id: CONVERSATION_ID,
  workspaceId: WORKSPACE_ID,
  linkedRecordObjectMetadataId: OBJECT_ID,
  linkedRecordId: RECORD_ID,
};
const objectMetadata = {
  id: OBJECT_ID,
  workspaceId: WORKSPACE_ID,
  labelSingular: 'Contact',
  labelIdentifierFieldMetadataId: FIELD_A_ID,
};
const fieldA = {
  id: FIELD_A_ID,
  workspaceId: WORKSPACE_ID,
  objectMetadataId: OBJECT_ID,
  type: FieldMetadataType.TEXT,
  name: 'internalName',
  label: 'Name',
  options: null,
  isActive: true,
};
const fieldB = {
  id: FIELD_B_ID,
  workspaceId: WORKSPACE_ID,
  objectMetadataId: OBJECT_ID,
  type: FieldMetadataType.TEXT,
  name: 'restrictedSecret',
  label: 'Restricted',
  options: null,
  isActive: true,
};
const fieldC = {
  id: FIELD_C_ID,
  workspaceId: WORKSPACE_ID,
  objectMetadataId: OBJECT_ID,
  type: FieldMetadataType.SELECT,
  name: 'internalStage',
  label: 'Status',
  options: [{ label: 'Qualified', value: 'QUALIFIED', position: 0 }],
  isActive: true,
};

type BuildServiceOptions = {
  conversation?: {
    id: string;
    workspaceId: string;
    linkedRecordObjectMetadataId: string | null;
    linkedRecordId: string | null;
    externalAddressNormalized?: string;
  } | null;
  readableFieldIds?: Set<string> | null;
  rawRecord?: Record<string, unknown> | null;
  recordAccessKind?: string;
  intakeInstalled?: boolean;
  phoneField?: boolean;
};

const buildService = ({
  conversation = linkedConversation,
  readableFieldIds = new Set([FIELD_A_ID, FIELD_C_ID]),
  rawRecord = {
    recordId: RECORD_ID,
    contextField0Value0: 'Ada Lovelace',
    contextField1Value0: 'QUALIFIED',
  } as Record<string, unknown> | undefined,
  recordAccessKind = 'owner-scoped',
  intakeInstalled = false,
  phoneField = false,
}: BuildServiceOptions = {}) => {
  const repositories = {
    InconnectMessagingConfigurationEntity: {
      findOne: jest.fn().mockResolvedValue({
        workspaceId: WORKSPACE_ID,
        anchorObjectMetadataId: OBJECT_ID,
      }),
    },
    ObjectMetadataEntity: {
      findOne: jest.fn().mockResolvedValue(objectMetadata),
    },
    InconnectMessagingContextFieldEntity: {
      find: jest.fn().mockResolvedValue([
        { fieldMetadataId: FIELD_A_ID, ordinal: 0 },
        { fieldMetadataId: FIELD_B_ID, ordinal: 1 },
        { fieldMetadataId: FIELD_C_ID, ordinal: 2 },
      ]),
    },
    FieldMetadataEntity: {
      find: jest.fn().mockResolvedValue([
        fieldA,
        fieldB,
        phoneField
          ? {
              ...fieldC,
              type: FieldMetadataType.PHONES,
              name: 'phone',
              options: null,
            }
          : fieldC,
      ]),
      findOne: jest.fn().mockResolvedValue(fieldA),
    },
  };
  const queryBuilder = {
    select: jest.fn(),
    from: jest.fn(),
    innerJoin: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    addSelect: jest.fn(),
    setParameters: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    limit: jest.fn(),
    getRawOne: jest.fn().mockResolvedValue(rawRecord),
    getRawMany: jest.fn().mockResolvedValue([]),
  };

  for (const method of [
    'select',
    'from',
    'innerJoin',
    'where',
    'andWhere',
    'addSelect',
    'setParameters',
    'orderBy',
    'addOrderBy',
    'limit',
  ] as const) {
    queryBuilder[method].mockReturnValue(queryBuilder);
  }

  const dataSource = {
    manager: {
      query: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('to_regclass'))
          return [{ installed: intakeInstalled }];
        if (sql.includes('inconnectLeadIdentityConfiguration'))
          return [
            {
              workspaceId: WORKSPACE_ID,
              objectMetadataId: OBJECT_ID,
              phoneFieldId: FIELD_C_ID,
              phoneName: 'phone',
            },
          ];
        if (sql.includes('inconnectLeadIdentityMatchOnly')) return [];
        throw new Error('Unexpected SQL');
      }),
      getRepository: jest.fn(
        (entity) =>
          repositories[entity.name as keyof typeof repositories] ??
          (() => {
            throw new Error(`Unexpected repository ${entity.name}`);
          })(),
      ),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    },
    createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
  };
  const authorizationService = {
    findAuthorizedConversation: jest.fn().mockResolvedValue(conversation),
    applyConversationReadScope: jest.fn().mockResolvedValue(undefined),
    applyLeadIntakeReviewReadScope: jest.fn().mockResolvedValue(undefined),
    filterReadableFieldMetadataIds: jest
      .fn()
      .mockResolvedValue(readableFieldIds),
  };
  const recordAccessAuthorizationService = {
    applyReadScopeToQueryBuilder: jest
      .fn()
      .mockResolvedValue({ kind: recordAccessKind }),
  };
  const workspaceCacheService = {
    getOrRecompute: jest.fn().mockResolvedValue({
      flatObjectMetadataMaps: {
        universalIdentifierById: { [OBJECT_ID]: 'object-universal-id' },
        byUniversalIdentifier: {
          'object-universal-id': {
            id: OBJECT_ID,
            workspaceId: WORKSPACE_ID,
            nameSingular: 'contact',
            applicationUniversalIdentifier:
              '20202020-2020-4020-8020-202020202020',
          },
        },
      },
    }),
  };

  return {
    service: new InconnectMessagingContextService(
      dataSource as never,
      authorizationService as never,
      recordAccessAuthorizationService as never,
      workspaceCacheService as never,
    ),
    dataSource,
    queryBuilder,
    authorizationService,
    recordAccessAuthorizationService,
    workspaceCacheService,
    repositories,
  };
};

describe('InconnectMessagingContextService', () => {
  it('displays a historical phone notice solely through an authorized CRM row and phone field', async () => {
    const conversation = {
      ...linkedConversation,
      externalAddressNormalized: '+525511111111',
    };
    const rawRecord = {
      recordId: RECORD_ID,
      contextField0Value0: 'Ada',
      contextField1Value0: '+52',
      contextField1Value1: '5522222222',
      phoneIdentityHistory: {
        changedAt: '2026-12-22T12:00:00.123456Z',
        source: 'LEAD_CAPTURE',
      },
    };
    const { service, queryBuilder, recordAccessAuthorizationService } =
      buildService({
        conversation,
        rawRecord,
        phoneField: true,
        intakeInstalled: true,
      });
    await expect(
      service.getConversationContext({
        authContext,
        conversationId: CONVERSATION_ID,
      }),
    ).resolves.toMatchObject({
      phoneIdentityNotice: {
        previousPhone: '+525511111111',
        currentPhone: '+525522222222',
        changedAt: rawRecord.phoneIdentityHistory.changedAt,
        source: 'LEAD_CAPTURE',
      },
    });
    expect(
      recordAccessAuthorizationService.applyReadScopeToQueryBuilder,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        queryBuilder,
        workspaceId: WORKSPACE_ID,
        objectMetadataId: OBJECT_ID,
      }),
    );
    const restricted = buildService({
      conversation,
      rawRecord,
      phoneField: true,
      intakeInstalled: true,
      readableFieldIds: new Set([FIELD_A_ID]),
    });
    expect(
      await restricted.service.getConversationContext({
        authContext,
        conversationId: CONVERSATION_ID,
      }),
    ).not.toHaveProperty('phoneIdentityNotice');
    expect(restricted.queryBuilder.addSelect).not.toHaveBeenCalledWith(
      expect.stringContaining('inconnectLeadIdentity'),
      'phoneIdentityHistory',
    );
  });

  it('applies the shared triage scope and cursor before limiting pending review results', async () => {
    const { service, queryBuilder, authorizationService } = buildService({
      intakeInstalled: true,
    });
    const beforeReceivedAt = '2026-12-22T12:00:00.123456Z';
    const beforeEventId = RECORD_ID;
    await service.getLeadIntakeReviews({
      authContext,
      beforeReceivedAt,
      beforeEventId,
    });
    expect(
      authorizationService.applyLeadIntakeReviewReadScope,
    ).toHaveBeenCalledWith({
      authContext,
      queryBuilder,
      conversationAlias: 'conversation',
    });
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('CAST(:reviewBeforeAt AS timestamptz)'),
      { reviewBeforeAt: beforeReceivedAt, reviewBeforeId: beforeEventId },
    );
    expect(queryBuilder.limit).toHaveBeenCalledWith(100);
    expect(
      authorizationService.applyLeadIntakeReviewReadScope.mock
        .invocationCallOrder[0],
    ).toBeLessThan(queryBuilder.limit.mock.invocationCallOrder[0]);
  });
  it('returns non-disclosing null for an unauthorized or cross-workspace Conversation UUID', async () => {
    const { service, dataSource } = buildService({ conversation: null });

    await expect(
      service.getConversationContext({ authContext, conversationId: 'known' }),
    ).resolves.toBeNull();
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('returns UNASSIGNED without CRM lookup for a TRIAGE-authorized Conversation', async () => {
    const { service, dataSource } = buildService({
      conversation: {
        ...linkedConversation,
        linkedRecordObjectMetadataId: null,
        linkedRecordId: null,
      },
    });

    await expect(
      service.getConversationContext({ authContext, conversationId: 'known' }),
    ).resolves.toEqual({
      state: InconnectMessagingContextState.UNASSIGNED,
      object: null,
      record: null,
      fields: [],
    });
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('returns one scoped record query with only readable configured fields', async () => {
    const {
      service,
      dataSource,
      queryBuilder,
      authorizationService,
      recordAccessAuthorizationService,
    } = buildService();

    const result = await service.getConversationContext({
      authContext,
      conversationId: CONVERSATION_ID,
    });

    expect(result).toEqual({
      state: InconnectMessagingContextState.LINKED,
      object: { objectMetadataId: OBJECT_ID, label: 'Contact' },
      record: { recordId: RECORD_ID, recordLabel: 'Ada Lovelace' },
      fields: [
        {
          fieldMetadataId: FIELD_A_ID,
          label: 'Name',
          valueKind: 'TEXT',
          displayValue: 'Ada Lovelace',
          ordinal: 0,
        },
        {
          fieldMetadataId: FIELD_C_ID,
          label: 'Status',
          valueKind: 'SELECT',
          displayValue: 'Qualified',
          ordinal: 2,
        },
      ],
    });
    expect(
      authorizationService.filterReadableFieldMetadataIds,
    ).toHaveBeenCalled();
    expect(
      recordAccessAuthorizationService.applyReadScopeToQueryBuilder,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WORKSPACE_ID,
        objectMetadataId: OBJECT_ID,
        queryBuilder,
      }),
    );
    expect(queryBuilder.getRawOne).toHaveBeenCalledTimes(1);
    expect(queryBuilder.from).toHaveBeenCalledWith(
      'workspace_test._contact',
      'inconnect_messaging_context_record',
    );
    expect(dataSource.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(queryBuilder.addSelect).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain('restrictedSecret');
    expect(JSON.stringify(result)).not.toContain('internalStage');
    expect(JSON.stringify(result)).not.toContain('workspaceId');
    expect(JSON.stringify(result)).not.toContain('provider');
  });

  it('does not fall back to another field when the canonical label is unreadable', async () => {
    const { service } = buildService({
      readableFieldIds: new Set([FIELD_C_ID]),
      rawRecord: {
        recordId: RECORD_ID,
        contextField0Value0: 'QUALIFIED',
      },
    });

    const result = await service.getConversationContext({
      authContext,
      conversationId: CONVERSATION_ID,
    });

    expect(result?.record?.recordLabel).toBeNull();
    expect(result?.fields.map((field) => field.fieldMetadataId)).toEqual([
      FIELD_C_ID,
    ]);
  });

  it.each([
    ['standard object permission is revoked', null, 'owner-scoped'],
    ['Record Access denies', new Set([FIELD_A_ID]), 'denied'],
  ])('returns null when %s', async (_, readableFieldIds, recordAccessKind) => {
    const { service } = buildService({
      readableFieldIds: readableFieldIds as Set<string> | null,
      recordAccessKind,
    });

    await expect(
      service.getConversationContext({
        authContext,
        conversationId: CONVERSATION_ID,
      }),
    ).resolves.toBeNull();
  });

  it('returns null if the record disappears or access is revoked before the final scoped read', async () => {
    const { service } = buildService({ rawRecord: null });

    await expect(
      service.getConversationContext({
        authContext,
        conversationId: CONVERSATION_ID,
      }),
    ).resolves.toBeNull();
  });

  it('reads a full batch once and only returns labels from the final scoped rows', async () => {
    const {
      service,
      dataSource,
      queryBuilder,
      authorizationService,
      recordAccessAuthorizationService,
      repositories,
    } = buildService();
    const conversationIds = Array.from(
      { length: 30 },
      (_, index) =>
        `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
    );
    repositories.FieldMetadataEntity.findOne.mockResolvedValueOnce({
      ...fieldA,
      type: FieldMetadataType.FULL_NAME,
    });
    queryBuilder.getRawMany.mockResolvedValueOnce([
      {
        conversationId: conversationIds[0],
        labelValue0: 'Ada',
        labelValue1: 'Lovelace',
      },
      { conversationId: conversationIds[1], labelValue0: null },
    ]);

    await expect(
      service.getConversationRecordLabels({
        authContext,
        conversationIds: [...conversationIds, conversationIds[0]],
      }),
    ).resolves.toEqual([
      { conversationId: conversationIds[0], recordLabel: 'Ada Lovelace' },
    ]);
    expect(dataSource.manager.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(dataSource.manager.getRepository).toHaveBeenCalledTimes(3);
    expect(queryBuilder.getRawMany).toHaveBeenCalledTimes(1);
    expect(queryBuilder.where).toHaveBeenCalledWith(
      expect.stringContaining('workspaceId'),
      {
        labelWorkspaceId: WORKSPACE_ID,
      },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('IN'),
      {
        labelConversationIds: conversationIds,
      },
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'inconnect_messaging_label_record',
      expect.stringMatching(/linkedRecordId.*deletedAt/),
    );
    const labelSource = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
    };
    const [buildLabelSource] = queryBuilder.innerJoin.mock.calls[0];

    expect(buildLabelSource(labelSource)).toBe(labelSource);
    expect(labelSource.select).toHaveBeenCalledWith('inconnect_label_source.*');
    expect(labelSource.from).toHaveBeenCalledWith(
      'workspace_test._contact',
      'inconnect_label_source',
    );
    expect(queryBuilder.addSelect).toHaveBeenCalledTimes(2);
    expect(queryBuilder.addSelect).toHaveBeenCalledWith(
      expect.stringContaining('"internalNameFirstName"'),
      'labelValue0',
    );
    expect(queryBuilder.addSelect).toHaveBeenCalledWith(
      expect.stringContaining('"internalNameLastName"'),
      'labelValue1',
    );
    expect(
      authorizationService.applyConversationReadScope,
    ).toHaveBeenCalledWith({
      authContext,
      queryBuilder,
      conversationAlias: 'conversation',
    });
    expect(
      recordAccessAuthorizationService.applyReadScopeToQueryBuilder,
    ).toHaveBeenCalledWith({
      authContext,
      queryBuilder,
      workspaceId: WORKSPACE_ID,
      objectMetadataId: OBJECT_ID,
      tableAlias: 'inconnect_messaging_label_record',
    });
  });

  it('omits labels when object, field or owner scope is revoked after a previous read', async () => {
    const {
      service,
      queryBuilder,
      authorizationService,
      recordAccessAuthorizationService,
    } = buildService();
    const request = { authContext, conversationIds: [CONVERSATION_ID] };
    queryBuilder.getRawMany.mockResolvedValueOnce([
      { conversationId: CONVERSATION_ID, labelValue0: 'Previously visible' },
    ]);
    await expect(
      service.getConversationRecordLabels(request),
    ).resolves.toHaveLength(1);

    authorizationService.filterReadableFieldMetadataIds.mockResolvedValueOnce(
      null,
    );
    await expect(service.getConversationRecordLabels(request)).resolves.toEqual(
      [],
    );
    authorizationService.filterReadableFieldMetadataIds.mockResolvedValueOnce(
      new Set([FIELD_C_ID]),
    );
    await expect(service.getConversationRecordLabels(request)).resolves.toEqual(
      [],
    );
    recordAccessAuthorizationService.applyReadScopeToQueryBuilder.mockResolvedValueOnce(
      { kind: 'denied' },
    );
    await expect(service.getConversationRecordLabels(request)).resolves.toEqual(
      [],
    );
    expect(queryBuilder.getRawMany).toHaveBeenCalledTimes(1);
  });

  it('rejects excessive input and never uses a workspace binding from foreign metadata', async () => {
    const { service, queryBuilder, workspaceCacheService } = buildService();
    await expect(
      service.getConversationRecordLabels({
        authContext,
        conversationIds: Array(101).fill(CONVERSATION_ID),
      }),
    ).rejects.toThrow('Select up to 100 conversations');

    workspaceCacheService.getOrRecompute.mockResolvedValueOnce({
      flatObjectMetadataMaps: {
        universalIdentifierById: { [OBJECT_ID]: 'object-universal-id' },
        byUniversalIdentifier: {
          'object-universal-id': { id: OBJECT_ID, workspaceId: 'foreign' },
        },
      },
    });
    await expect(
      service.getConversationRecordLabels({
        authContext,
        conversationIds: [CONVERSATION_ID],
      }),
    ).resolves.toEqual([]);
    expect(queryBuilder.getRawMany).not.toHaveBeenCalled();
  });
});
