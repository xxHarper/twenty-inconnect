import { type QueryRunner } from 'typeorm';
import { type Response } from 'express';

import { RestApiCoreController } from 'src/engine/api/rest/core/controllers/rest-api-core.controller';
import { type RestApiCoreService } from 'src/engine/api/rest/core/services/rest-api-core.service';
import { type AuthenticatedRequest } from 'src/engine/api/rest/types/authenticated-request';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  fieldHistoryProvenance,
  withFieldHistoryOrigin,
  withFieldHistoryProvenance,
} from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const objectId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const auth = {
  type: 'user',
  workspace: { id: workspaceId, databaseSchema: 'workspace_fixture' },
  workspaceMemberId: memberId,
  workspaceMember: {
    id: memberId,
    name: { firstName: 'A', lastName: 'Member' },
  },
} as WorkspaceAuthContext;
const storage = { schema: 'workspace_fixture', tableName: '_lead' };

const createRunner = (
  active = false,
  readiness = { isolation: 'read committed', ready: true },
) => {
  const calls: string[] = [];
  let depth = active ? 1 : 0;
  const settings = new Map<string, string>();
  let snapshot = new Map<string, string>();
  const runner = {
    get isTransactionActive() {
      return depth > 0;
    },
    startTransaction: jest.fn(async () => {
      calls.push(depth ? 'savepoint' : 'begin');
      snapshot = new Map(settings);
      depth++;
    }),
    commitTransaction: jest.fn(async () => {
      depth--;
      calls.push(depth ? 'release' : 'commit');
      if (!depth) settings.clear();
    }),
    rollbackTransaction: jest.fn(async () => {
      depth--;
      calls.push(depth ? 'rollback savepoint' : 'rollback');
      settings.clear();
      if (depth) for (const [key, value] of snapshot) settings.set(key, value);
    }),
    query: jest.fn(async (sql: string, parameters?: string[]) => {
      if (sql.includes('transaction_isolation')) return [readiness];
      if (sql.includes('current_setting'))
        return [
          {
            value: settings.get('provenance'),
            operationId: settings.get('operation'),
          },
        ];
      if (sql.includes('set_config'))
        settings.set(
          sql.includes('field_history_operation') ? 'operation' : 'provenance',
          parameters?.[0] ?? '',
        );
      calls.push(sql);
      return [];
    }),
  };
  return { runner: runner as unknown as QueryRunner, calls, settings };
};

describe('Field history trusted write provenance', () => {
  it('derives the member and distinguishes application-authenticated human writes', () => {
    expect(fieldHistoryProvenance(auth, objectId)).toMatchObject({
      workspaceId,
      objectId,
      actorId: memberId,
      actorKind: 'MEMBER',
      source: 'MANUAL',
    });
    expect(
      fieldHistoryProvenance(
        { ...auth, application: { id: objectId } } as WorkspaceAuthContext,
        objectId,
      ),
    ).toMatchObject({ actorId: memberId, source: 'APPLICATION' });
    expect(
      fieldHistoryProvenance(
        { type: 'system', workspace: auth.workspace },
        objectId,
      ),
    ).toBeNull();
  });

  it('separates concurrent automation origins and retains the actual principal', async () => {
    const [capture, distribution] = await Promise.all([
      withFieldHistoryOrigin('LEAD_CAPTURE', async () => {
        await Promise.resolve();
        return fieldHistoryProvenance(auth, objectId);
      }),
      withFieldHistoryOrigin('LEAD_DISTRIBUTOR', async () =>
        fieldHistoryProvenance(auth, objectId),
      ),
    ]);
    expect(capture).toMatchObject({
      actorId: memberId,
      source: 'LEAD_CAPTURE',
    });
    expect(distribution).toMatchObject({
      actorId: memberId,
      source: 'LEAD_DISTRIBUTOR',
    });
    expect(fieldHistoryProvenance(auth, objectId)).toMatchObject({
      source: 'MANUAL',
    });
  });

  it('attributes an authenticated REST member to API without changing the actor', async () => {
    const provenance = await withFieldHistoryOrigin('API', async () =>
      fieldHistoryProvenance(auth, objectId),
    );
    expect(provenance).toMatchObject({
      actorKind: 'MEMBER',
      actorId: memberId,
      source: 'API',
    });
  });

  it.each([
    ['handleApiPostBatch', 'createMany'],
    ['handleApiPost', 'createOne'],
    ['handleApiPatch', 'update'],
    ['handleApiPut', 'update'],
    ['handleApiMerge', 'mergeMany'],
    ['handleApiRestore', 'restore'],
    ['handleApiDelete', 'delete'],
  ] as const)(
    'marks the REST write route %s without overriding authorization',
    async (handler, serviceMethod) => {
      const service = {
        [serviceMethod]: jest.fn(async () =>
          fieldHistoryProvenance(auth, objectId),
        ),
      };
      const controller = new RestApiCoreController(
        service as unknown as RestApiCoreService,
      );
      const request = {
        path: '/leads',
        workspaceId,
      } as unknown as AuthenticatedRequest;
      const response = { status: jest.fn().mockReturnThis(), send: jest.fn() };
      await controller[handler](request, response as unknown as Response);
      expect(service[serviceMethod]).toHaveBeenCalledWith(request);
      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: memberId,
          source: 'API',
          workspaceId,
        }),
      );
    },
  );

  it('runs the write inside the owned transaction, then commits and clears local state', async () => {
    const { runner, calls, settings } = createRunner();
    const result = await withFieldHistoryProvenance(
      runner,
      auth,
      objectId,
      storage,
      async () => {
        expect(runner.isTransactionActive).toBe(true);
        expect(JSON.parse(settings.get('provenance') ?? '{}')).toMatchObject({
          actorId: memberId,
          objectId,
          operationId: settings.get('operation'),
        });
        return 'written';
      },
    );
    expect(result).toBe('written');
    expect(calls[0]).toBe('begin');
    expect(calls[calls.length - 1]).toBe('commit');
    expect(settings.size).toBe(0);
  });

  it('rolls back an owned transaction when a write fails', async () => {
    const { runner, calls, settings } = createRunner();
    await expect(
      withFieldHistoryProvenance(runner, auth, objectId, storage, async () => {
        throw new Error('write failed');
      }),
    ).rejects.toThrow('write failed');
    expect(calls[calls.length - 1]).toBe('rollback');
    expect(settings.size).toBe(0);
  });

  it.each([
    { isolation: 'read committed', ready: false },
    { isolation: 'repeatable read', ready: true },
  ])(
    'denies missing trigger authority or a snapshot that can predate publication',
    async (readiness) => {
      const { runner, calls } = createRunner(false, readiness);
      const write = jest.fn();
      await expect(
        withFieldHistoryProvenance(runner, auth, objectId, storage, write),
      ).rejects.toThrow('Field history capture is unavailable');
      expect(calls).toContain('rollback');
      expect(write).not.toHaveBeenCalled();
    },
  );

  it('denies a workspace storage mismatch before starting SQL mutation', async () => {
    const { runner, calls } = createRunner();
    const write = jest.fn();
    await expect(
      withFieldHistoryProvenance(
        runner,
        auth,
        objectId,
        { ...storage, schema: 'other_workspace' },
        write,
      ),
    ).rejects.toThrow('workspace storage');
    expect(calls).toEqual(['begin', 'rollback']);
    expect(write).not.toHaveBeenCalled();
  });

  it('groups multiple writes in the caller transaction and restores the prior provenance', async () => {
    const { runner, calls, settings } = createRunner(true);
    const first = await withFieldHistoryProvenance(
      runner,
      auth,
      objectId,
      storage,
      async () => JSON.parse(settings.get('provenance') ?? '{}').operationId,
    );
    const second = await withFieldHistoryProvenance(
      runner,
      auth,
      objectId,
      storage,
      async () => JSON.parse(settings.get('provenance') ?? '{}').operationId,
    );
    expect(first).toBe(second);
    expect(settings.get('provenance')).toBe('');
    expect(calls).not.toContain('commit');
    expect(runner.isTransactionActive).toBe(true);
  });

  it('rolls back a failed statement within the caller transaction without committing it', async () => {
    const { runner, calls, settings } = createRunner(true);
    await expect(
      withFieldHistoryProvenance(runner, auth, objectId, storage, async () => {
        throw new Error('failed');
      }),
    ).rejects.toThrow('failed');
    expect(calls).toContain('rollback savepoint');
    expect(calls).not.toContain('commit');
    expect(settings.size).toBe(0);
  });
});
