import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { GraphQLJSON } from 'graphql-type-json';
import { PermissionFlagType } from 'twenty-shared/constants';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { ForbiddenError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { FieldDependencySettingsService } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-settings.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { PermissionsGraphqlApiExceptionFilter } from 'src/engine/metadata-modules/permissions/utils/permissions-graphql-api-exception.filter';

@UseGuards(WorkspaceAuthGuard)
@UsePipes(ResolverValidationPipe)
@UseFilters(
  PermissionsGraphqlApiExceptionFilter,
  PreventNestToAutoLogGraphqlErrorsFilter,
)
@MetadataResolver()
export class FieldDependencySettingsResolver {
  constructor(private readonly service: FieldDependencySettingsService) {}

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  async inconnectFieldDependencies(
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    return this.service.read(workspaceId, objectId);
  }

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.DATA_MODEL))
  @Mutation(() => GraphQLJSON)
  async replaceInconnectFieldDependencies(
    @AuthWorkspace() { id: workspaceId, activationStatus }: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('expectedRevision', { type: () => String, nullable: true })
    expectedRevision: string | null | undefined,
    @Args('dependencies', { type: () => GraphQLJSON }) dependencies: unknown,
  ) {
    if (activationStatus !== WorkspaceActivationStatus.ACTIVE) {
      throw new ForbiddenError('An active workspace is required');
    }

    return this.service.replace({
      workspaceId,
      objectId,
      expectedRevision: expectedRevision ?? null,
      dependencies,
    });
  }
}
