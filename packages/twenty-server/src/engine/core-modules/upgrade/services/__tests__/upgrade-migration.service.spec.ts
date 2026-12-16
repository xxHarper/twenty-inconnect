import { type Repository } from 'typeorm';

import {
  UpgradeMigrationService,
  type WorkspaceLastAttemptedCommand,
} from 'src/engine/core-modules/upgrade/services/upgrade-migration.service';
import { type UpgradeMigrationEntity } from 'src/engine/core-modules/upgrade/upgrade-migration.entity';

type Cursor = Pick<
  WorkspaceLastAttemptedCommand,
  'workspaceId' | 'name' | 'status' | 'isInitial'
>;

const requiredCommand = 'previous-workspace-command';
const laterCommand = 'later-instance-command';
const firstWorkspace = '08bc03c0-46f0-4f79-a729-7c18e1a5379c';
const secondWorkspace = 'd8a2736d-2d33-475f-8088-967d3f47f85a';

const completedRequired: Cursor = {
  workspaceId: firstWorkspace,
  name: requiredCommand,
  status: 'completed',
  isInitial: false,
};

const laterInitial: Cursor = {
  workspaceId: firstWorkspace,
  name: laterCommand,
  status: 'completed',
  isInitial: true,
};

describe('UpgradeMigrationService.areAllWorkspacesAtCommand', () => {
  const query = jest.fn<Promise<Cursor[]>, [string, [string[], string]]>();
  const service = new UpgradeMigrationService({
    manager: { query },
  } as unknown as Repository<UpgradeMigrationEntity>);

  beforeEach(() => query.mockReset());

  const check = (workspaceIds = [firstWorkspace]) =>
    service.areAllWorkspacesAtCommand({
      workspaceIds,
      commandName: requiredCommand,
      laterProvisioningCursorNames: [laterCommand],
    });

  it('accepts workspaces with the required completion or a later completed provisioning cursor', async () => {
    query.mockResolvedValue([
      completedRequired,
      { ...laterInitial, workspaceId: secondWorkspace },
    ]);

    await expect(check([firstWorkspace, secondWorkspace])).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      [firstWorkspace, secondWorkspace],
      requiredCommand,
    ]);
  });

  it('keeps a newer failed attempt authoritative over completion and provisioning', async () => {
    query.mockResolvedValue([
      { ...completedRequired, status: 'failed' },
      completedRequired,
      laterInitial,
    ]);

    await expect(check()).resolves.toBe(false);
  });

  it.each<[string, Cursor[]]>([
    ['no tracking', []],
    ['failed provisioning', [{ ...laterInitial, status: 'failed' }]],
    [
      'a cursor outside the permitted sequence suffix',
      [{ ...laterInitial, name: 'earlier-command' }],
    ],
    [
      'a later attempt without provisioning provenance',
      [{ ...laterInitial, isInitial: false }],
    ],
    [
      'multiple provisioning cursors',
      [laterInitial, { ...laterInitial, name: 'another-command' }],
    ],
  ])('rejects %s', async (_case, cursors) => {
    query.mockResolvedValue(cursors);

    await expect(check()).resolves.toBe(false);
  });

  it('requires every provisioned workspace to have authority', async () => {
    query.mockResolvedValue([completedRequired]);

    await expect(check([firstWorkspace, secondWorkspace])).resolves.toBe(false);
  });

  it('accepts an empty provisioned set without querying tracking', async () => {
    await expect(check([])).resolves.toBe(true);
    expect(query).not.toHaveBeenCalled();
  });
});
