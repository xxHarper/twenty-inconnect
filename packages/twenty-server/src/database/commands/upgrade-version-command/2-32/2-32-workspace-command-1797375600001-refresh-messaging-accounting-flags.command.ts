import { Command } from 'nest-commander';
import {
  PermissionFlagType,
  SystemPermissionFlag,
} from 'twenty-shared/constants';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { WorkspaceFlatPermissionFlagMapCacheService } from 'src/engine/metadata-modules/flat-permission-flag/services/workspace-flat-permission-flag-map-cache.service';
import { type FlatPermissionFlagMaps } from 'src/engine/metadata-modules/flat-permission-flag/types/flat-permission-flag-maps.type';
import { type FlatPermissionFlag } from 'src/engine/metadata-modules/flat-permission-flag/types/flat-permission-flag.type';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { buildStandardFlatPermissionFlagMetadataMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/permission-flag/build-standard-flat-permission-flag-metadata-maps.util';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const ACCOUNTING_PERMISSION_KEYS = [
  PermissionFlagType.VIEW_INCONNECT_MESSAGING_COSTS,
  PermissionFlagType.MANAGE_INCONNECT_MESSAGING_PRICING,
] as const;

@RegisteredWorkspaceCommand('2.32.0', 1797375600001)
@Command({
  name: 'upgrade:2-32:refresh-messaging-accounting-flags',
  description:
    'Publish and refresh Messaging accounting permission definitions',
})
export class RefreshMessagingAccountingFlagsCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly workspaceCache: WorkspaceCacheService,
    private readonly permissionFlagMaps: WorkspaceFlatPermissionFlagMapCacheService,
    private readonly applicationService: ApplicationService,
    private readonly workspaceMigration: WorkspaceMigrationValidateBuildAndRunService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    if (options.dryRun) return;

    const { twentyStandardFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );
    const standardMaps = buildStandardFlatPermissionFlagMetadataMaps({
      now: new Date().toISOString(),
      workspaceId,
      twentyStandardApplicationId: twentyStandardFlatApplication.id,
    });
    const definitions = ACCOUNTING_PERMISSION_KEYS.map((key) => {
      const definition =
        standardMaps.byUniversalIdentifier[SystemPermissionFlag[key]];

      if (definition?.key !== key) {
        throw new Error(
          `Missing standard accounting permission definition ${key}`,
        );
      }

      return definition;
    });

    // A prior attempt can commit and fail while refreshing Redis or tracking.
    // Read the durable maps before deciding which definitions to create.
    const current = await this.permissionFlagMaps.computeForCache(workspaceId);
    const missing = this.getMissingDefinitions(definitions, current);

    if (missing.length > 0) {
      const result =
        await this.workspaceMigration.validateBuildAndRunWorkspaceMigration({
          workspaceId,
          isSystemBuild: true,
          applicationUniversalIdentifier:
            twentyStandardFlatApplication.universalIdentifier,
          allFlatEntityOperationByMetadataName: {
            permissionFlag: {
              flatEntityToCreate: missing,
              flatEntityToUpdate: [],
              flatEntityToDelete: [],
            },
          },
        });

      if (result.status === 'fail') {
        throw new Error(
          'Could not publish Messaging accounting permission definitions',
        );
      }
    }

    const persisted =
      missing.length > 0
        ? await this.permissionFlagMaps.computeForCache(workspaceId)
        : current;

    if (this.getMissingDefinitions(definitions, persisted).length > 0) {
      throw new Error(
        'Messaging accounting permission definitions were not persisted',
      );
    }

    await this.workspaceCache.invalidateAndRecompute(workspaceId, [
      'flatPermissionFlagMaps',
    ]);
    const { flatPermissionFlagMaps } = await this.workspaceCache.getOrRecompute(
      workspaceId,
      ['flatPermissionFlagMaps'],
    );

    if (
      this.getMissingDefinitions(definitions, flatPermissionFlagMaps).length >
        0 ||
      definitions.some(
        ({ universalIdentifier }) =>
          flatPermissionFlagMaps.byUniversalIdentifier[universalIdentifier]
            ?.id !== persisted.byUniversalIdentifier[universalIdentifier]?.id,
      )
    ) {
      throw new Error(
        'Messaging accounting permission cache differs from persisted definitions',
      );
    }
  }

  private getMissingDefinitions(
    definitions: FlatPermissionFlag[],
    maps: FlatPermissionFlagMaps,
  ): FlatPermissionFlag[] {
    const existingByKey = new Map(
      Object.values(maps.byUniversalIdentifier)
        .filter(isDefined)
        .map((flag) => [flag.key, flag]),
    );

    return definitions.filter((expected) => {
      const existing = maps.byUniversalIdentifier[expected.universalIdentifier];
      const byKey = existingByKey.get(expected.key);

      if (!existing && !byKey) return true;

      if (
        !existing ||
        existing !== byKey ||
        existing.workspaceId !== expected.workspaceId ||
        existing.applicationId !== expected.applicationId ||
        existing.applicationUniversalIdentifier !==
          expected.applicationUniversalIdentifier ||
        existing.universalIdentifier !== expected.universalIdentifier ||
        existing.permissionType !== expected.permissionType ||
        existing.label !== expected.label ||
        existing.description !== expected.description ||
        existing.icon !== expected.icon
      ) {
        throw new Error(
          `Incompatible Messaging accounting permission definition ${expected.key}`,
        );
      }

      return false;
    });
  }
}
