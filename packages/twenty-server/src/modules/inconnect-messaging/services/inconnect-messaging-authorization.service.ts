import { Injectable } from '@nestjs/common';

import { PermissionFlagType } from 'twenty-shared/constants';
import { type ObjectsPermissions } from 'twenty-shared/types';
import { type SelectQueryBuilder } from 'typeorm';

import { isUserAuthContext } from 'src/engine/core-modules/auth/guards/is-user-auth-context.guard';
import {
  type UserWorkspaceAuthContext,
  type WorkspaceAuthContext,
} from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { type RolePermissionConfig } from 'src/engine/twenty-orm/types/role-permission-config';
import { getObjectsPermissionsFromRolePermissionConfig } from 'src/engine/twenty-orm/utils/get-objects-permissions-from-role-permission-config.util';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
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
    if (conversation.workspaceId !== authContext.workspace.id) {
      return false;
    }

    const authorization =
      await this.resolveManualLinkingAuthorization(authContext);

    if (authorization === null) {
      return false;
    }

    if (
      conversation.linkedRecordObjectMetadataId === null &&
      conversation.linkedRecordId === null
    ) {
      return true;
    }

    if (
      conversation.linkedRecordObjectMetadataId === null ||
      conversation.linkedRecordId === null
    ) {
      return false;
    }

    const configuration = await this.getConfiguration(authContext.workspace.id);

    if (
      configuration === null ||
      conversation.linkedRecordObjectMetadataId !==
        configuration.anchorObjectMetadataId ||
      !this.hasStandardObjectReadPermission({
        authorization,
        objectMetadataId: configuration.anchorObjectMetadataId,
      })
    ) {
      return false;
    }

    return this.recordAccessAuthorizationService.isRecordReadable({
      workspaceId: authContext.workspace.id,
      objectMetadataId: configuration.anchorObjectMetadataId,
      recordId: conversation.linkedRecordId,
      authContext,
    });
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
      sql: `${escapeIdentifier(conversationAlias)}."workspaceId" = :activityMessagingWorkspaceId AND ${linkedScope.sql}`,
      parameters: {
        ...linkedScope.parameters,
        activityMessagingWorkspaceId: workspaceId,
      },
    } as const;
  }

  async applyConversationReadScope({
    authContext,
    queryBuilder,
    conversationAlias,
  }: {
    authContext: WorkspaceAuthContext;
    queryBuilder: ConversationScopeQueryBuilder;
    conversationAlias: string;
  }): Promise<void> {
    const authorization = await this.resolveHumanAuthorization(authContext);

    if (
      authorization === null ||
      !(await this.hasPermissionFlags(authorization, [
        PermissionFlagType.INCONNECT_MESSAGING,
      ]))
    ) {
      queryBuilder.andWhere('1 = 0');

      return;
    }

    const workspaceParameterName = 'inconnectMessagingWorkspaceId';

    queryBuilder.andWhere(
      `${escapeIdentifier(conversationAlias)}."workspaceId" = :${workspaceParameterName}`,
      { [workspaceParameterName]: authContext.workspace.id },
    );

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

    const linkedScope = configuration
      ? await this.buildLinkedConversationReadScope(
          authorization,
          configuration.anchorObjectMetadataId,
          conversationAlias,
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

    return {
      sql: `(${escapeIdentifier(conversationAlias)}."linkedRecordObjectMetadataId" = :inconnectMessagingAnchorObjectMetadataId AND ${condition.sql})`,
      parameters: {
        ...condition.parameters,
        inconnectMessagingAnchorObjectMetadataId: objectMetadataId,
      },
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
    const authorization = await this.resolveHumanAuthorization(authContext);

    if (authorization === null) {
      return null;
    }

    const requiredFlags = [PermissionFlagType.INCONNECT_MESSAGING];

    if (operation === 'send') {
      requiredFlags.push(PermissionFlagType.SEND_INCONNECT_MESSAGING);
    }

    if (operation === 'triage') {
      requiredFlags.push(PermissionFlagType.TRIAGE_INCONNECT_MESSAGING);
    }

    if (!(await this.hasPermissionFlags(authorization, requiredFlags))) {
      return null;
    }

    const conversation = await this.conversationRepository.findOne(
      authContext.workspace.id,
      {
        where: {
          id: conversationId,
        },
      },
    );

    if (
      !conversation ||
      conversation.workspaceId !== authContext.workspace.id
    ) {
      return null;
    }

    const isUnassigned =
      conversation.linkedRecordObjectMetadataId === null &&
      conversation.linkedRecordId === null;

    if (isUnassigned) {
      if (operation === 'triage') {
        return conversation;
      }

      return (await this.hasPermissionFlags(authorization, [
        PermissionFlagType.TRIAGE_INCONNECT_MESSAGING,
      ]))
        ? conversation
        : null;
    }

    if (
      conversation.linkedRecordObjectMetadataId === null ||
      conversation.linkedRecordId === null ||
      operation === 'triage'
    ) {
      return null;
    }

    const configuration = await this.getConfiguration(authContext.workspace.id);

    if (
      !configuration ||
      conversation.linkedRecordObjectMetadataId !==
        configuration.anchorObjectMetadataId ||
      !this.hasStandardObjectReadPermission({
        authorization,
        objectMetadataId: configuration.anchorObjectMetadataId,
      })
    ) {
      return null;
    }

    return (await this.recordAccessAuthorizationService.isRecordReadable({
      workspaceId: authContext.workspace.id,
      objectMetadataId: configuration.anchorObjectMetadataId,
      recordId: conversation.linkedRecordId,
      authContext,
    }))
      ? conversation
      : null;
  }

  private async resolveHumanAuthorization(
    authContext: WorkspaceAuthContext,
  ): Promise<HumanAuthorization | null> {
    if (
      !isUserAuthContext(authContext) ||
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
