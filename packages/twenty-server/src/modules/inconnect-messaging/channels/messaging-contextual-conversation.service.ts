import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { FieldMetadataType } from 'twenty-shared/types';
import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { DataSource, type EntityManager } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { lockMessagingChannelSettings } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { MessagingSenderDirectoryService } from 'src/modules/inconnect-messaging/channels/messaging-sender-directory.service';
import { INCONNECT_MESSAGING_MAX_PHONE_IDENTITY_FIELDS } from 'src/modules/inconnect-messaging/constants/inconnect-messaging-context.constant';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingConfigurationEntity } from 'src/modules/inconnect-messaging/entities/messaging-configuration.entity';
import { InconnectMessagingPhoneIdentityFieldEntity } from 'src/modules/inconnect-messaging/entities/phone-identity-field.entity';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { persistInconnectMessagingConversationLinkTransition } from 'src/modules/inconnect-messaging/services/inconnect-messaging-conversation-link-transition.util';
import { InconnectMessagingOutboxService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';
import {
  hasValidConfigurationShape,
  phoneColumn,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-phone-identity-resolver.service';

type RecordTarget = { objectMetadataId: string; recordId: string };

@Injectable()
export class MessagingContextualConversationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly senders: MessagingSenderDirectoryService,
    private readonly authorization: InconnectMessagingAuthorizationService,
    private readonly recordAccess: InconnectRecordAccessAuthorizationService,
    private readonly workspaceCache: WorkspaceCacheService,
    private readonly outbox: InconnectMessagingOutboxService,
  ) {}

  async listSenders(authContext: WorkspaceAuthContext, target: RecordTarget) {
    if (!(await this.authorization.canStageOutboundUpload(authContext)))
      throw new NotFoundException();
    await this.readPrimaryPhone(this.dataSource.manager, authContext, target);

    const directory = await this.senders.list(authContext);
    if (!directory.activated) throw new NotFoundException();

    return directory.senders.filter(({ canSend }) => canSend);
  }

  async resolveExisting(
    authContext: WorkspaceAuthContext,
    target: RecordTarget,
    senderId: string,
  ) {
    if (!(await this.authorization.canStageOutboundUpload(authContext)))
      throw new NotFoundException();

    const workspaceId = authContext.workspace.id;

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await manager.query('SET TRANSACTION READ ONLY');
      if (
        !(await this.senders.canSendFrom(authContext, senderId, manager, {
          lockSender: false,
        }))
      )
        throw new NotFoundException();

      const phone = await this.readPrimaryPhone(manager, authContext, target);
      const query = manager
        .createQueryBuilder(
          InconnectMessagingConversationEntity,
          'conversation',
        )
        .select('conversation.id', 'id')
        .where({
          workspaceId,
          providerConnectionId: senderId,
          externalAddressNormalized: phone,
          linkedRecordObjectMetadataId: target.objectMetadataId,
          linkedRecordId: target.recordId,
        });
      await this.authorization.applyConversationReadScope({
        authContext,
        queryBuilder: query,
        conversationAlias: 'conversation',
        operation: 'send',
      });

      // Only an exact, already-linked conversation can be opened by this lookup.
      const rows = await query.limit(2).getRawMany<{ id: string }>();
      if (rows.length !== 1) throw new NotFoundException();

      return { conversationId: rows[0].id };
    });
  }

  async open(
    authContext: WorkspaceAuthContext,
    target: RecordTarget,
    senderId: string,
    confirmLinkExisting = false,
  ) {
    if (!(await this.authorization.canStageOutboundUpload(authContext)))
      throw new NotFoundException();

    const workspaceId = authContext.workspace.id;
    const result = await this.dataSource.transaction(async (manager) => {
      await lockMessagingChannelSettings(manager, workspaceId);
      const config = await manager.findOne(
        InconnectMessagingConfigurationEntity,
        {
          where: {
            workspaceId,
            anchorObjectMetadataId: target.objectMetadataId,
          },
          lock: { mode: 'pessimistic_read' },
        },
      );
      if (config === null) throw new NotFoundException();

      const phone = await this.readPrimaryPhone(manager, authContext, target);

      if (!(await this.senders.canSendFrom(authContext, senderId, manager)))
        throw new NotFoundException();

      const repository = manager.getRepository(
        InconnectMessagingConversationEntity,
      );
      const identity = {
        workspaceId,
        providerConnectionId: senderId,
        externalAddressNormalized: phone,
      };
      const candidateId = randomUUID();
      const canLink = await this.authorization.canUseManualLinking(authContext);

      if (canLink) {
        await repository
          .createQueryBuilder()
          .insert()
          .values({ id: candidateId, ...identity })
          .orIgnore()
          .execute();
      }

      const conversation = await repository.findOne({
        where: identity,
        lock: { mode: 'pessimistic_write' },
      });
      if (conversation === null) throw new NotFoundException();
      const lockedPhone = await this.readPrimaryPhone(
        manager,
        authContext,
        target,
        true,
      );
      if (
        lockedPhone !== phone ||
        !(await this.senders.canSendFrom(authContext, senderId, manager))
      ) {
        throw new ConflictException('Messaging context has changed');
      }

      const scope = await this.authorization.buildAuthorizedConversationQuery({
        authContext,
        conversationId: conversation.id,
        operation: 'send',
        manager,
      });
      if (!(await scope.getExists())) throw new NotFoundException();

      if (
        conversation.linkedRecordObjectMetadataId !== null ||
        conversation.linkedRecordId !== null
      ) {
        if (
          conversation.linkedRecordObjectMetadataId !==
            target.objectMetadataId ||
          conversation.linkedRecordId !== target.recordId
        ) {
          throw new ConflictException(
            'The existing conversation requires review in Messaging',
          );
        }

        return { conversationId: conversation.id, event: null };
      }

      if (!(await this.authorization.canUseManualLinking(authContext)))
        throw new NotFoundException();
      if (conversation.id !== candidateId && !confirmLinkExisting)
        return { requiresLinkConfirmation: true } as const;
      const event = await persistInconnectMessagingConversationLinkTransition({
        manager,
        conversation,
        ...target,
        humanScope: await this.authorization.authorizedConversationSql(
          {
            authContext,
            conversationId: conversation.id,
            operation: 'send',
            manager,
          },
          4,
        ),
      });

      return { conversationId: conversation.id, event };
    });

    if ('requiresLinkConfirmation' in result)
      return { requiresLinkConfirmation: true } as const;
    if (result.event !== null)
      await this.outbox.requestPublication(result.event);

    return { conversationId: result.conversationId };
  }

  private async readPrimaryPhone(
    manager: EntityManager,
    authContext: WorkspaceAuthContext,
    target: RecordTarget,
    lock = false,
  ) {
    const { id: workspaceId, databaseSchema } = authContext.workspace;
    const { objectMetadataId, recordId } = target;
    if (!databaseSchema) throw new NotFoundException();

    const config = await manager.findOne(
      InconnectMessagingConfigurationEntity,
      {
        where: { workspaceId, anchorObjectMetadataId: objectMetadataId },
      },
    );
    if (config === null) throw new NotFoundException();

    const configured = await manager.find(
      InconnectMessagingPhoneIdentityFieldEntity,
      {
        where: { workspaceId, objectMetadataId },
        order: { ordinal: 'ASC' },
      },
    );
    if (
      configured.length > INCONNECT_MESSAGING_MAX_PHONE_IDENTITY_FIELDS ||
      !hasValidConfigurationShape({
        configuredFields: configured,
        workspaceId,
        objectMetadataId,
      })
    ) {
      throw new NotFoundException();
    }

    const primaryId = configured.find(
      ({ role }) => role === 'PRIMARY',
    )?.fieldMetadataId;
    if (primaryId === undefined) throw new NotFoundException();

    const [field, readable, { flatObjectMetadataMaps }] = await Promise.all([
      manager.findOneBy(FieldMetadataEntity, {
        id: primaryId,
        workspaceId,
        objectMetadataId,
        isActive: true,
        type: FieldMetadataType.PHONES,
      }),
      this.authorization.filterReadableFieldMetadataIds({
        authContext,
        objectMetadataId,
        fieldMetadataIds: [primaryId],
      }),
      this.workspaceCache.getOrRecompute(workspaceId, [
        'flatObjectMetadataMaps',
      ]),
    ]);
    const universalIdentifier =
      flatObjectMetadataMaps.universalIdentifierById[objectMetadataId];
    const object = universalIdentifier
      ? flatObjectMetadataMaps.byUniversalIdentifier[universalIdentifier]
      : undefined;
    if (
      field === null ||
      !readable?.has(primaryId) ||
      object?.id !== objectMetadataId ||
      object.workspaceId !== workspaceId
    ) {
      throw new NotFoundException();
    }

    const alias = 'messaging_context_record';
    const column = (property: Parameters<typeof phoneColumn>[1]) =>
      `"${alias}".${escapeIdentifier(phoneColumn(field, property))}`;
    const query = manager
      .createQueryBuilder()
      .select(column('primaryPhoneNumber'), 'number')
      .addSelect(column('primaryPhoneCallingCode'), 'callingCode')
      .from(`${databaseSchema}.${computeObjectTargetTable(object)}`, alias)
      .where(`"${alias}"."id" = :recordId AND "${alias}"."deletedAt" IS NULL`, {
        recordId,
      });
    if (lock) query.setLock('pessimistic_read');

    const scope = await this.recordAccess.applyReadScopeToQueryBuilder({
      queryBuilder: query,
      tableAlias: alias,
      workspaceId,
      objectMetadataId,
      authContext,
    });
    const row =
      scope.kind === 'denied'
        ? undefined
        : await query.getRawOne<{
            number: string | null;
            callingCode: string | null;
          }>();

    if (row === undefined) throw new NotFoundException();

    const phone =
      row.number &&
      normalizePhoneIdentity(
        row.number.startsWith('+')
          ? row.number
          : `${row.callingCode ?? ''}${row.number}`,
      );
    if (!phone)
      throw new UnprocessableEntityException(
        'The record has no valid primary WhatsApp number',
      );

    return phone;
  }
}
