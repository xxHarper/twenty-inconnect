import { type DataSource } from 'typeorm';

import { FieldDependencySettingsService } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-settings.service';

const workspaceId = '00000000-0000-4000-8000-000000000001';
const objectId = '00000000-0000-4000-8000-000000000002';
const controllerFieldId = '00000000-0000-4000-8000-000000000003';
const dependentFieldId = '00000000-0000-4000-8000-000000000004';

const dependencies = [
  {
    controllerFieldId,
    dependentFieldId,
    pairs: [
      { controllerOptionKey: 'id:control', dependentOptionKey: 'id:dependent' },
    ],
  },
];

const makeHarness = (currentRevision: string | null = null) => {
  const object = {
    nameSingular: 'synthetic',
    isActive: true,
    isRemote: false,
    applicationUniversalIdentifier: '00000000-0000-4000-8000-000000000005',
  };
  const query = jest.fn().mockImplementation((sql: string) => {
    if (sql.includes('FROM "core"."objectMetadata"')) return [object];
    if (sql.includes('SELECT "revision"')) {
      return currentRevision === null
        ? []
        : [{ revision: currentRevision, dependencies }];
    }
    if (sql.includes('RETURNING "revision"'))
      return [{ revision: '1', dependencies }];
    return [];
  });
  const getMany = jest.fn().mockResolvedValue(
    [
      [controllerFieldId, 'control'],
      [dependentFieldId, 'dependent'],
    ].map(([id, option]) => ({
      id,
      isActive: true,
      type: 'SELECT',
      options: [{ id: option, value: 'SYNTHETIC' }],
    })),
  );
  const builder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getMany,
  };
  const manager = {
    query,
    getRepository: () => ({ createQueryBuilder: () => builder }),
  };
  const transaction = jest
    .fn()
    .mockImplementation((_isolation, execute: (manager: unknown) => unknown) =>
      execute(manager),
    );
  const service = new FieldDependencySettingsService({
    transaction,
    query,
  } as unknown as DataSource);

  return { service, query, transaction, builder };
};

describe('publishing field dependencies', () => {
  it('rejects objects absent from the authenticated workspace before locking a table', async () => {
    const { service, query, builder } = makeHarness();
    query.mockResolvedValueOnce([]);

    await expect(
      service.replace({
        workspaceId,
        objectId,
        expectedRevision: null,
        dependencies,
      }),
    ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE o."workspaceId" = $1 AND o."id" = $2'),
      [workspaceId, objectId],
    );
    expect(builder.getMany).not.toHaveBeenCalled();
  });

  it('locks existing metadata and atomically schedules validation for first publication', async () => {
    const { service, query, transaction, builder } = makeHarness();

    await expect(
      service.replace({
        workspaceId,
        objectId,
        expectedRevision: null,
        dependencies,
      }),
    ).resolves.toEqual({ revision: '1', dependencies });

    const statements = query.mock.calls.map(([statement]) =>
      String(statement).trim(),
    );
    expect(transaction.mock.calls[0][0]).toBe('READ COMMITTED');
    expect(builder.where).toHaveBeenCalledWith(
      expect.stringContaining('field.workspaceId = :workspaceId'),
      { workspaceId, objectId },
    );
    expect(builder.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(statements[1]).toMatch(/^LOCK TABLE .*SHARE ROW EXCLUSIVE/);
    expect(statements[3]).toMatch(/FOR UPDATE$/);
    expect(statements[4]).toContain('inconnectConditionalFieldRuleSet');
    expect(query.mock.calls[5][1]).toEqual([
      workspaceId,
      objectId,
      [controllerFieldId, dependentFieldId],
    ]);
    expect(query.mock.calls[6][1]).toEqual([
      workspaceId,
      objectId,
      JSON.stringify(dependencies),
    ]);
    expect(statements[7]).toMatch(
      /^CREATE TRIGGER "inconnect_field_dependencies"/,
    );
  });

  it('rejects stale revisions and foreign field references before scheduling writes', async () => {
    const { service, query } = makeHarness('3');

    await expect(
      service.replace({
        workspaceId,
        objectId,
        expectedRevision: '2',
        dependencies,
      }),
    ).rejects.toMatchObject({ extensions: { code: 'CONFLICT' } });
    await expect(
      service.replace({
        workspaceId,
        objectId,
        expectedRevision: '3',
        dependencies: [{ ...dependencies[0], dependentFieldId: 'foreign' }],
      }),
    ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(
      query.mock.calls.map(([sql]) => String(sql).trim()),
    ).not.toContainEqual(expect.stringMatching(/^(INSERT|CREATE TRIGGER)/));
  });
});
