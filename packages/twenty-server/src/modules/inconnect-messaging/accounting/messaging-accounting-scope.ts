import { type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';
import { billingInstant } from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

export const messageCostFilterSchema = z
  .strictObject({
    messageId: z.uuid().optional(),
    messageIds: z.array(z.uuid()).min(1).max(50).optional(),
    afterMessageId: z.uuid().optional(),
    conversationId: z.uuid().optional(),
    providerConnectionId: z.uuid().optional(),
    communicationChannelId: z.uuid().optional(),
    transport: z.enum(['META', 'TWILIO']).optional(),
    from: billingInstant.optional(),
    until: billingInstant.optional(),
    linkedRecord: z
      .strictObject({ objectMetadataId: z.uuid(), recordId: z.uuid() })
      .optional(),
  })
  .refine(
    ({ from, until }) =>
      from === undefined || until === undefined || from < until,
  );

type MessageCostFilter = z.infer<typeof messageCostFilterSchema>;

export const costMessageSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  providerConnectionId: z.uuid(),
  providerMessageId: z.string().nullable(),
  account: z.string().nullable(),
  direction: z.enum(['INBOUND', 'OUTBOUND']),
  transport: z.enum(['META', 'TWILIO']),
});

export const buildScopedCostMessages = async (
  manager: EntityManager,
  authorization: InconnectMessagingAuthorizationService,
  authContext: UserWorkspaceAuthContext,
  filter: MessageCostFilter,
) => {
  const query = manager
    .createQueryBuilder(InconnectMessagingConversationEntity, 'conversation')
    .innerJoin(
      InconnectMessagingMessageEntity,
      'message',
      `message."conversationId" = conversation.id
      AND message."providerConnectionId" = conversation."providerConnectionId"
      AND message."workspaceId" = conversation."workspaceId"`,
    )
    .innerJoin(
      InconnectMessagingProviderConnectionEntity,
      'connection',
      `connection.id = message."providerConnectionId"
      AND connection."workspaceId" = message."workspaceId" AND connection.channel = 'WHATSAPP'
      AND connection.provider IN ('META','TWILIO')`,
    )
    .leftJoin(
      CommunicationChannelEntity,
      'financial_channel',
      'financial_channel.id = connection."communicationChannelId" AND financial_channel."workspaceId" = connection."workspaceId"',
    )
    .select('message.id', 'id')
    .addSelect('message."workspaceId"', 'workspaceId')
    .addSelect('message."providerConnectionId"', 'providerConnectionId')
    .addSelect('message."providerMessageId"', 'providerMessageId')
    .addSelect('message.direction', 'direction')
    .addSelect('message."createdAt"', 'createdAt')
    .addSelect('connection.provider', 'transport')
    .addSelect('connection."displayName"', 'senderLabel')
    .addSelect('financial_channel.id', 'channelId')
    .addSelect('financial_channel.name', 'channelLabel')
    .addSelect('connection."externalAccountIdentifier"', 'account')
    .where('message."workspaceId" = :costWorkspace', {
      costWorkspace: authContext.workspace.id,
    });

  const filters = [
    ['message.id = :costValue0', filter.messageId],
    ['message."conversationId" = :costValue1', filter.conversationId],
    [
      'message."providerConnectionId" = :costValue2',
      filter.providerConnectionId,
    ],
    [
      'connection."communicationChannelId" = :costValue3',
      filter.communicationChannelId,
    ],
    ['connection.provider = :costValue4', filter.transport],
    ['message."createdAt" >= :costValue5', filter.from],
    ['message."createdAt" < :costValue6', filter.until],
    [
      'conversation."linkedRecordObjectMetadataId" = :costValue7',
      filter.linkedRecord?.objectMetadataId,
    ],
    [
      'conversation."linkedRecordId" = :costValue8',
      filter.linkedRecord?.recordId,
    ],
  ] as const;

  filters.forEach(([sql, value], index) => {
    if (value !== undefined)
      query.andWhere(sql, { [`costValue${index}`]: value });
  });
  if (filter.messageIds) {
    query.andWhere('message.id IN (:...costMessageIds)', {
      costMessageIds: filter.messageIds,
    });
  }
  if (filter.afterMessageId) {
    query.andWhere('message.id > :afterCostMessageId', {
      afterCostMessageId: filter.afterMessageId,
    });
  }
  await authorization.applyConversationReadScope({
    authContext,
    queryBuilder: query,
    conversationAlias: 'conversation',
  });

  return query;
};
