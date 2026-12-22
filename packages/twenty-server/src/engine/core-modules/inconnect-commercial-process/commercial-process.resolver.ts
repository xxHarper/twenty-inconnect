import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Context, Mutation, Query } from '@nestjs/graphql';

import { type Request } from 'express';
import { GraphQLJSON } from 'graphql-type-json';
import { PermissionFlagType } from 'twenty-shared/constants';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { workspaceQueryRunnerGraphqlApiExceptionHandler } from 'src/engine/api/graphql/workspace-query-runner/utils/workspace-query-runner-graphql-api-exception-handler.util';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { ForbiddenError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { CommercialProcessSettingsService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { CommercialProcessService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

const humanContext = (workspaceId: string) => {
  const auth = getWorkspaceAuthContext();
  if (auth.type !== 'user' || auth.workspace.id !== workspaceId) {
    throw new ForbiddenError('A current workspace member is required.');
  }
  return auth;
};

@MetadataResolver()
@UseGuards(WorkspaceAuthGuard)
@UsePipes(ResolverValidationPipe)
@UseFilters(PreventNestToAutoLogGraphqlErrorsFilter)
export class CommercialProcessResolver {
  constructor(
    private readonly settings: CommercialProcessSettingsService,
    private readonly service: CommercialProcessService,
  ) {}

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  inconnectCommercialProcess(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
  ) {
    return this.settings.read(workspace.id, objectId);
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON, { nullable: true })
  inconnectFolioAttribution(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
  ) {
    return this.service.folioAttribution(
      humanContext(workspace.id),
      objectId,
      recordId,
    );
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON, { nullable: true })
  inconnectLeadIntakeHistory(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
    @Args('before', { type: () => GraphQLJSON, nullable: true })
    before?: unknown,
  ) {
    return this.service.leadIntakeHistory(
      humanContext(workspace.id),
      objectId,
      recordId,
      before,
    );
  }

  @UseGuards(SettingsPermissionGuard(PermissionFlagType.DATA_MODEL))
  @Mutation(() => GraphQLJSON)
  publishInconnectCommercialProcess(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('expectedRevision', { type: () => String, nullable: true })
    expectedRevision: string | null,
    @Args('definition', { type: () => GraphQLJSON, nullable: true })
    definition: unknown,
  ) {
    humanContext(workspace.id);
    if (workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE) {
      throw new ForbiddenError('An active workspace is required.');
    }
    return this.settings.publish(
      workspace.id,
      objectId,
      expectedRevision ?? null,
      definition ?? null,
    );
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON, { nullable: true })
  async inconnectCommercialRecordState(
    // GraphQL supplies context directly. Reflecting Request here would make
    // the validation pipe instantiate the Node Fetch Request constructor.
    @Context() context: { req?: Request },
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
  ) {
    try {
      return await this.service.state(
        humanContext(workspace.id),
        objectId,
        recordId,
        context.req,
      );
    } catch (error) {
      return workspaceQueryRunnerGraphqlApiExceptionHandler(error as Error);
    }
  }

  @UseGuards(NoPermissionGuard)
  @Query(() => GraphQLJSON)
  async inconnectCommercialTransitionHistory(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
  ) {
    try {
      return await this.service.history(
        humanContext(workspace.id),
        objectId,
        recordId,
      );
    } catch (error) {
      return workspaceQueryRunnerGraphqlApiExceptionHandler(error as Error);
    }
  }

  @UseGuards(NoPermissionGuard)
  @Mutation(() => GraphQLJSON)
  async executeInconnectCommercialTransition(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @Args('objectId', { type: () => UUIDScalarType }) objectId: string,
    @Args('recordId', { type: () => UUIDScalarType }) recordId: string,
    @Args('input', { type: () => GraphQLJSON }) input: unknown,
  ) {
    if (workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE) {
      throw new ForbiddenError('An active workspace is required.');
    }
    try {
      return await this.service.transition(
        humanContext(workspace.id),
        objectId,
        recordId,
        input,
      );
    } catch (error) {
      return workspaceQueryRunnerGraphqlApiExceptionHandler(error as Error);
    }
  }
}
