import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { GraphQLJSON } from 'graphql-type-json';
import { PermissionFlagType } from 'twenty-shared/constants';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { ForbiddenError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { FieldHistoryReaderService } from 'src/engine/core-modules/inconnect-field-history/field-history-reader.service';
import { FieldHistorySettingsService } from 'src/engine/core-modules/inconnect-field-history/field-history-settings.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

const human = (workspace: WorkspaceEntity) => {
  const auth = getWorkspaceAuthContext();
  if (auth.type !== 'user' || auth.workspace.id !== workspace.id)
    throw new ForbiddenError('A current workspace member is required.');
  return auth;
};

@MetadataResolver()
@UseGuards(WorkspaceAuthGuard)
@UsePipes(ResolverValidationPipe)
@UseFilters(PreventNestToAutoLogGraphqlErrorsFilter)
export class FieldHistoryResolver {
  constructor(
    private readonly settings: FieldHistorySettingsService,
    private readonly history: FieldHistoryReaderService,
  ) {}

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.SECURITY))
  @Query(() => GraphQLJSON)
  inconnectFieldHistoryConfiguration(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    return this.settings.read(human(workspace), objectId.toLowerCase());
  }

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.SECURITY))
  @Mutation(() => GraphQLJSON)
  replaceInconnectFieldHistoryConfiguration(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('input', { type: () => GraphQLJSON }) input: unknown,
  ) {
    return this.settings.replace(
      human(workspace),
      objectId.toLowerCase(),
      input,
    );
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  inconnectFieldHistory(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
    @Args('filter', { type: () => GraphQLJSON, nullable: true })
    filter: unknown,
  ) {
    return this.history.read(
      human(workspace),
      objectId.toLowerCase(),
      recordId.toLowerCase(),
      filter,
    );
  }
}
