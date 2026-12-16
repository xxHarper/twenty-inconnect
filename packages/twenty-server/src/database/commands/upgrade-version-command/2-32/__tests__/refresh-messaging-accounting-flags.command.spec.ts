import { randomUUID } from 'node:crypto';

import {
  PermissionFlagType,
  SystemPermissionFlag,
} from 'twenty-shared/constants';

import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { RefreshMessagingAccountingFlagsCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-workspace-command-1797375600001-refresh-messaging-accounting-flags.command';
import { type ApplicationService } from 'src/engine/core-modules/application/application.service';
import { createEmptyFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/constant/create-empty-flat-entity-maps.constant';
import { addFlatEntityToFlatEntityMapsOrThrow } from 'src/engine/metadata-modules/flat-entity/utils/add-flat-entity-to-flat-entity-maps-or-throw.util';
import { type WorkspaceFlatPermissionFlagMapCacheService } from 'src/engine/metadata-modules/flat-permission-flag/services/workspace-flat-permission-flag-map-cache.service';
import { type FlatPermissionFlagMaps } from 'src/engine/metadata-modules/flat-permission-flag/types/flat-permission-flag-maps.type';
import { type FlatPermissionFlag } from 'src/engine/metadata-modules/flat-permission-flag/types/flat-permission-flag.type';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { buildStandardFlatPermissionFlagMetadataMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/permission-flag/build-standard-flat-permission-flag-metadata-maps.util';
import { type WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const workspaceId = 'f1763af1-be76-4d4a-9464-9fe15eac33c1';
const applicationId = 'fb954d57-2a82-4793-9aba-f38d85bd9552';
const flags = buildStandardFlatPermissionFlagMetadataMaps({
  workspaceId,
  twentyStandardApplicationId: applicationId,
  now: '2026-12-15T00:00:00.000Z',
});
const view =
  flags.byUniversalIdentifier[
    SystemPermissionFlag[PermissionFlagType.VIEW_INCONNECT_MESSAGING_COSTS]
  ]!;
const manage =
  flags.byUniversalIdentifier[
    SystemPermissionFlag[PermissionFlagType.MANAGE_INCONNECT_MESSAGING_PRICING]
  ]!;

const toMaps = (definitions: FlatPermissionFlag[]) =>
  definitions.reduce<FlatPermissionFlagMaps>(
    (maps, flag) =>
      addFlatEntityToFlatEntityMapsOrThrow({
        flatEntity: flag,
        flatEntityMaps: maps,
      }),
    createEmptyFlatEntityMaps(),
  );

const setup = (definitions: FlatPermissionFlag[] = []) => {
  const durable = [...definitions];
  let cached = toMaps([]);
  const computeForCache = jest.fn(async () => toMaps(durable));
  const invalidateAndRecompute = jest.fn(async () => {
    cached = toMaps(durable);
  });
  const getOrRecompute = jest.fn(async () => ({
    flatPermissionFlagMaps: cached,
  }));
  const findWorkspaceTwentyStandardAndCustomApplicationOrThrow = jest.fn(
    async () => ({
      twentyStandardFlatApplication: {
        id: applicationId,
        universalIdentifier: view.applicationUniversalIdentifier,
      },
    }),
  );
  const migrate = jest.fn(
    async (
      args: Parameters<
        WorkspaceMigrationValidateBuildAndRunService['validateBuildAndRunWorkspaceMigration']
      >[0],
    ) => {
      durable.push(
        ...(
          args.allFlatEntityOperationByMetadataName.permissionFlag
            ?.flatEntityToCreate ?? []
        ).map((definition) => ({
          ...definition,
          id: definition.id ?? randomUUID(),
          workspaceId,
          applicationId,
          rolePermissionFlagIds: [],
          rolePermissionFlagUniversalIdentifiers: [],
        })),
      );

      return { status: 'success' };
    },
  );
  const command = new RefreshMessagingAccountingFlagsCommand(
    {} as WorkspaceIteratorService,
    {
      invalidateAndRecompute,
      getOrRecompute,
    } as unknown as WorkspaceCacheService,
    {
      computeForCache,
    } as unknown as WorkspaceFlatPermissionFlagMapCacheService,
    {
      findWorkspaceTwentyStandardAndCustomApplicationOrThrow,
    } as unknown as ApplicationService,
    {
      validateBuildAndRunWorkspaceMigration: migrate,
    } as unknown as WorkspaceMigrationValidateBuildAndRunService,
  );

  return {
    durable,
    migrate,
    computeForCache,
    invalidateAndRecompute,
    getOrRecompute,
    execute: (dryRun = false) =>
      command.runOnWorkspace({
        workspaceId,
        options: { dryRun },
        index: 0,
        total: 1,
      }),
  };
};

describe('Messaging accounting permission publication', () => {
  it.each([
    { current: [], missing: [view.key, manage.key] },
    { current: [view], missing: [manage.key] },
    { current: [view, manage], missing: [] },
  ])(
    'creates only $missing and leaves existing definitions intact',
    async ({ current, missing }) => {
      const fixture = setup(current);

      await fixture.execute();

      expect(fixture.durable).toHaveLength(2);
      expect(fixture.durable.slice(0, current.length)).toEqual(current);
      expect(fixture.migrate).toHaveBeenCalledTimes(missing.length > 0 ? 1 : 0);
      if (missing.length > 0) {
        expect(fixture.migrate).toHaveBeenCalledWith({
          workspaceId,
          isSystemBuild: true,
          applicationUniversalIdentifier: view.applicationUniversalIdentifier,
          allFlatEntityOperationByMetadataName: {
            permissionFlag: {
              flatEntityToCreate: missing.map((key) =>
                expect.objectContaining({
                  applicationId,
                  key,
                  rolePermissionFlagIds: [],
                  rolePermissionFlagUniversalIdentifiers: [],
                }),
              ),
              flatEntityToUpdate: [],
              flatEntityToDelete: [],
            },
          },
        });
        expect(fixture.migrate.mock.invocationCallOrder[0]).toBeLessThan(
          fixture.invalidateAndRecompute.mock.invocationCallOrder[0],
        );
      }
      expect(fixture.invalidateAndRecompute).toHaveBeenCalledWith(workspaceId, [
        'flatPermissionFlagMaps',
      ]);
    },
  );

  it.each([
    { ...view, universalIdentifier: '3b78a7f9-f49d-44cf-ad99-65f9dab979fa' },
    { ...view, key: 'DIFFERENT_DEFINITION' },
    { ...view, applicationId: 'ec28d3b2-57bb-4922-9053-b3d206955a4c' },
    { ...view, permissionType: 'settings' as const },
  ])('rejects incompatible metadata without changing it', async (conflict) => {
    const fixture = setup([conflict]);

    await expect(fixture.execute()).rejects.toThrow(
      'Incompatible Messaging accounting permission definition',
    );
    expect(fixture.migrate).not.toHaveBeenCalled();
    expect(fixture.invalidateAndRecompute).not.toHaveBeenCalled();
    expect(fixture.durable).toEqual([conflict]);
  });

  it('does not publish to cache when the migration is rejected', async () => {
    const fixture = setup();
    fixture.migrate.mockResolvedValueOnce({ status: 'fail' });

    await expect(fixture.execute()).rejects.toThrow('Could not publish');
    expect(fixture.durable).toEqual([]);
    expect(fixture.invalidateAndRecompute).not.toHaveBeenCalled();
  });

  it('recovers from a migration error after the definitions committed', async () => {
    const fixture = setup();
    fixture.migrate.mockImplementationOnce(async () => {
      fixture.durable.push(view, manage);
      throw new Error('After-commit failure');
    });

    await expect(fixture.execute()).rejects.toThrow('After-commit failure');
    await fixture.execute();
    expect(fixture.migrate).toHaveBeenCalledTimes(1);
    expect(fixture.invalidateAndRecompute).toHaveBeenCalledTimes(1);
    expect(fixture.durable).toEqual([view, manage]);
  });

  it('rebuilds cache after a committed publication without creating new rows', async () => {
    const fixture = setup();
    fixture.invalidateAndRecompute.mockRejectedValueOnce(
      new Error('Cache unavailable'),
    );

    await expect(fixture.execute()).rejects.toThrow('Cache unavailable');
    const persisted = [...fixture.durable];

    await fixture.execute();
    expect(fixture.durable).toEqual(persisted);
    expect(fixture.migrate).toHaveBeenCalledTimes(1);
    expect(fixture.invalidateAndRecompute).toHaveBeenCalledTimes(2);
  });

  it('fails when refresh returns a different persistent identity', async () => {
    const fixture = setup([view, manage]);
    fixture.getOrRecompute.mockResolvedValueOnce({
      flatPermissionFlagMaps: toMaps([
        { ...view, id: 'dd6a3891-864a-4a65-8344-9c40dda7598d' },
        manage,
      ]),
    });

    await expect(fixture.execute()).rejects.toThrow(
      'cache differs from persisted definitions',
    );
  });

  it('does not read or write metadata during dry run', async () => {
    const fixture = setup();

    await fixture.execute(true);
    expect(fixture.computeForCache).not.toHaveBeenCalled();
    expect(fixture.migrate).not.toHaveBeenCalled();
    expect(fixture.invalidateAndRecompute).not.toHaveBeenCalled();
  });
});
