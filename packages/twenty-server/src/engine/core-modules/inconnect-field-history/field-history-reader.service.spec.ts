import { type DataSource } from 'typeorm';

import { type CommonFindManyQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-find-many-query-runner.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { FieldHistoryReaderService } from 'src/engine/core-modules/inconnect-field-history/field-history-reader.service';
import { type InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const objectId = '22222222-2222-4222-8222-222222222222';
const recordId = '33333333-3333-4333-8333-333333333333';
const idField = '44444444-4444-4444-8444-444444444444';
const stageField = '55555555-5555-4555-8555-555555555555';
const secretField = '66666666-6666-4666-8666-666666666666';
const userWorkspaceId = '77777777-7777-4777-8777-777777777777';
const roleId = '88888888-8888-4888-8888-888888888888';
const applicationRoleId = '99999999-9999-4999-8999-999999999999';

const auth = {
  type: 'user',
  workspace: { id: workspaceId },
  userWorkspaceId,
} as UserWorkspaceAuthContext;

const setup = () => {
  const object = {
    id: objectId,
    workspaceId,
    nameSingular: 'lead',
    isActive: true,
    isSystem: false,
    isRemote: false,
  };
  const field = {
    id: stageField,
    workspaceId,
    objectMetadataId: objectId,
    name: 'stage',
    label: 'Stage',
    type: 'SELECT',
    isActive: true,
  };
  const restricted = {
    ...field,
    id: secretField,
    name: 'restricted',
    label: 'Restricted',
  };
  const identity = { ...field, id: idField, name: 'id', type: 'UUID' };
  const permission = {
    canReadObjectRecords: true,
    canUpdateObjectRecords: true,
    canSoftDeleteObjectRecords: false,
    canDestroyObjectRecords: false,
    rowLevelPermissionPredicates: [],
    rowLevelPermissionPredicateGroups: [],
    restrictedFields: { [secretField]: { canRead: false } },
  };
  const authorization = {
    buildAuthorizedRecordExistsCondition: jest.fn().mockResolvedValue({
      scope: { kind: 'owner-scoped' },
      sql: 'EXISTS (SELECT 1 WHERE history."recordId"=:authorizedId)',
      parameters: { authorizedId: recordId },
    }),
    isRecordReadable: jest.fn().mockResolvedValue(true),
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    manager: {
      query: jest
        .fn()
        .mockResolvedValueOnce([object])
        .mockResolvedValueOnce([field, restricted]),
    },
    createQueryBuilder: jest.fn().mockReturnValue(query),
  };
  const cache = {
    getOrRecompute: jest.fn().mockResolvedValue({
      flatObjectMetadataMaps: {
        universalIdentifierById: { [objectId]: objectId },
        byUniversalIdentifier: { [objectId]: object },
      },
      flatFieldMetadataMaps: {
        byUniversalIdentifier: {
          [idField]: identity,
          [stageField]: field,
          [secretField]: restricted,
        },
      },
      userWorkspaceRoleMap: { [userWorkspaceId]: roleId },
      apiKeyRoleMap: {},
      rolesPermissions: {
        [roleId]: { [objectId]: permission },
        [applicationRoleId]: {
          [objectId]: { ...permission, canReadObjectRecords: false },
        },
      },
    }),
  };
  const service = new FieldHistoryReaderService(
    dataSource as unknown as DataSource,
    cache as unknown as WorkspaceCacheService,
    authorization as unknown as InconnectRecordAccessAuthorizationService,
    {} as CommonFindManyQueryRunnerService,
  );
  return { service, dataSource, query, authorization, permission };
};

describe('Field history read authority', () => {
  it('denies the intersection of member permission and an application role without READ', async () => {
    const { service, authorization, dataSource } = setup();
    const restrictedAuth = {
      ...auth,
      application: { id: applicationRoleId, defaultRoleId: applicationRoleId },
    } as UserWorkspaceAuthContext;
    await expect(
      service.read(restrictedAuth, objectId, recordId, {}),
    ).rejects.toThrow();
    expect(
      authorization.buildAuthorizedRecordExistsCondition,
    ).not.toHaveBeenCalled();
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('returns a decimal cursor at the last visible row and uses the actor UUID predicate', async () => {
    const { service, query } = setup();
    const rows = Array.from({ length: 31 }, (_, index) => ({
      id: String(100 - index),
      fieldType: 'SELECT',
    }));
    query.getRawMany.mockResolvedValue(rows);
    const result = await service.read(auth, objectId, recordId, {
      actor: userWorkspaceId,
    });
    expect(result.rows).toHaveLength(30);
    expect(result.nextCursor).toBe('71');
    expect(query.andWhere).toHaveBeenCalledWith(
      'history."actorId" = :actorId',
      { actorId: userWorkspaceId },
    );
  });

  it('intersects field permission and current Record Access in the final bounded SQL', async () => {
    const { service, query } = setup();
    const result = await service.read(auth, objectId, recordId, {
      fieldId: stageField,
      actor: 'A',
      beforeId: '123',
      from: '2026-12-20T00:00:00Z',
    });
    expect(result).toEqual({
      rows: [],
      availableFields: [{ id: stageField, label: 'Stage' }],
      nextCursor: null,
    });
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining('history."workspaceId"'),
      { workspaceId, objectId, recordId },
    );
    expect(query.innerJoin).toHaveBeenCalledWith(
      FieldMetadataEntity,
      'field',
      expect.stringContaining('field.id = history."fieldMetadataId"'),
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'history."fieldMetadataId" IN (:...readableIds)',
      { readableIds: [stageField] },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('EXISTS'),
      { authorizedId: recordId },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'strpos(lower(history."actorName"), lower(:actor)) > 0',
      { actor: 'A' },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('CAST(:beforeId AS bigint)'),
      { beforeId: '123' },
    );
    expect(query.limit).toHaveBeenCalledWith(31);
    expect(query.orderBy).toHaveBeenCalledWith('history.id', 'DESC');
  });

  it('does not query historical values for an unreadable field filter', async () => {
    const { service, dataSource } = setup();
    const result = await service.read(auth, objectId, recordId, {
      fieldId: secretField,
    });
    expect(result.rows).toEqual([]);
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it.each(['denied', 'not-managed', 'system-bypass'])(
    'denies %s scope before projecting history',
    async (kind) => {
      const { service, dataSource, authorization } = setup();
      authorization.buildAuthorizedRecordExistsCondition.mockResolvedValue({
        scope: { kind },
        sql: '1=1',
        parameters: {},
      });
      await expect(
        service.read(auth, objectId, recordId, {}),
      ).rejects.toThrow();
      expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
    },
  );

  it('denies an inaccessible Lead even with object and field permission', async () => {
    const { service, dataSource, authorization } = setup();
    authorization.isRecordReadable.mockResolvedValue(false);
    await expect(service.read(auth, objectId, recordId, {})).rejects.toThrow();
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('denies a record with standard READ revoked before consulting row scope', async () => {
    const { service, dataSource, authorization, permission } = setup();
    permission.canReadObjectRecords = false;
    await expect(service.read(auth, objectId, recordId, {})).rejects.toThrow();
    expect(
      authorization.buildAuthorizedRecordExistsCondition,
    ).not.toHaveBeenCalled();
    expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
  });

  it.each(['invalid', '9223372036854775808', '-1'])(
    'rejects invalid cursor %s before reading metadata',
    async (beforeId) => {
      const { service, dataSource } = setup();
      await expect(
        service.read(auth, objectId, recordId, { beforeId }),
      ).rejects.toThrow();
      expect(dataSource.manager.query).not.toHaveBeenCalled();
    },
  );
});
