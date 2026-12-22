import { Injectable } from '@nestjs/common';

import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { DataSource, QueryFailedError } from 'typeorm';

import { POSTGRESQL_ERROR_CODES } from 'src/engine/api/graphql/workspace-query-runner/constants/postgres-error-codes.constants';
import { type InternalCreateWriteReceipt } from 'src/engine/api/common/types/internal-create-write-receipt.type';
import {
  InconnectRecordAccessException,
  InconnectRecordAccessExceptionCode,
} from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.exception';
import { GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { TwentyORMExceptionCode } from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import {
  lockInconnectPhoneIdentity,
  parseInconnectPhoneIdentity,
} from 'src/engine/utils/inconnect-phone-identity.util';
import {
  readInstalledLeadIdentityConfiguration,
  lockLeadIdentityTable,
  resolveLeadIdentity,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-identity-store';
import { type LeadIntakeEventIdentity } from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-event';
import {
  linkedIntakeIdentityGuardSql,
  recordWhatsAppIntakeReview,
  resolveWhatsAppIntakeReview,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-review';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingConfigurationEntity } from 'src/modules/inconnect-messaging/entities/messaging-configuration.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingAutoCreateAuthorityException } from 'src/modules/inconnect-messaging/exceptions/inconnect-messaging-auto-create-authority.exception';
import {
  type InconnectMessagingAutoCreateAuthority,
  InconnectMessagingAutoCreateAuthorityService,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-authority.service';
import { InconnectMessagingAutomationRecordCreateService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-record-create.service';
import { persistInconnectMessagingConversationLinkTransition } from 'src/modules/inconnect-messaging/services/inconnect-messaging-conversation-link-transition.util';
import { type InconnectMessagingOutboxPublicationRequest } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';
import { InconnectMessagingBackgroundPhoneIdentityResolverService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-phone-identity-resolver.service';
import { INCONNECT_MESSAGING_BACKGROUND_PHONE_IDENTITY_ACTOR } from 'src/modules/inconnect-messaging/types/inconnect-messaging-domain.type';

type InconnectMessagingInboundAutoLinkState =
  | 'ALREADY_LINKED'
  | 'DISABLED'
  | 'INVALID'
  | 'AMBIGUOUS'
  | 'LINKED_EXISTING'
  | 'CREATED_AND_LINKED'
  | 'NO_MATCH_AUTO_CREATE_DISABLED'
  | 'NO_MATCH_NOT_READY'
  | 'SOFT_DELETED_UNIQUE_CONFLICT';

export type InconnectMessagingInboundAutoLinkResult = {
  state: InconnectMessagingInboundAutoLinkState;
  publicationRequest: InconnectMessagingOutboxPublicationRequest | null;
};

type AutoLinkAttemptMode = 'CREATE_ON_NO_MATCH' | 'RESOLVE_AFTER_UNIQUE_RACE';

class InconnectMessagingAutoCreateUniqueRaceError extends Error {
  constructor() {
    super('Messaging auto-create encountered a physical uniqueness race');
    this.name = 'InconnectMessagingAutoCreateUniqueRaceError';
  }
}

const isPhysicalUniqueViolation = (error: unknown): boolean => {
  if (error instanceof QueryFailedError) {
    return (
      (error.driverError as { code?: string } | undefined)?.code ===
        POSTGRESQL_ERROR_CODES.UNIQUE_VIOLATION ||
      (error as QueryFailedError & { code?: string }).code ===
        POSTGRESQL_ERROR_CODES.UNIQUE_VIOLATION
    );
  }

  return (
    error instanceof Error &&
    'code' in error &&
    ((error as Error & { code?: string }).code ===
      POSTGRESQL_ERROR_CODES.UNIQUE_VIOLATION ||
      (error as Error & { code?: string }).code ===
        TwentyORMExceptionCode.DUPLICATE_ENTRY_DETECTED)
  );
};

const hasCompleteLinkedTuple = (
  conversation: Pick<
    InconnectMessagingConversationEntity,
    'linkedRecordObjectMetadataId' | 'linkedRecordId'
  >,
): boolean =>
  conversation.linkedRecordObjectMetadataId !== null &&
  conversation.linkedRecordId !== null;

const hasPartialLinkedTuple = (
  conversation: Pick<
    InconnectMessagingConversationEntity,
    'linkedRecordObjectMetadataId' | 'linkedRecordId'
  >,
): boolean =>
  (conversation.linkedRecordObjectMetadataId === null) !==
  (conversation.linkedRecordId === null);

@Injectable()
export class InconnectMessagingInboundAutoLinkService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly globalWorkspaceOrmManager: GlobalWorkspaceOrmManager,
    private readonly coreQueryBuilderService: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly backgroundPhoneIdentityResolverService: InconnectMessagingBackgroundPhoneIdentityResolverService,
    private readonly autoCreateAuthorityService: InconnectMessagingAutoCreateAuthorityService,
    private readonly automationRecordCreateService: InconnectMessagingAutomationRecordCreateService,
  ) {}

  async attemptForInboundMessage({
    workspaceId,
    messageId,
  }: {
    workspaceId: string;
    messageId: string;
  }): Promise<InconnectMessagingInboundAutoLinkResult> {
    const message = await this.dataSource
      .getRepository(InconnectMessagingMessageEntity)
      .findOne({
        select: { conversationId: true },
        where: {
          id: messageId,
          workspaceId,
          direction: 'INBOUND',
        },
      });

    if (message === null) {
      return { state: 'INVALID', publicationRequest: null };
    }

    const conversation = await this.dataSource
      .getRepository(InconnectMessagingConversationEntity)
      .findOne({
        select: {
          id: true,
          workspaceId: true,
          externalAddressNormalized: true,
          linkedRecordObjectMetadataId: true,
          linkedRecordId: true,
        },
        where: { id: message.conversationId, workspaceId },
      });

    if (conversation === null) {
      return { state: 'INVALID', publicationRequest: null };
    }

    this.assertValidLinkedTuple(conversation);

    const linkedAnchorId = conversation.linkedRecordObjectMetadataId;
    // Previously linked Conversations only need a new check if the publisher
    // installed the shared identity authority for their exact CRM anchor.
    const linkedIdentity = linkedAnchorId
      ? await readInstalledLeadIdentityConfiguration(
          this.dataSource.manager,
          workspaceId,
          linkedAnchorId,
        )
      : null;
    if (hasCompleteLinkedTuple(conversation) && !linkedIdentity) {
      return { state: 'ALREADY_LINKED', publicationRequest: null };
    }

    const canonicalPhoneIdentity = normalizePhoneIdentity(
      conversation.externalAddressNormalized,
    );

    if (canonicalPhoneIdentity === null) {
      return { state: 'INVALID', publicationRequest: null };
    }

    const configuration = await this.dataSource
      .getRepository(InconnectMessagingConfigurationEntity)
      .findOne({
        select: { anchorObjectMetadataId: true },
        where: { workspaceId },
      });

    const anchorObjectMetadataId =
      linkedIdentity?.objectMetadataId ?? configuration?.anchorObjectMetadataId;
    if (!anchorObjectMetadataId) {
      return { state: 'DISABLED', publicationRequest: null };
    }

    const attemptInput = {
      workspaceId,
      messageId,
      conversationId: conversation.id,
      canonicalPhoneIdentity,
      advisoryAnchorObjectMetadataId: anchorObjectMetadataId,
    };

    try {
      return await this.executeTransactionalAttempt({
        ...attemptInput,
        mode: 'CREATE_ON_NO_MATCH',
      });
    } catch (error) {
      if (!(error instanceof InconnectMessagingAutoCreateUniqueRaceError)) {
        throw error;
      }

      return this.executeTransactionalAttempt({
        ...attemptInput,
        mode: 'RESOLVE_AFTER_UNIQUE_RACE',
      });
    }
  }

  private async executeTransactionalAttempt({
    workspaceId,
    messageId,
    conversationId,
    canonicalPhoneIdentity,
    advisoryAnchorObjectMetadataId,
    mode,
  }: {
    workspaceId: string;
    messageId: string;
    conversationId: string;
    canonicalPhoneIdentity: string;
    advisoryAnchorObjectMetadataId: string;
    mode: AutoLinkAttemptMode;
  }): Promise<InconnectMessagingInboundAutoLinkResult> {
    const workspaceDataSource =
      await this.globalWorkspaceOrmManager.getGlobalWorkspaceDataSource();
    const queryRunner = workspaceDataSource.createQueryRunner();
    const originalManager = queryRunner.manager;

    await queryRunner.connect();
    await queryRunner.startTransaction('READ COMMITTED');

    try {
      const result = await this.executeWithinTransaction({
        queryRunner,
        workspaceId,
        messageId,
        conversationId,
        canonicalPhoneIdentity,
        advisoryAnchorObjectMetadataId,
        mode,
      });

      if (queryRunner.manager !== originalManager) {
        throw new Error(
          'Messaging inbound auto-link replaced the original WorkspaceEntityManager',
        );
      }

      await queryRunner.commitTransaction();

      return result;
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }

      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async executeWithinTransaction({
    queryRunner,
    workspaceId,
    messageId,
    conversationId,
    canonicalPhoneIdentity,
    advisoryAnchorObjectMetadataId,
    mode,
  }: {
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
    messageId: string;
    conversationId: string;
    canonicalPhoneIdentity: string;
    advisoryAnchorObjectMetadataId: string;
    mode: AutoLinkAttemptMode;
  }): Promise<InconnectMessagingInboundAutoLinkResult> {
    await lockInconnectPhoneIdentity(
      queryRunner,
      workspaceId,
      advisoryAnchorObjectMetadataId,
      canonicalPhoneIdentity,
    );

    const lockedConversation = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: InconnectMessagingConversationEntity,
        alias: 'conversation',
      })
      .setLock('pessimistic_write')
      .where('conversation.id = :conversationId', { conversationId })
      .andWhere('conversation.workspaceId = :workspaceId', { workspaceId })
      .getOne();

    if (lockedConversation === null) {
      return { state: 'INVALID', publicationRequest: null };
    }

    this.assertValidLinkedTuple(lockedConversation);

    if (
      hasCompleteLinkedTuple(lockedConversation) &&
      lockedConversation.linkedRecordObjectMetadataId
    ) {
      const config = await readInstalledLeadIdentityConfiguration(
        queryRunner,
        workspaceId,
        lockedConversation.linkedRecordObjectMetadataId,
      );
      if (config) {
        // The conversation lock and shared identity table lock serialize
        // the review with a concurrent phone update or attempted link.
        await lockLeadIdentityTable(queryRunner, config);
        const rows: { allowed: boolean }[] = await queryRunner.query(
          `SELECT (${linkedIntakeIdentityGuardSql('conversation')}) AS allowed
           FROM "core"."inconnectMessagingConversation" conversation
           WHERE conversation."workspaceId"=$1 AND conversation.id=$2`,
          [workspaceId, conversationId],
        );
        if (rows.length !== 1 || typeof rows[0].allowed !== 'boolean')
          throw new Error('LINKED_INTAKE_IDENTITY_UNAVAILABLE');
        if (!rows[0].allowed) {
          await recordWhatsAppIntakeReview(
            queryRunner,
            {
              workspaceId,
              objectMetadataId: config.objectMetadataId,
              messageId,
              conversationId,
            },
            'LINKED_IDENTITY_REVIEW',
          );
          return { state: 'AMBIGUOUS', publicationRequest: null };
        }
      }
      return { state: 'ALREADY_LINKED', publicationRequest: null };
    }

    const lockedCanonicalPhoneIdentity = normalizePhoneIdentity(
      lockedConversation.externalAddressNormalized,
    );

    if (lockedCanonicalPhoneIdentity === null) {
      return { state: 'INVALID', publicationRequest: null };
    }

    if (lockedCanonicalPhoneIdentity !== canonicalPhoneIdentity) {
      return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
    }

    const currentConfiguration = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: InconnectMessagingConfigurationEntity,
        alias: 'configuration',
      })
      .setLock('pessimistic_read')
      .where('configuration.workspaceId = :workspaceId', { workspaceId })
      .getOne();

    if (currentConfiguration === null) {
      return { state: 'DISABLED', publicationRequest: null };
    }

    if (
      currentConfiguration.anchorObjectMetadataId !==
      advisoryAnchorObjectMetadataId
    ) {
      return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
    }

    const intakeConfig = await readInstalledLeadIdentityConfiguration(
      queryRunner,
      workspaceId,
      advisoryAnchorObjectMetadataId,
    );
    const reviewScope = {
      workspaceId,
      objectMetadataId: advisoryAnchorObjectMetadataId,
      messageId,
      conversationId,
    };
    if (intakeConfig) {
      const configuredFields: { fieldMetadataId: string; role: string }[] =
        await queryRunner.query(
          `SELECT "fieldMetadataId",role FROM "core"."inconnectMessagingPhoneIdentityField" WHERE "workspaceId"=$1 AND "objectMetadataId"=$2`,
          [workspaceId, advisoryAnchorObjectMetadataId],
        );
      const primary = configuredFields.filter(({ role }) => role === 'PRIMARY');
      const matchOnly = configuredFields.filter(
        ({ role }) => role === 'MATCH_ONLY',
      );
      if (
        primary.length !== 1 ||
        primary[0].fieldMetadataId !== intakeConfig.phoneFieldId ||
        matchOnly.length !== (intakeConfig.matchOnlyPhoneFields?.length ?? 0) ||
        configuredFields.length !== primary.length + matchOnly.length ||
        matchOnly.some(
          ({ fieldMetadataId }) =>
            !(intakeConfig.matchOnlyPhoneFields ?? []).some(
              ({ id }) => id === fieldMetadataId,
            ),
        )
      )
        return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
      await lockLeadIdentityTable(queryRunner, intakeConfig);
    }
    const resolution =
      await this.backgroundPhoneIdentityResolverService.resolvePhoneIdentityForLink(
        {
          queryRunner,
          workspaceId,
          input: lockedConversation.externalAddressNormalized,
        },
      );

    if (intakeConfig) {
      const identity = await resolveLeadIdentity(
        queryRunner,
        intakeConfig,
        parseInconnectPhoneIdentity(canonicalPhoneIdentity),
        undefined,
      );
      if (
        identity.state === 'HISTORICAL' ||
        identity.state === 'CONFLICT' ||
        (identity.state === 'UNIQUE' &&
          (resolution.state !== 'UNIQUE' ||
            resolution.recordId !== identity.recordId)) ||
        (identity.state === 'NO_MATCH' && resolution.state === 'UNIQUE') ||
        resolution.state === 'AMBIGUOUS'
      ) {
        await recordWhatsAppIntakeReview(
          queryRunner,
          reviewScope,
          identity.state === 'HISTORICAL'
            ? 'HISTORICAL_IDENTITY_REVIEW'
            : identity.state === 'CONFLICT' || resolution.state === 'AMBIGUOUS'
              ? 'AMBIGUOUS_IDENTITY'
              : 'IDENTITY_AUTHORITY_INCONSISTENT',
        );
        return { state: 'AMBIGUOUS', publicationRequest: null };
      }
    }

    if (resolution.state === 'UNIQUE') {
      const publicationRequest =
        await persistInconnectMessagingConversationLinkTransition({
          queryRunner,
          coreQueryBuilderService: this.coreQueryBuilderService,
          conversation: lockedConversation,
          objectMetadataId: resolution.objectMetadataId,
          recordId: resolution.recordId,
          actor: INCONNECT_MESSAGING_BACKGROUND_PHONE_IDENTITY_ACTOR,
        });

      if (intakeConfig)
        await resolveWhatsAppIntakeReview(queryRunner, reviewScope);
      return { state: 'LINKED_EXISTING', publicationRequest };
    }

    if (resolution.state !== 'NO_MATCH') {
      return { state: resolution.state, publicationRequest: null };
    }

    if (currentConfiguration.autoCreateEnabled !== true) {
      return {
        state: 'NO_MATCH_AUTO_CREATE_DISABLED',
        publicationRequest: null,
      };
    }

    let authority: InconnectMessagingAutoCreateAuthority;

    try {
      authority = await this.autoCreateAuthorityService.issueAuthority({
        workspaceId,
        queryRunner,
      });
    } catch (error) {
      if (
        error instanceof InconnectMessagingAutoCreateAuthorityException ||
        (error instanceof InconnectRecordAccessException &&
          error.code === InconnectRecordAccessExceptionCode.ACCESS_DENIED)
      ) {
        return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
      }

      throw error;
    }

    const plan = await this.autoCreateAuthorityService.resolveCreatePlan({
      authority,
      queryRunner,
      workspaceId,
    });

    if (plan.objectMetadataId !== currentConfiguration.anchorObjectMetadataId) {
      return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
    }

    if (mode === 'RESOLVE_AFTER_UNIQUE_RACE') {
      if (intakeConfig)
        await recordWhatsAppIntakeReview(
          queryRunner,
          reviewScope,
          'IDENTITY_AUTHORITY_INCONSISTENT',
        );
      return {
        state: 'SOFT_DELETED_UNIQUE_CONFLICT',
        publicationRequest: null,
      };
    }

    let receipt: InternalCreateWriteReceipt;

    let intakeEvent: LeadIntakeEventIdentity | undefined;
    if (plan.intake) {
      const rows: {
        occurredAt: string;
        receivedAt: string;
        timestampSource: 'PROVIDER' | 'SERVER';
      }[] = await queryRunner.query(
        `SELECT "effectiveInboundAt"::text AS "occurredAt", "serverReceivedAt"::text AS "receivedAt", "timestampSource" FROM "core"."inconnectMessagingMessage" WHERE id=$1 AND "workspaceId"=$2 AND "conversationId"=$3 AND direction='INBOUND' FOR SHARE`,
        [messageId, workspaceId, conversationId],
      );
      if (
        rows.length !== 1 ||
        !rows[0].occurredAt ||
        !rows[0].receivedAt ||
        !['PROVIDER', 'SERVER'].includes(rows[0].timestampSource)
      )
        return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
      intakeEvent = {
        source: 'WHATSAPP',
        id: messageId,
        occurredAt: rows[0].occurredAt,
        receivedAt: rows[0].receivedAt,
        timestampSource:
          rows[0].timestampSource === 'PROVIDER'
            ? 'SUBMITTED_AT'
            : 'RECEIVED_AT',
      };
    }

    try {
      receipt = await this.automationRecordCreateService.execute({
        workspaceId,
        canonicalPhoneIdentity,
        authority,
        queryRunner,
        ...(intakeEvent ? { intakeEvent } : {}),
      });
    } catch (error) {
      if (isPhysicalUniqueViolation(error)) {
        throw new InconnectMessagingAutoCreateUniqueRaceError();
      }

      if (
        error instanceof InconnectMessagingAutoCreateAuthorityException ||
        (error instanceof InconnectRecordAccessException &&
          error.code === InconnectRecordAccessExceptionCode.ACCESS_DENIED)
      ) {
        return { state: 'NO_MATCH_NOT_READY', publicationRequest: null };
      }

      throw error;
    }

    if (receipt.objectMetadataId !== plan.objectMetadataId) {
      throw new Error(
        'Messaging automation create receipt does not match the current anchor',
      );
    }

    const publicationRequest =
      await persistInconnectMessagingConversationLinkTransition({
        queryRunner,
        coreQueryBuilderService: this.coreQueryBuilderService,
        conversation: lockedConversation,
        objectMetadataId: receipt.objectMetadataId,
        recordId: receipt.recordId,
        actor: INCONNECT_MESSAGING_BACKGROUND_PHONE_IDENTITY_ACTOR,
      });

    if (intakeConfig)
      await resolveWhatsAppIntakeReview(queryRunner, reviewScope);
    return { state: 'CREATED_AND_LINKED', publicationRequest };
  }

  private assertValidLinkedTuple(
    conversation: Pick<
      InconnectMessagingConversationEntity,
      'linkedRecordObjectMetadataId' | 'linkedRecordId'
    >,
  ): void {
    if (hasPartialLinkedTuple(conversation)) {
      throw new Error('Messaging Conversation linked tuple is incomplete');
    }
  }
}
