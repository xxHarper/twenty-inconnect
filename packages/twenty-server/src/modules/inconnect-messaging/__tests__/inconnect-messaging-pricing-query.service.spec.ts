import { type DataSource } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { InconnectMessagingWebhookReceiptEntity } from 'src/modules/inconnect-messaging/entities/webhook-receipt.entity';
import { type InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { InconnectMessagingPricingQueryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';

const messageId = '6357c29e-4a9d-4ece-a18c-aa3332a442a1';
const authContext = {
  workspace: { id: 'workspace-a' },
} as WorkspaceAuthContext;

const setup = (canRead?: () => Promise<boolean>) => {
  const query = {
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
  };
  const createQueryBuilder = jest.fn().mockReturnValue(query);
  const applyConversationReadScope = jest.fn(async () => {
    query.andWhere('conversation."workspaceId" = :actorWorkspace', {
      actorWorkspace: authContext.workspace.id,
    });
  });
  const service = new InconnectMessagingPricingQueryService(
    { createQueryBuilder } as unknown as DataSource,
    {
      applyConversationReadScope,
    } as unknown as InconnectMessagingAuthorizationService,
    canRead === undefined ? undefined : { canRead },
  );

  return { service, query, createQueryBuilder, applyConversationReadScope };
};

describe('InconnectMessagingPricingQueryService', () => {
  it('requires an independent permission before querying financial evidence', async () => {
    const unregistered = setup();
    const denied = setup(async () => false);

    await expect(
      unregistered.service.findMetaWhatsappPricing(authContext, messageId),
    ).resolves.toBeNull();
    await expect(
      denied.service.findMetaWhatsappPricing(authContext, messageId),
    ).resolves.toBeNull();
    expect(unregistered.createQueryBuilder).not.toHaveBeenCalled();
    expect(denied.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('applies Conversation authority and binds Receipt by workspace, sender and WAMID in SQL', async () => {
    const { service, query, applyConversationReadScope } = setup(
      async () => true,
    );
    query.getRawMany.mockImplementation(async () => {
      expect(query.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('workspaceId'),
        { actorWorkspace: 'workspace-a' },
      );

      return [];
    });

    await expect(
      service.findMetaWhatsappPricing(authContext, messageId),
    ).resolves.toBeNull();
    expect(applyConversationReadScope).toHaveBeenCalledWith({
      authContext,
      queryBuilder: query,
      conversationAlias: 'conversation',
    });
    expect(query.innerJoin.mock.calls[0][2]).toContain(
      'message."providerConnectionId" = conversation."providerConnectionId"',
    );
    const receiptJoin = query.leftJoin.mock.calls.find(
      ([entity]) => entity === InconnectMessagingWebhookReceiptEntity,
    )?.[2];
    expect(receiptJoin).toContain(
      'receipt."workspaceId" = message."workspaceId"',
    );
    expect(receiptJoin).toContain(
      'receipt."providerConnectionId" = message."providerConnectionId"',
    );
    expect(receiptJoin).toContain(
      '->> \'providerMessageId\' = message."providerMessageId"',
    );
  });

  it('reports authorized historical messages without inventing evidence', async () => {
    const { service, query } = setup(async () => true);
    query.getRawMany.mockResolvedValue([
      { hasObservation: false, pricing: null },
    ]);

    await expect(
      service.findMetaWhatsappPricing(authContext, messageId),
    ).resolves.toEqual({
      provider: 'META',
      classification: 'NO_EVIDENCE',
      observations: [],
    });
  });

  it('returns contradictory observations with their original timestamps and no private payload', async () => {
    const { service, query } = setup(async () => true);
    const observation = {
      originalStatus: 'delivered',
      providerOccurredAt: '2026-12-15 00:00:00+00',
      receivedAt: '2026-12-15 00:00:01.123456+00',
      persistedAt: '2026-12-15 00:00:01.123789+00',
      correlatedAt: '2026-12-15 00:00:02.123456+00',
    };
    const pricing = {
      category: 'service',
      type: 'regular',
      pricing_model: 'PMP',
      billable: true,
    };
    const conflicting = { ...pricing, billable: false };
    query.getRawMany.mockResolvedValue([
      {
        ...observation,
        hasObservation: true,
        pricing,
        unrelatedPrivateData: 'details',
      },
      { ...observation, hasObservation: true, pricing: conflicting },
    ]);

    await expect(
      service.findMetaWhatsappPricing(authContext, messageId),
    ).resolves.toEqual({
      provider: 'META',
      classification: 'CONTRADICTORY',
      observations: [
        { ...observation, pricing },
        { ...observation, pricing: conflicting },
      ],
    });
  });
});
