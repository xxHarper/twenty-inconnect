import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { LeadIntakeReaderService } from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-reader.service';
import { DataSource } from 'typeorm';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const workspaceId = id(1);
const objectId = id(2);
const recordId = id(3);
const userWorkspaceId = id(4);
const roleId = id(5);
const idField = id(6);
const dateFieldId = id(7);
const typeFieldId = id(8);
const countFieldId = id(9);
const stageFieldId = id(10);
const restrictedFieldId = id(11);
const applicationRoleId = id(12);

const auth = {
  type: 'user',
  workspace: { id: workspaceId },
  userWorkspaceId,
} as UserWorkspaceAuthContext;

const setup = () => {
  const object = {
    id: objectId,
    nameSingular: 'lead',
    workspaceId,
    isActive: true,
  };
  const fields = [
    { id: idField, name: 'id' },
    { id: dateFieldId, name: 'intakeDate' },
    { id: typeFieldId, name: 'intakeType' },
    { id: countFieldId, name: 'reentries' },
    { id: stageFieldId, name: 'stage' },
    { id: restrictedFieldId, name: 'campaign' },
  ].map((field) => ({
    ...field,
    workspaceId,
    objectMetadataId: objectId,
    isActive: true,
  }));
  const permissions = {
    canReadObjectRecords: true,
    restrictedFields: {
      [restrictedFieldId]: { canRead: false },
      [stageFieldId]: { canRead: false },
    },
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    manager: {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ installed: true }])
        .mockResolvedValueOnce([
          {
            workspaceId,
            objectMetadataId: objectId,
            dateFieldId,
            typeFieldId,
            countFieldId,
          },
        ])
        .mockResolvedValueOnce([]),
    },
    query: jest.fn().mockResolvedValue([{ stageFieldId }]),
    createQueryBuilder: jest.fn().mockReturnValue(query),
  };
  const cache = {
    getOrRecompute: jest.fn().mockResolvedValue({
      flatObjectMetadataMaps: {
        universalIdentifierById: { [objectId]: objectId },
        byUniversalIdentifier: { [objectId]: object },
      },
      flatFieldMetadataMaps: {
        byUniversalIdentifier: Object.fromEntries(
          fields.map((field) => [field.id, field]),
        ),
      },
      userWorkspaceRoleMap: { [userWorkspaceId]: roleId },
      apiKeyRoleMap: {},
      rolesPermissions: {
        [roleId]: { [objectId]: permissions },
        [applicationRoleId]: {
          [objectId]: { ...permissions, canReadObjectRecords: false },
        },
      },
    }),
  };
  const scope = {
    scope: { kind: 'owner-scoped' },
    sql: 'EXISTS (SELECT 1 WHERE intake."recordId"=:scopedRecord)',
    parameters: { scopedRecord: recordId },
  };
  const recordAccess = {
    buildAuthorizedRecordExistsCondition: jest.fn().mockResolvedValue(scope),
  };
  const service = new LeadIntakeReaderService(
    dataSource as never,
    cache as never,
    recordAccess as never,
  );
  return { service, dataSource, query, recordAccess, scope };
};

describe('Lead intake history read authority', () => {
  it('renders the authorized raw ledger query with the real TypeORM builder', async () => {
    const { service, dataSource } = setup();
    // No connection or database initialization is needed to render SQL.
    const postgres = new DataSource({ type: 'postgres' });
    const builder = postgres.createQueryBuilder();
    dataSource.createQueryBuilder.mockReturnValue(builder);
    const fetch = jest
      .spyOn(builder, 'getRawMany')
      .mockImplementation(async () => {
        const [sql, values] = builder.getQueryAndParameters();
        expect(sql).toContain('"core"."inconnectLeadIntakeEvent" "intake"');
        expect(sql).toContain('EXISTS (SELECT 1 WHERE intake."recordId"=');
        expect(sql).toContain(
          'ORDER BY "intake"."occurredAt" DESC, "intake"."receivedAt" DESC, "intake"."source" DESC, "intake"."eventId" DESC LIMIT 31',
        );
        expect(values).toContain(recordId);
        expect(values).toContain(workspaceId);
        expect(values).toContain(objectId);
        return [];
      });
    await expect(
      service.page(auth, objectId, recordId, undefined),
    ).resolves.toEqual({ rows: [], nextCursor: null });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(postgres.isInitialized).toBe(false);
  });

  it('uses the live readable field projection and Record Access before pagination', async () => {
    const { service, query, scope } = setup();
    const before = {
      occurredAt: '2026-12-21T10:00:00.123456Z',
      receivedAt: '2026-12-21T10:00:00.654321Z',
      source: 'META',
      eventId: id(13),
    };
    query.getRawMany.mockResolvedValue(
      Array.from({ length: 31 }, (_, index) => ({
        ...before,
        eventId: id(100 + index),
      })),
    );
    const result = await service.page(auth, objectId, recordId, before);
    expect(result?.rows).toHaveLength(30);
    expect(result?.nextCursor).toEqual({ ...before, eventId: id(129) });
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining('intake."workspaceId"=:workspaceId'),
      {
        workspaceId,
        objectId,
        recordId,
        readable: [idField, dateFieldId, typeFieldId, countFieldId],
      },
    );
    expect(query.andWhere).toHaveBeenCalledWith(scope.sql, scope.parameters);
    expect(query.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('CAST(:occurredAt AS timestamptz)'),
      before,
    );
    expect(query.andWhere.mock.invocationCallOrder[0]).toBeLessThan(
      query.limit.mock.invocationCallOrder[0],
    );
    expect(query.select.mock.calls[0][0]).toContain(
      'false AS "completedAtIntake"',
    );
  });

  it('denies a restricted application role or denied Record Access without querying the ledger', async () => {
    const restricted = setup();
    await expect(
      restricted.service.page(
        {
          ...auth,
          application: {
            id: applicationRoleId,
            defaultRoleId: applicationRoleId,
          },
        } as UserWorkspaceAuthContext,
        objectId,
        recordId,
        undefined,
      ),
    ).rejects.toThrow();
    expect(restricted.dataSource.createQueryBuilder).not.toHaveBeenCalled();
    const denied = setup();
    denied.recordAccess.buildAuthorizedRecordExistsCondition.mockResolvedValue({
      scope: { kind: 'denied' },
      sql: 'FALSE',
      parameters: {},
    });
    await expect(
      denied.service.page(auth, objectId, recordId, undefined),
    ).rejects.toThrow();
    expect(denied.dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });
});
