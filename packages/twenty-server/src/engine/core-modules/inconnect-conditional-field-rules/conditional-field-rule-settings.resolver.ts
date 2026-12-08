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
import { ConditionalFieldRuleSettingsService } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-settings.service';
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
export class ConditionalFieldRuleSettingsResolver {
  constructor(private readonly service: ConditionalFieldRuleSettingsService) {}

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  async inconnectConditionalFieldRules(
    @AuthWorkspace() { id }: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    return this.service.read(id, objectId);
  }

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.DATA_MODEL))
  @Mutation(() => GraphQLJSON)
  async replaceInconnectConditionalFieldRules(
    @AuthWorkspace() { id, activationStatus }: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('expectedRevision', { type: () => String, nullable: true })
    expectedRevision: string | null | undefined,
    @Args('rules', { type: () => GraphQLJSON }) rules: unknown,
  ) {
    if (activationStatus !== WorkspaceActivationStatus.ACTIVE) {
      throw new ForbiddenError('An active workspace is required.');
    }

    return this.service.replace({
      workspaceId: id,
      objectId,
      expectedRevision: expectedRevision ?? null,
      candidate: rules,
    });
  }
}
