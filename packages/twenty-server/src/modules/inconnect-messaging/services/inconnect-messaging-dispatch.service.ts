import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { isDeepStrictEqual } from 'node:util';

import { randomUUID } from 'crypto';

import {
  DataSource,
  IsNull,
  LessThanOrEqual,
  type EntityManager,
  type Repository,
} from 'typeorm';

import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import {
  lockMessagingChannelSettings,
  messagingConnectionTable,
  readMessagingChannelsActivated,
} from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import {
  hasMessagingSenderCredentials,
  readMessagingSenderCredentials,
  usesSharedMessagingCredentials,
} from 'src/modules/inconnect-messaging/channels/messaging-sender-credentials';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { InconnectMessagingRealtimeRecipientService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-realtime-recipient.service';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingAttachmentEntity } from 'src/modules/inconnect-messaging/entities/attachment.entity';
import { InconnectMessagingDispatchAttemptEntity } from 'src/modules/inconnect-messaging/entities/dispatch-attempt.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { INCONNECT_MESSAGING_DISPATCH_JOB_NAME } from 'src/modules/inconnect-messaging/constants/inconnect-messaging-dispatch-job-name.constant';
import {
  type InconnectMessagingDispatchRequest,
  type InconnectMessagingDispatchResult,
} from 'src/modules/inconnect-messaging/providers/messaging-provider';
import { InconnectMessagingProviderRegistry } from 'src/modules/inconnect-messaging/providers/messaging-provider-registry';
import {
  type InconnectMessagingOutboxPublicationRequest,
  InconnectMessagingOutboxService,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';
import { createInconnectMessagingOutboundOutboxEvent } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbound-outbox.util';
import { getInconnectMessagingOutboundMaximumBytes } from 'src/modules/inconnect-messaging/constants/inconnect-messaging-media-policy.constant';
import { isInconnectMessagingFreeformWindowOpen } from 'src/modules/inconnect-messaging/services/inconnect-messaging-session-window.policy';
import { resolveInconnectMessagingOutboundStateTransition } from 'src/modules/inconnect-messaging/state-machine/outbound-message-state-machine';
import {
  type InconnectMessagingJson,
  type InconnectMessagingOutboundState,
} from 'src/modules/inconnect-messaging/types/inconnect-messaging-domain.type';
import { buildInconnectMessagingTemplateDefinitionFingerprint } from 'src/modules/inconnect-messaging/utils/inconnect-messaging-template.util';

const LEASE_MILLISECONDS = 5 * 60 * 1000;
const RETRY_DELAY_MILLISECONDS = 15 * 1000;
const MAX_SAFE_ATTEMPTS = 3;
const RECOVERY_BATCH_SIZE = 100;

type Claim = {
  attemptId: string;
  leaseToken: string;
  message: InconnectMessagingMessageEntity;
};

@Injectable()
export class InconnectMessagingDispatchService {
  private readonly logger = new Logger(InconnectMessagingDispatchService.name);

  constructor(
    private readonly dataSource: DataSource,
    // eslint-disable-next-line twenty/prefer-workspace-scoped-repository -- Recovery scans durable attempts across workspaces; the claimed Message and Connection remain workspace constrained.
    @InjectRepository(InconnectMessagingDispatchAttemptEntity)
    private readonly attemptRepository: Repository<InconnectMessagingDispatchAttemptEntity>,
    @InjectMessageQueue(MessageQueue.webhookQueue)
    private readonly messageQueueService: MessageQueueService,
    private readonly providerRegistry: InconnectMessagingProviderRegistry,
    private readonly secretEncryptionService: SecretEncryptionService,
    private readonly outboxService: InconnectMessagingOutboxService,
    private readonly authorization: InconnectMessagingAuthorizationService,
    private readonly recipients: InconnectMessagingRealtimeRecipientService,
  ) {}

  async requestDispatch(messageId: string): Promise<boolean> {
    try {
      await this.messageQueueService.add(
        INCONNECT_MESSAGING_DISPATCH_JOB_NAME,
        { messageId },
        { id: `inconnect-messaging-dispatch-${messageId}`, retryLimit: 0 },
      );

      return true;
    } catch {
      this.logger.warn(
        JSON.stringify({ messageId, result: 'ENQUEUE_FAILED_RECOVERABLE' }),
      );

      return false;
    }
  }

  async recoverDispatchableAttempts(now = new Date()): Promise<number> {
    const attempts = await this.attemptRepository.find({
      select: ['messageId'],
      where: [
        {
          outcome: IsNull(),
          startedAt: LessThanOrEqual(now),
          leaseToken: IsNull(),
        },
        {
          outcome: IsNull(),
          startedAt: LessThanOrEqual(now),
          leaseExpiresAt: LessThanOrEqual(now),
        },
      ],
      order: { startedAt: 'ASC' },
      take: RECOVERY_BATCH_SIZE,
    });
    let enqueued = 0;

    for (const attempt of attempts) {
      if (await this.requestDispatch(attempt.messageId)) {
        enqueued += 1;
      }
    }

    return enqueued;
  }

  async dispatchMessage(messageId: string): Promise<void> {
    const { claim, event } = await this.claim(messageId);

    if (event !== null) {
      await this.outboxService.requestPublication(event);
    }

    if (claim === null) {
      return;
    }

    const result = await this.sendToProvider(claim);
    const completed = await this.complete(claim, result);

    if (completed.event !== null) {
      await this.outboxService.requestPublication(completed.event);
    }

    if (completed.retry) {
      await this.requestDispatch(messageId);
    }
  }

  private async claim(messageId: string): Promise<{
    claim: Claim | null;
    event: InconnectMessagingOutboxPublicationRequest | null;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const attemptRepository = manager.getRepository(
        InconnectMessagingDispatchAttemptEntity,
      );
      const attempt = await attemptRepository.findOne({
        where: { messageId, outcome: IsNull() },
        order: { attemptNumber: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      const now = new Date();

      if (
        attempt === null ||
        attempt.startedAt > now ||
        (attempt.leaseExpiresAt !== null && attempt.leaseExpiresAt > now)
      ) {
        return { claim: null, event: null };
      }

      const messageRepository = manager.getRepository(
        InconnectMessagingMessageEntity,
      );
      const message = await messageRepository.findOne({
        where: {
          id: messageId,
          workspaceId: attempt.workspaceId,
          direction: 'OUTBOUND',
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        message === null ||
        !['QUEUED', 'SENDING'].includes(message.outboundState ?? '')
      ) {
        return { claim: null, event: null };
      }

      if (attempt.providerRequestStartedAt !== null) {
        // A crashed or late worker may have reached Twilio. Never submit this intent again.
        attempt.outcome = 'UNKNOWN';
        attempt.completedAt = now;
        attempt.error = { category: 'LEASE_EXPIRED_AFTER_SUBMIT_START' };
        await attemptRepository.save(attempt);
        const event = await this.transition(
          manager,
          message,
          'UNKNOWN',
          `attempt:${attempt.id}:expired`,
        );

        return { claim: null, event };
      }

      const leaseToken = randomUUID();

      attempt.leaseToken = leaseToken;
      attempt.leaseExpiresAt = new Date(now.getTime() + LEASE_MILLISECONDS);
      await attemptRepository.save(attempt);
      const event =
        message.outboundState === 'QUEUED'
          ? await this.transition(
              manager,
              message,
              'SENDING',
              `attempt:${attempt.id}:sending`,
            )
          : null;

      return { claim: { attemptId: attempt.id, leaseToken, message }, event };
    });
  }

  private async sendToProvider(
    claim: Claim,
  ): Promise<InconnectMessagingDispatchResult> {
    const { message } = claim;
    const connection = await this.dataSource
      .getRepository(InconnectMessagingProviderConnectionEntity)
      .findOne({
        where: {
          id: message.providerConnectionId,
          workspaceId: message.workspaceId,
          lifecycleStatus: 'ENABLED',
        },
      });
    const conversation = await this.dataSource
      .getRepository(InconnectMessagingConversationEntity)
      .findOne({
        where: {
          id: message.conversationId,
          workspaceId: message.workspaceId,
          providerConnectionId: message.providerConnectionId,
        },
      });

    if (
      connection === null ||
      conversation === null ||
      (!usesSharedMessagingCredentials(connection) &&
        connection.encryptedCredentials === null)
    ) {
      return this.preSubmitFailure('CONNECTION_UNAVAILABLE');
    }

    if (
      await readMessagingChannelsActivated(
        this.dataSource.manager,
        message.workspaceId,
      )
    ) {
      const actor = await this.resolveCurrentSenderActor(message);
      if (
        actor === null ||
        (!usesSharedMessagingCredentials(connection) &&
          !hasMessagingSenderCredentials(
            this.secretEncryptionService,
            connection,
          )) ||
        !(await this.authorization.canSendConversation({
          authContext: actor,
          conversationId: conversation.id,
        }))
      ) {
        return this.preSubmitFailure('CONNECTION_UNAVAILABLE');
      }
    }

    if (!['FREEFORM', 'TEMPLATE'].includes(message.sendMode ?? '')) {
      return this.preSubmitFailure('UNSUPPORTED_CONTENT');
    }

    if (message.sendMode === 'TEMPLATE' && message.type !== 'TEXT') {
      return this.preSubmitFailure('UNSUPPORTED_CONTENT');
    }

    if (
      message.sendMode === 'FREEFORM' &&
      !isInconnectMessagingFreeformWindowOpen({
        lastInboundAt: conversation.lastInboundAt,
        now: new Date(),
      })
    ) {
      return this.preSubmitFailure('SESSION_WINDOW_CLOSED');
    }

    let credentials: InconnectMessagingJson;

    try {
      credentials = await readMessagingSenderCredentials(
        this.dataSource.manager,
        this.secretEncryptionService,
        connection,
      );
    } catch {
      return this.preSubmitFailure('CREDENTIALS_UNAVAILABLE');
    }

    let provider;

    try {
      provider = this.providerRegistry.resolve({
        provider: connection.provider,
        channel: connection.channel,
      });

      const hasMedia =
        message.sendMode === 'FREEFORM' && message.type !== 'TEXT';
      const requiredCapability =
        message.sendMode === 'TEMPLATE'
          ? 'DISPATCH_TEMPLATE'
          : hasMedia
            ? 'DISPATCH_MEDIA'
            : 'DISPATCH_FREEFORM';

      if (!provider.capabilities.includes(requiredCapability)) {
        return this.preSubmitFailure('PROVIDER_UNAVAILABLE');
      }
    } catch {
      return this.preSubmitFailure('PROVIDER_UNAVAILABLE');
    }

    let content: InconnectMessagingDispatchRequest['content'];

    if (message.sendMode === 'FREEFORM') {
      if (message.type === 'TEXT') {
        content = { kind: 'FREEFORM_TEXT', body: message.body };
      } else {
        const attachments = await this.dataSource
          .getRepository(InconnectMessagingAttachmentEntity)
          .find({
            where: {
              messageId: message.id,
              workspaceId: message.workspaceId,
              providerConnectionId: message.providerConnectionId,
            },
            order: { ordinal: 'ASC' },
          });
        const capabilities = provider.outboundMediaCapabilities;

        if (
          capabilities === undefined ||
          attachments.length === 0 ||
          attachments.length > capabilities.maximumAttachments ||
          attachments.some(
            (attachment) =>
              attachment.ingestionState !== 'AVAILABLE' ||
              attachment.fileId === null ||
              attachment.mimeType === null ||
              attachment.size === null ||
              !Number.isSafeInteger(Number(attachment.size)) ||
              Number(attachment.size) <= 0 ||
              Number(attachment.size) >
                getInconnectMessagingOutboundMaximumBytes(attachment.type) ||
              !capabilities.supportedMimeTypesByType[attachment.type].includes(
                attachment.mimeType,
              ),
          ) ||
          (message.body.length > 0 &&
            attachments.some(
              (attachment) =>
                !capabilities.captionSupportedTypes.includes(attachment.type),
            ))
        ) {
          return this.preSubmitFailure('UNSUPPORTED_CONTENT');
        }

        content = {
          kind: 'MEDIA',
          body: message.body,
          attachments: attachments.map((attachment) => ({
            attachmentId: attachment.id,
            type: attachment.type,
            mimeType: attachment.mimeType as string,
            size: Number(attachment.size),
            safeFilename: attachment.safeFilename,
          })),
        };
      }
    } else {
      if (
        message.templateProviderReference === null ||
        message.templateVariables === null ||
        message.templateDefinitionFingerprint === null
      ) {
        return this.preSubmitFailure('TEMPLATE_UNAVAILABLE');
      }

      if (provider.listTemplates === undefined) {
        return this.preSubmitFailure('TEMPLATE_UNAVAILABLE');
      }

      let currentTemplates;

      try {
        currentTemplates = await provider.listTemplates({ credentials });
      } catch {
        return this.preSubmitFailure('TEMPLATE_CATALOG_UNAVAILABLE', true);
      }

      const currentTemplate = currentTemplates.find(
        (template) =>
          template.availability === 'AVAILABLE' &&
          template.providerReference === message.templateProviderReference,
      );

      if (
        currentTemplate === undefined ||
        buildInconnectMessagingTemplateDefinitionFingerprint(
          currentTemplate,
        ) !== message.templateDefinitionFingerprint
      ) {
        return this.preSubmitFailure('TEMPLATE_UNAVAILABLE');
      }

      content = {
        kind: 'TEMPLATE',
        templateProviderReference: message.templateProviderReference,
        variables: message.templateVariables,
      };
    }

    const marked = await this.markProviderRequest(
      claim,
      connection,
      credentials,
    );
    if (marked === 'DENIED')
      return this.preSubmitFailure('CONNECTION_UNAVAILABLE');

    if (marked === 'LOST_LEASE') {
      return {
        kind: 'UNKNOWN',
        error: {
          code: 'LEASE_LOST',
          message: 'Provider outcome is ambiguous',
          retryable: false,
        },
      };
    }

    try {
      return await provider.dispatch({
        workspaceId: message.workspaceId,
        providerConnectionId: message.providerConnectionId,
        messageId: message.id,
        externalAddressNormalized: conversation.externalAddressNormalized,
        ...(conversation.waId == null
          ? {}
          : { externalTransportAddress: conversation.waId }),
        senderAddressNormalized: connection.normalizedSenderAddress,
        callbackRoutingKey: connection.inboundRoutingKey,
        credentials,
        content,
      });
    } catch {
      return {
        kind: 'UNKNOWN',
        error: {
          code: 'PROVIDER_OUTCOME_UNKNOWN',
          message: 'Provider outcome is ambiguous',
          retryable: false,
        },
      };
    }
  }

  private async resolveCurrentSenderActor(
    message: InconnectMessagingMessageEntity,
  ) {
    if (!message.senderWorkspaceMemberId) return null;
    const candidates = await this.recipients.getCandidateAuthContexts(
      message.workspaceId,
      message.senderWorkspaceMemberId,
    );

    return candidates.length === 1 ? candidates[0] : null;
  }

  // The marker is the last local admission point before calling the provider.
  private async markProviderRequest(
    claim: Claim,
    connection: InconnectMessagingProviderConnectionEntity,
    credentials: InconnectMessagingJson,
  ) {
    const { message, attemptId, leaseToken } = claim;
    return this.dataSource.transaction(async (manager) => {
      await lockMessagingChannelSettings(manager, message.workspaceId);
      const modes = await readMessagingChannelsActivated(
        manager,
        message.workspaceId,
      );
      const attempts = manager.getRepository(
        InconnectMessagingDispatchAttemptEntity,
      );

      if (!modes && usesSharedMessagingCredentials(connection)) return 'DENIED';

      if (!modes) {
        const result = await attempts.update(
          { id: attemptId, leaseToken, outcome: IsNull() },
          { providerRequestStartedAt: new Date() },
        );

        return result.affected === 1 ? 'MARKED' : 'LOST_LEASE';
      }

      const actor = await this.resolveCurrentSenderActor(message);
      if (actor === null) return 'DENIED';
      if (usesSharedMessagingCredentials(connection)) {
        try {
          const current = await readMessagingSenderCredentials(
            manager,
            this.secretEncryptionService,
            connection,
          );
          if (!isDeepStrictEqual(current, credentials)) return 'DENIED';
        } catch {
          return 'DENIED';
        }
      } else if (
        !hasMessagingSenderCredentials(this.secretEncryptionService, connection)
      ) {
        return 'DENIED';
      }

      const authorization = await this.authorization.authorizedConversationSql(
        {
          authContext: actor,
          conversationId: message.conversationId,
          operation: 'send',
          manager,
        },
        5,
      );

      const [row] = await manager.query<{ marked: boolean; owned: boolean }[]>(
        `
        WITH allowed AS (
          SELECT 1 FROM ${messagingConnectionTable} sender
          WHERE sender.id = $3 AND sender."workspaceId" = $4 AND sender."encryptedCredentials" IS NOT DISTINCT FROM $5
            AND EXISTS (${authorization.sql})
        ), marked AS (
          UPDATE core."inconnectMessagingDispatchAttempt"
          SET "providerRequestStartedAt" = now()
          WHERE id = $1 AND "leaseToken" = $2 AND outcome IS NULL AND EXISTS (SELECT 1 FROM allowed)
          RETURNING id
        )
        SELECT EXISTS (SELECT 1 FROM marked) AS marked, EXISTS (
          SELECT 1 FROM core."inconnectMessagingDispatchAttempt" WHERE id = $1 AND "leaseToken" = $2 AND outcome IS NULL
        ) AS owned
      `,
        [
          attemptId,
          leaseToken,
          message.providerConnectionId,
          message.workspaceId,
          connection.encryptedCredentials,
          ...authorization.parameters,
        ],
      );

      return row.marked ? 'MARKED' : row.owned ? 'DENIED' : 'LOST_LEASE';
    });
  }

  private preSubmitFailure(
    code: string,
    retryable = false,
  ): InconnectMessagingDispatchResult {
    return {
      kind: 'FAILED_BEFORE_SUBMIT',
      error: {
        code,
        message: 'Message could not be submitted',
        retryable,
      },
    };
  }

  private async complete(
    claim: Claim,
    result: InconnectMessagingDispatchResult,
  ): Promise<{
    event: InconnectMessagingOutboxPublicationRequest | null;
    retry: boolean;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const attemptRepository = manager.getRepository(
        InconnectMessagingDispatchAttemptEntity,
      );
      const attempt = await attemptRepository.findOne({
        where: { id: claim.attemptId, leaseToken: claim.leaseToken },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        attempt === null ||
        (attempt.outcome !== null && attempt.outcome !== 'UNKNOWN')
      ) {
        return { event: null, retry: false };
      }

      const messageRepository = manager.getRepository(
        InconnectMessagingMessageEntity,
      );
      const message = await messageRepository.findOne({
        where: { id: claim.message.id, workspaceId: claim.message.workspaceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (message === null || message.outboundState === null) {
        return { event: null, retry: false };
      }

      const now = new Date();
      const shouldRetry =
        result.kind === 'FAILED_BEFORE_SUBMIT' &&
        result.error.retryable &&
        attempt.attemptNumber < MAX_SAFE_ATTEMPTS &&
        message.outboundState === 'SENDING';
      let targetState: InconnectMessagingOutboundState;

      if (result.kind === 'ACCEPTED') {
        targetState = result.awaitDeliveryStatus
          ? message.outboundState
          : 'SENT';
        if (
          message.providerMessageId !== null &&
          message.providerMessageId !== result.providerMessageId
        ) {
          throw new Error('Provider message identity conflict');
        }

        message.providerMessageId = result.providerMessageId;
      } else if (shouldRetry) {
        targetState = 'QUEUED';
      } else if (result.kind === 'UNKNOWN') {
        targetState = 'UNKNOWN';
      } else {
        targetState = 'FAILED';
      }

      const transition = resolveInconnectMessagingOutboundStateTransition({
        currentState: message.outboundState,
        targetState,
        trigger: shouldRetry ? 'SAFE_RETRY_PRE_SUBMIT' : 'PROVIDER_CALLBACK',
      });

      if (transition.kind === 'APPLIED') {
        message.outboundState = transition.state;
        if (result.kind === 'ACCEPTED') {
          message.providerStatus = result.providerStatus ?? null;
          message.sentAt ??= now;
        } else if (targetState === 'FAILED') {
          message.failedAt ??= now;
        }

        if (result.kind !== 'ACCEPTED') {
          message.error = {
            category: result.error?.code ?? 'PROVIDER_OUTCOME_UNKNOWN',
          };
        }
      }

      await messageRepository.save(message);
      attempt.outcome = result.kind;
      attempt.completedAt = now;
      attempt.error =
        result.kind === 'ACCEPTED'
          ? null
          : { category: result.error?.code ?? 'PROVIDER_OUTCOME_UNKNOWN' };
      attempt.providerMetadata =
        result.kind === 'ACCEPTED'
          ? { providerMessageId: result.providerMessageId }
          : null;
      attempt.leaseToken = null;
      attempt.leaseExpiresAt = null;
      await attemptRepository.save(attempt);

      if (shouldRetry) {
        await attemptRepository.insert({
          workspaceId: message.workspaceId,
          messageId: message.id,
          attemptNumber: attempt.attemptNumber + 1,
          leaseToken: null,
          leaseExpiresAt: null,
          startedAt: new Date(now.getTime() + RETRY_DELAY_MILLISECONDS),
          providerRequestStartedAt: null,
          completedAt: null,
          outcome: null,
          error: null,
          providerMetadata: null,
        });
      }

      const event =
        transition.kind === 'APPLIED'
          ? await createInconnectMessagingOutboundOutboxEvent({
              manager,
              workspaceId: message.workspaceId,
              messageId: message.id,
              eventType: 'OUTBOUND_MESSAGE_STATUS_CHANGED',
              deduplicationKey: `inconnect-messaging:attempt:${attempt.id}:${targetState}`,
            })
          : null;

      return { event, retry: shouldRetry };
    });
  }

  private async transition(
    manager: EntityManager,
    message: InconnectMessagingMessageEntity,
    targetState: InconnectMessagingOutboundState,
    deduplicationKey: string,
  ): Promise<InconnectMessagingOutboxPublicationRequest | null> {
    if (message.outboundState === null) {
      return null;
    }

    const transition = resolveInconnectMessagingOutboundStateTransition({
      currentState: message.outboundState,
      targetState,
      trigger:
        targetState === 'SENDING' ? 'DISPATCH_STARTED' : 'PROVIDER_CALLBACK',
    });

    if (transition.kind !== 'APPLIED') {
      return null;
    }

    message.outboundState = transition.state;
    if (targetState === 'UNKNOWN') {
      message.error = { category: 'LEASE_EXPIRED_AFTER_SUBMIT_START' };
    }

    await manager.getRepository(InconnectMessagingMessageEntity).save(message);

    return createInconnectMessagingOutboundOutboxEvent({
      manager,
      workspaceId: message.workspaceId,
      messageId: message.id,
      eventType: 'OUTBOUND_MESSAGE_STATUS_CHANGED',
      deduplicationKey,
    });
  }
}
