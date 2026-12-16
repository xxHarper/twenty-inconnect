import { Inject, Injectable, Optional } from '@nestjs/common';

import { DataSource } from 'typeorm';
import { z } from 'zod';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingProviderStatusEventEntity } from 'src/modules/inconnect-messaging/entities/provider-status-event.entity';
import { InconnectMessagingWebhookReceiptEntity } from 'src/modules/inconnect-messaging/entities/webhook-receipt.entity';
import {
  metaWhatsappPricingSchema,
  summarizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

export const MESSAGING_PRICING_READ_AUTHORITY = Symbol(
  'MESSAGING_PRICING_READ_AUTHORITY',
);

export const META_PRICING_RECEIPT_JOIN = `receipt.id = event."webhookReceiptId"
         AND receipt."workspaceId" = message."workspaceId"
         AND receipt."providerConnectionId" = message."providerConnectionId"
         AND receipt."eventKind" = 'STATUS_CALLBACK' AND receipt."processingState" = 'PROCESSED'
         AND receipt."normalizedMetadata" -> 'providerMetadata' ->> 'provider' = 'META'
         AND receipt."normalizedMetadata" ->> 'providerMessageId' = message."providerMessageId"
         AND receipt."normalizedMetadata" ->> 'idempotencyKey' = receipt."idempotencyKey"
         AND event."providerEventKey" = split_part(receipt."idempotencyKey", ':pricing:', 1)
         AND receipt."normalizedMetadata" ? 'pricing'`;

type MessagingPricingReadAuthority = {
  canRead(authContext: WorkspaceAuthContext): Promise<boolean>;
};

const pricingRowSchema = z.object({
  pricing: metaWhatsappPricingSchema,
  originalStatus: z.string(),
  providerOccurredAt: z.string().nullable(),
  receivedAt: z.string(),
  persistedAt: z.string(),
  correlatedAt: z.string(),
});

@Injectable()
export class InconnectMessagingPricingQueryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly messagingAuthorization: InconnectMessagingAuthorizationService,
    @Optional()
    @Inject(MESSAGING_PRICING_READ_AUTHORITY)
    private readonly pricingAuthority?: MessagingPricingReadAuthority,
  ) {}

  async findMetaWhatsappPricing(
    authContext: WorkspaceAuthContext,
    messageId: string,
  ) {
    if (
      !z.uuid().safeParse(messageId).success ||
      (await this.pricingAuthority?.canRead(authContext)) !== true
    ) {
      return null;
    }

    const query = this.dataSource
      .createQueryBuilder(InconnectMessagingConversationEntity, 'conversation')
      .innerJoin(
        InconnectMessagingMessageEntity,
        'message',
        `message.id = :messageId
         AND message."workspaceId" = conversation."workspaceId"
         AND message."conversationId" = conversation.id
         AND message."providerConnectionId" = conversation."providerConnectionId"`,
        { messageId },
      )
      .innerJoin(
        InconnectMessagingProviderConnectionEntity,
        'connection',
        `connection.id = conversation."providerConnectionId"
         AND connection."workspaceId" = conversation."workspaceId"
         AND connection.provider = 'META' AND connection.channel = 'WHATSAPP'`,
      )
      .leftJoin(
        InconnectMessagingProviderStatusEventEntity,
        'event',
        `event."messageId" = message.id AND event."workspaceId" = message."workspaceId"
         AND message.direction = 'OUTBOUND'`,
      )
      .leftJoin(
        InconnectMessagingWebhookReceiptEntity,
        'receipt',
        META_PRICING_RECEIPT_JOIN,
      )
      .select('receipt.id IS NOT NULL', 'hasObservation')
      .addSelect(`receipt."normalizedMetadata" -> 'pricing'`, 'pricing')
      .addSelect('event."originalStatus"', 'originalStatus')
      .addSelect('event."providerOccurredAt"::text', 'providerOccurredAt')
      .addSelect('receipt."firstReceivedAt"::text', 'receivedAt')
      .addSelect('receipt."createdAt"::text', 'persistedAt')
      .addSelect('event."createdAt"::text', 'correlatedAt')
      .orderBy('event."createdAt"', 'ASC')
      .addOrderBy('event.id', 'ASC');

    await this.messagingAuthorization.applyConversationReadScope({
      authContext,
      queryBuilder: query,
      conversationAlias: 'conversation',
    });

    const rows = await query.getRawMany<{ hasObservation: boolean }>();

    if (rows.length === 0) return null;

    const observations = rows
      .filter(({ hasObservation }) => hasObservation)
      .map((row) => pricingRowSchema.parse(row));

    return {
      provider: 'META' as const,
      classification: summarizeMetaWhatsappPricing(
        observations.map(({ pricing }) => pricing),
      ),
      observations,
    };
  }
}
