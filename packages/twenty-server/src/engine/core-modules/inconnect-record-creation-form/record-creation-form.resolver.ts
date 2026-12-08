import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { GraphQLJSON } from 'graphql-type-json';
import { PermissionFlagType } from 'twenty-shared/constants';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { reportRecordCreationError } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-errors';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { ForbiddenError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { RecordCreationFormSettingsService } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-settings.service';
import { RecordCreationFormService } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

const requireHuman = (workspace: WorkspaceEntity) => {
  const auth = getWorkspaceAuthContext();
  if (
    auth.type !== 'user' ||
    auth.workspace.id !== workspace.id ||
    workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE
  ) {
    throw new ForbiddenError(
      'An active workspace and current workspace member are required.',
    );
  }

  return auth;
};

@MetadataResolver()
@UseGuards(WorkspaceAuthGuard)
@UsePipes(ResolverValidationPipe)
@UseFilters(PreventNestToAutoLogGraphqlErrorsFilter)
export class RecordCreationFormResolver {
  constructor(
    private readonly settings: RecordCreationFormSettingsService,
    private readonly service: RecordCreationFormService,
  ) {}

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.DATA_MODEL))
  @Query(() => GraphQLJSON)
  inconnectRecordCreationFormSettings(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    requireHuman(workspace);
    return this.settings.read(workspace.id, objectId);
  }

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.DATA_MODEL))
  @Mutation(() => GraphQLJSON)
  replaceInconnectRecordCreationForm(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('expectedRevision', { type: () => String, nullable: true })
    expectedRevision: string | null,
    @Args('enabled', { type: () => Boolean }) enabled: boolean,
    @Args('fieldIds', { type: () => [UUIDScalarType] }) fieldIds: string[],
  ) {
    requireHuman(workspace);
    return this.settings.replace(
      workspace.id,
      objectId,
      expectedRevision ?? null,
      enabled,
      fieldIds,
    );
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  async inconnectRecordCreationForm(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    try {
      return await this.service.read(requireHuman(workspace), objectId);
    } catch (error) {
      return reportRecordCreationError(error);
    }
  }

  @UseGuards(NoPermissionGuard)
  @Mutation(() => GraphQLJSON)
  async submitInconnectRecordCreationForm(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('revision', { type: () => String }) revision: string,
    @Args('attemptId', { type: () => UUIDScalarType }) attemptId: string,
    @Args('values', { type: () => GraphQLJSON }) values: unknown,
  ) {
    try {
      return await this.service.submit(
        requireHuman(workspace),
        objectId,
        revision,
        attemptId.toLowerCase(),
        values,
      );
    } catch (error) {
      return reportRecordCreationError(error);
    }
  }
}
