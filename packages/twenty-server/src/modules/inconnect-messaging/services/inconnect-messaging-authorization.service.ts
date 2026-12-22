import { Injectable } from '@nestjs/common';

import { PermissionFlagType } from 'twenty-shared/constants';
import { type ObjectsPermissions } from 'twenty-shared/types';
import {
  DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';

import { isUserAuthContext } from 'src/engine/core-modules/auth/guards/is-user-auth-context.guard';
import {
  type UserWorkspaceAuthContext,
  type WorkspaceAuthContext,
} from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { isLeadIdentityStorageInstalled } from 'src/engine/core-modules/inconnect-lead-intake/lead-identity-store';
import { linkedIntakeIdentityGuardSql } from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-review';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { type RolePermissionConfig } from 'src/engine/twenty-orm/types/role-permission-config';
import { getObjectsPermissionsFromRolePermissionConfig } from 'src/engine/twenty-orm/utils/get-objects-permissions-from-role-permission-config.util';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { messagingChannelScope } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingConfigurationEntity } from 'src/modules/inconnect-messaging/entities/messaging-configuration.entity';

type MessagingOperation = 'read' | 'send' | 'triage';

type HumanAuthorization = {
  authContext: UserWorkspaceAuthContext;
  rolePermissionConfig: RolePermissionConfig;
  objectsPermissions: ObjectsPermissions;
};

type ConversationScopeQueryBuilder = Pick<
  SelectQueryBuilder<InconnectMessagingConversationEntity>,
  'andWhere'
>;

@Injectable()
export class InconnectMessagingAuthorizationService {
  constructor(
    @InjectWorkspaceScopedRepository(InconnectMessagingConversationEntity)
    private readonly conversationRepository: WorkspaceScopedRepository<InconnectMessagingConversationEntity>,
    @InjectWorkspaceScopedRepository(InconnectMessagingConfigurationEntity)
    private readonly configurationRepository: WorkspaceScopedRepository<InconnectMessagingConfigurationEntity>,
    private readonly permissionsService: PermissionsService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly recordAccessAuthorizationService: InconnectRecordAccessAuthorizationService,
    private readonly dataSource: DataSource,
  ) {}

  async findAuthorizedConversation({
    authContext,
    conversationId,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<InconnectMessagingConversationEntity | null> {
    return this.findConversationAuthorizedForOperation({
      authContext,
      conversationId,
      operation: 'read',
    });
  }

  async canReadConversation(args: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<boolean> {
    return Boolean(await this.findAuthorizedConversation(args));
  }

  async canAccessMessaging(
    authContext: WorkspaceAuthContext,
  ): Promise<boolean> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      (await this.hasPermissionFlags(authorization, [
        PermissionFlagType.INCONNECT_MESSAGING,
      ]))
    );
  }

  async canStageOutboundUpload(
    authContext: WorkspaceAuthContext,
  ): Promise<boolean> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      (await this.hasPermissionFlags(authorization, [
        PermissionFlagType.INCONNECT_MESSAGING,
        PermissionFlagType.SEND_INCONNECT_MESSAGING,
      ]))
    );
  }

  async canSendConversation({
    authContext,
    conversationId,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<boolean> {
    return Boolean(
      await this.findAuthorizedConversationForSend({
        authContext,
        conversationId,
      }),
    );
  }

  async findAuthorizedConversationForSend({
    authContext,
    conversationId,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<InconnectMessagingConversationEntity | null> {
    return this.findConversationAuthorizedForOperation({
      authContext,
      conversationId,
      operation: 'send',
    });
  }

  async canTriageConversation({
    authContext,
    conversationId,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<boolean> {
    return Boolean(
      await this.findConversationAuthorizedForTriage({
        authContext,
        conversationId,
      }),
    );
  }

  async canUseManualLinking(
    authContext: WorkspaceAuthContext,
  ): Promise<boolean> {
    return Boolean(await this.resolveManualLinkingAuthorization(authContext));
  }

  async findConversationAuthorizedForTriage({
    authContext,
    conversationId,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
  }): Promise<InconnectMessagingConversationEntity | null> {
    return this.findConversationAuthorizedForOperation({
      authContext,
      conversationId,
      operation: 'triage',
    });
  }

  async canManuallyLinkConversation({
    authContext,
    conversation,
  }: {
    authContext: WorkspaceAuthContext;
    conversation: InconnectMessagingConversationEntity;
  }): Promise<boolean> {
    return (
      conversation.workspaceId === authContext.workspace.id &&
      (await this.canUseManualLinking(authContext)) &&
      (await this.canReadConversation({
        authContext,
        conversationId: conversation.id,
      }))
    );
  }

  async canReadObjectRecords({
    authContext,
    objectMetadataId,
  }: {
    authContext: WorkspaceAuthContext;
    objectMetadataId: string;
  }): Promise<boolean> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      this.hasStandardObjectReadPermission({
        authorization,
        objectMetadataId,
      })
    );
  }

  async canManageMessaging(
    authContext: WorkspaceAuthContext,
  ): Promise<boolean> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      this.hasPermissionFlags(authorization, [
        PermissionFlagType.MANAGE_INCONNECT_MESSAGING,
      ])
    );
  }

  async canReadMessagingCosts(authContext: WorkspaceAuthContext) {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      this.hasPermissionFlags(authorization, [
        PermissionFlagType.VIEW_INCONNECT_MESSAGING_COSTS,
      ])
    );
  }

  async canManageMessagingPricing(authContext: WorkspaceAuthContext) {
    const authorization = await this.resolveHumanAuthorization(authContext);

    return (
      authorization !== null &&
      this.hasPermissionFlags(authorization, [
        PermissionFlagType.MANAGE_INCONNECT_MESSAGING_PRICING,
      ])
    );
  }

  async filterReadableFieldMetadataIds({
    authContext,
    objectMetadataId,
    fieldMetadataIds,
  }: {
    authContext: WorkspaceAuthContext;
    objectMetadataId: string;
    fieldMetadataIds: string[];
  }): Promise<Set<string> | null> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    if (
      authorization === null ||
      !this.hasStandardObjectReadPermission({
        authorization,
        objectMetadataId,
      })
    ) {
      return null;
    }

    const restrictedFields =
      authorization.objectsPermissions[objectMetadataId]?.restrictedFields ??
      {};

    return new Set(
      fieldMetadataIds.filter(
        (fieldMetadataId) =>
          restrictedFields[fieldMetadataId]?.canRead !== false,
      ),
    );
  }

  async linkedActivityReadScope(
    authContext: UserWorkspaceAuthContext,
    objectMetadataId: string,
    conversationAlias: string,
  ) {
    const authorization = await this.resolveHumanAuthorization(authContext);

    if (
      authorization === null ||
      !(await this.hasPermissionFlags(authorization, [
        PermissionFlagType.INCONNECT_MESSAGING,
      ]))
    ) {
      return { state: 'denied' } as const;
    }

    const workspaceId = authContext.workspace.id;
    const configuration = await this.configurationRepository.findOne(
      workspaceId,
      { where: {} },
    );

    if (configuration?.anchorObjectMetadataId !== objectMetadataId) {
      return { state: 'unavailable' } as const;
    }

    const linkedScope = await this.buildLinkedConversationReadScope(
      authorization,
      objectMetadataId,
      conversationAlias,
    );

    if (!linkedScope) return { state: 'denied' } as const;

    return {
      state: 'available',
      sql: `${escapeIdentifier(conversationAlias)}."workspaceId" = :activityMessagingWorkspaceId AND ${linkedScope.sql} AND ${this.channelScope(conversationAlias, 'read')}`,
      parameters: {
        ...linkedScope.parameters,
        activityMessagingWorkspaceId: workspaceId,
        inconnectMessagingMemberId: authContext.workspaceMemberId,
      },
    } as const;
  }

  async applyConversationReadScope(args: {
    authContext: WorkspaceAuthContext;
    queryBuilder: ConversationScopeQueryBuilder;
    conversationAlias: string;
    operation?: MessagingOperation;
  }): Promise<void> {
    await this.applyConversationScope(args, false);
  }

  // The review query returns only event identifiers, dates and reason. This
  // does not grant access to the Conversation or Message content. For linked
  // cases it still intersects channel triage, object and record read authority.
  async applyLeadIntakeReviewReadScope(args: {
    authContext: WorkspaceAuthContext;
    queryBuilder: ConversationScopeQueryBuilder;
    conversationAlias: string;
  }): Promise<void> {
    await this.applyConversationScope({ ...args, operation: 'triage' }, true);
  }

  private async applyConversationScope(
    {
      authContext,
      queryBuilder,
      conversationAlias,
      operation = 'read',
    }: {
      authContext: WorkspaceAuthContext;
      queryBuilder: ConversationScopeQueryBuilder;
      conversationAlias: string;
      operation?: MessagingOperation;
    },
    reviewMetadataOnly: boolean,
  ): Promise<void> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    const requiredFlags = [PermissionFlagType.INCONNECT_MESSAGING];

    if (operation === 'send')
      requiredFlags.push(PermissionFlagType.SEND_INCONNECT_MESSAGING);
    if (operation === 'triage')
      requiredFlags.push(PermissionFlagType.TRIAGE_INCONNECT_MESSAGING);

    if (
      authorization === null ||
      !(await this.hasPermissionFlags(authorization, requiredFlags))
    ) {
      queryBuilder.andWhere('1 = 0');

      return;
    }

    const workspaceParameterName = 'inconnectMessagingWorkspaceId';

    queryBuilder.andWhere(
      `${escapeIdentifier(conversationAlias)}."workspaceId" = :${workspaceParameterName}`,
      { [workspaceParameterName]: authContext.workspace.id },
    );

    queryBuilder.andWhere(this.channelScope(conversationAlias, operation), {
      inconnectMessagingMemberId: authorization.authContext.workspaceMemberId,
    });

    const visibilityConditions: string[] = [];
    const parameters: Record<string, unknown> = {};

    if (
      await this.hasPermissionFlags(authorization, [
        PermissionFlagType.TRIAGE_INCONNECT_MESSAGING,
      ])
    ) {
      visibilityConditions.push(
        `(${escapeIdentifier(
          conversationAlias,
        )}."linkedRecordObjectMetadataId" IS NULL AND ${escapeIdentifier(
          conversationAlias,
        )}."linkedRecordId" IS NULL)`,
      );
    }

    const configuration = await this.getConfiguration(authContext.workspace.id);

    const linkedScope =
      configuration && (operation !== 'triage' || reviewMetadataOnly)
        ? await this.buildLinkedConversationReadScope(
            authorization,
            configuration.anchorObjectMetadataId,
            conversationAlias,
            operation === 'send' ? 'send' : 'read',
            reviewMetadataOnly,
          )
        : null;

    if (linkedScope) {
      visibilityConditions.push(linkedScope.sql);
      Object.assign(parameters, linkedScope.parameters);
    }

    if (visibilityConditions.length === 0) {
      queryBuilder.andWhere('1 = 0');

      return;
    }

    queryBuilder.andWhere(`(${visibilityConditions.join(' OR ')})`, parameters);
  }

  private async buildLinkedConversationReadScope(
    authorization: HumanAuthorization,
    objectMetadataId: string,
    conversationAlias: string,
    operation: 'read' | 'send' = 'read',
    reviewMetadataOnly = false,
  ) {
    if (
      !this.hasStandardObjectReadPermission({ authorization, objectMetadataId })
    )
      return null;

    const { authContext } = authorization;
    const condition =
      await this.recordAccessAuthorizationService.buildAuthorizedRecordExistsCondition(
        {
          workspaceId: authContext.workspace.id,
          objectMetadataId,
          authContext,
          recordIdReference: {
            tableAlias: conversationAlias,
            columnName: 'linkedRecordId',
          },
        },
      );

    if (condition.scope.kind === 'denied') return null;

    const identityInstalled =
      !reviewMetadataOnly &&
      (await isLeadIdentityStorageInstalled(this.dataSource.manager));
    const identityGuard = identityInstalled
      ? ` AND (${linkedIntakeIdentityGuardSql(conversationAlias, operation)})`
      : '';

    return {
      sql: `(${escapeIdentifier(conversationAlias)}."linkedRecordObjectMetadataId" = :inconnectMessagingAnchorObjectMetadataId AND ${condition.sql}${identityGuard})`,
      parameters: {
        ...condition.parameters,
        inconnectMessagingAnchorObjectMetadataId: objectMetadataId,
      },
    };
  }

  async buildAuthorizedConversationQuery({
    authContext,
    conversationId,
    operation = 'read',
    manager,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
    operation?: MessagingOperation;
    manager?: EntityManager;
  }) {
    const queryBuilder = manager
      ? manager.createQueryBuilder(
          InconnectMessagingConversationEntity,
          'conversation',
        )
      : this.conversationRepository.createQueryBuilder('conversation');

    queryBuilder.where('conversation.id = :scopedConversationId', {
      scopedConversationId: conversationId,
    });
    await this.applyConversationReadScope({
      authContext,
      queryBuilder,
      conversationAlias: 'conversation',
      operation,
    });

    return queryBuilder;
  }

  async authorizedConversationSql(
    context: Parameters<
      InconnectMessagingAuthorizationService['buildAuthorizedConversationQuery']
    >[0],
    parameterOffset: number,
  ) {
    const query = await this.buildAuthorizedConversationQuery(context);
    const [sql, parameters] = query.select('1').getQueryAndParameters();

    return {
      sql: sql.replace(
        /\$(\d+)/g,
        (_, position: string) => `$${Number(position) + parameterOffset}`,
      ),
      parameters,
    };
  }

  private async findConversationAuthorizedForOperation({
    authContext,
    conversationId,
    operation,
  }: {
    authContext: WorkspaceAuthContext;
    conversationId: string;
    operation: MessagingOperation;
  }): Promise<InconnectMessagingConversationEntity | null> {
    const query = await this.buildAuthorizedConversationQuery({
      authContext,
      conversationId,
      operation,
    });

    return query.getOne();
  }

  private channelScope(
    conversationAlias: string,
    operation: MessagingOperation,
  ) {
    const alias = escapeIdentifier(conversationAlias);

    return messagingChannelScope({
      workspace: `${alias}."workspaceId"`,
      connection: `${alias}."providerConnectionId"`,
      member: ':inconnectMessagingMemberId',
      operation: operation === 'send' ? 'outbound' : 'read',
    });
  }

  private async resolveHumanAuthorization(
    authContext: WorkspaceAuthContext,
  ): Promise<HumanAuthorization | null> {
    if (
      !isUserAuthContext(authContext) ||
      authContext.application !== undefined ||
      authContext.workspaceMember.id !== authContext.workspaceMemberId ||
      !(await this.recordAccessAuthorizationService.isAuthenticatedWorkspaceMemberValid(
        {
          workspaceId: authContext.workspace.id,
          authContext,
        },
      ))
    ) {
      return null;
    }

    try {
      const { userWorkspaceRoleMap, apiKeyRoleMap, rolesPermissions } =
        await this.workspaceCacheService.getOrRecompute(
          authContext.workspace.id,
          ['userWorkspaceRoleMap', 'apiKeyRoleMap', 'rolesPermissions'],
        );
      const rolePermissionConfig = resolveRolePermissionConfig({
        authContext,
        userWorkspaceRoleMap,
        apiKeyRoleMap,
      });

      if (
        rolePermissionConfig === null ||
        'shouldBypassPermissionChecks' in rolePermissionConfig
      ) {
        return null;
      }

      return {
        authContext,
        rolePermissionConfig,
        objectsPermissions: getObjectsPermissionsFromRolePermissionConfig({
          rolesPermissions,
          rolePermissionConfig,
        }),
      };
    } catch {
      return null;
    }
  }

  private async resolveManualLinkingAuthorization(
    authContext: WorkspaceAuthContext,
  ): Promise<HumanAuthorization | null> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    if (
      authorization === null ||
      !(await this.hasPermissionFlags(authorization, [
        PermissionFlagType.INCONNECT_MESSAGING,
        PermissionFlagType.TRIAGE_INCONNECT_MESSAGING,
      ]))
    ) {
      return null;
    }

    return authorization;
  }

  private async hasPermissionFlags(
    authorization: HumanAuthorization,
    permissionFlags: PermissionFlagType[],
  ): Promise<boolean> {
    const results = await Promise.all(
      permissionFlags.map((permissionFlag) =>
        this.permissionsService.checkRolesPermissions(
          authorization.rolePermissionConfig,
          authorization.authContext.workspace.id,
          permissionFlag,
        ),
      ),
    );

    return results.every(Boolean);
  }

  private hasStandardObjectReadPermission({
    authorization,
    objectMetadataId,
  }: {
    authorization: HumanAuthorization;
    objectMetadataId: string;
  }): boolean {
    return (
      authorization.objectsPermissions[objectMetadataId]
        ?.canReadObjectRecords === true
    );
  }

  private async getConfiguration(
    workspaceId: string,
  ): Promise<InconnectMessagingConfigurationEntity | null> {
    try {
      return await this.configurationRepository.findOne(workspaceId, {
        where: {},
      });
    } catch {
      return null;
    }
  }
}
