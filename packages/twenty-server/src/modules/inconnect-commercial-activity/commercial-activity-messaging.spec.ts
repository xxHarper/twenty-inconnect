import { CommercialActivityService } from 'src/modules/inconnect-commercial-activity/commercial-activity.service';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';

describe('WhatsApp Toques aggregation', () => {
  it('counts the exact authorized linked Messages with no dispatch or callback fan-out', async () => {
    const messages = {
      connection: { createQueryBuilder: jest.fn() },
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
    };
    const aggregate = {
      addCommonTableExpression: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({
        total: 2,
        inbound: 1,
        outbound: 1,
        failed: 1,
        lastActivityAt: null,
      }),
    };
    const options = {
      ...aggregate,
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ id: 'channel', name: 'Digital' }]),
    };
    messages.connection.createQueryBuilder.mockReturnValue(options);
    const dataSource = {
      createQueryBuilder: jest
        .fn()
        .mockReturnValueOnce(messages)
        .mockReturnValueOnce(aggregate),
    };
    const scope = {
      state: 'available',
      sql: 'conversation."workspaceId" = :workspace',
      parameters: { workspace: 'workspace' },
    };
    const authorization = {
      linkedActivityReadScope: jest.fn().mockResolvedValue(scope),
    };
    const activity = new CommercialActivityService(
      dataSource as never,
      {} as never,
      {} as never,
      authorization as never,
      { commercialActivityQuery: jest.fn().mockResolvedValue(null) } as never,
    );
    const authContext = { workspace: { id: 'workspace' } } as never;
    const recordScope = {
      authContext,
      request: {} as never,
      objectMetadataId: 'anchor',
      recordId: 'lead',
    };
    const { whatsapp, channels } = await activity.summary(
      recordScope,
      'channel',
    );

    expect(authorization.linkedActivityReadScope).toHaveBeenCalledWith(
      authContext,
      'anchor',
      'conversation',
    );
    expect(messages.from).toHaveBeenCalledWith(
      InconnectMessagingConversationEntity,
      'conversation',
    );
    expect(messages.innerJoin).toHaveBeenCalledTimes(2);
    expect(messages.innerJoin).toHaveBeenCalledWith(
      InconnectMessagingMessageEntity,
      'message',
      expect.stringContaining(
        'conversation."providerConnectionId" = message."providerConnectionId"',
      ),
    );
    expect(messages.innerJoin).toHaveBeenCalledWith(
      InconnectMessagingProviderConnectionEntity,
      'activity_sender',
      'activity_sender.id = conversation."providerConnectionId" AND activity_sender."workspaceId" = conversation."workspaceId"',
    );
    expect(messages.addSelect).toHaveBeenCalledWith(
      expect.stringContaining(
        'THEN activity_sender."communicationChannelId" END',
      ),
      'communicationChannelId',
    );
    expect(messages.andWhere).toHaveBeenCalledWith(
      'conversation."linkedRecordId" = :recordId',
      { recordId: 'lead' },
    );
    expect(messages.andWhere).toHaveBeenCalledWith(scope.sql, scope.parameters);
    expect(aggregate.select).toHaveBeenCalledWith('COUNT(*)::int', 'total');
    expect(aggregate.andWhere).toHaveBeenCalledWith(
      'activity."communicationChannelId" = :activityChannelId',
      { activityChannelId: 'channel' },
    );
    expect(aggregate.andWhere.mock.invocationCallOrder[0]).toBeLessThan(
      aggregate.getRawOne.mock.invocationCallOrder[0],
    );
    expect(options.addCommonTableExpression).toHaveBeenCalledWith(
      messages,
      'readable_activity',
    );
    expect(channels).toEqual([{ id: 'channel', name: 'Digital' }]);
    expect(whatsapp).toMatchObject({
      state: 'available',
      data: { total: 2, failed: 1 },
    });

    const page = {
      ...aggregate,
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    };
    page.andWhere.mockClear();
    dataSource.createQueryBuilder
      .mockReturnValueOnce(messages)
      .mockReturnValueOnce(page);
    const cursor = {
      channel: 'whatsapp' as const,
      id: 'message',
      occurredAt: '2026-12-17T14:00:00.123456Z',
      communicationChannelId: 'channel',
    };
    await activity.history(recordScope, cursor, 'channel');

    expect(page.andWhere).toHaveBeenNthCalledWith(
      1,
      'activity."communicationChannelId" = :activityChannelId',
      { activityChannelId: 'channel' },
    );
    expect(page.andWhere).toHaveBeenNthCalledWith(
      2,
      '("occurredAt", id) < (CAST(:activityBefore AS timestamptz), :activityId)',
      { activityBefore: cursor.occurredAt, activityId: cursor.id },
    );
    expect(page.limit).toHaveBeenCalledWith(21);
  });
});
