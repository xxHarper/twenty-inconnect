import { CommercialActivityService } from 'src/modules/inconnect-commercial-activity/commercial-activity.service';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';

describe('WhatsApp Toques aggregation', () => {
  it('counts the exact authorized linked Messages with no dispatch or callback fan-out', async () => {
    const messages = {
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
    const { whatsapp } = await activity.summary({
      authContext,
      request: {} as never,
      objectMetadataId: 'anchor',
      recordId: 'lead',
    });

    expect(authorization.linkedActivityReadScope).toHaveBeenCalledWith(
      authContext,
      'anchor',
      'conversation',
    );
    expect(messages.from).toHaveBeenCalledWith(
      InconnectMessagingConversationEntity,
      'conversation',
    );
    expect(messages.innerJoin).toHaveBeenCalledTimes(1);
    expect(messages.innerJoin).toHaveBeenCalledWith(
      InconnectMessagingMessageEntity,
      'message',
      expect.stringContaining(
        'conversation."providerConnectionId" = message."providerConnectionId"',
      ),
    );
    expect(messages.andWhere).toHaveBeenCalledWith(
      'conversation."linkedRecordId" = :recordId',
      { recordId: 'lead' },
    );
    expect(messages.andWhere).toHaveBeenCalledWith(scope.sql, scope.parameters);
    expect(aggregate.select).toHaveBeenCalledWith('COUNT(*)::int', 'total');
    expect(whatsapp).toMatchObject({
      state: 'available',
      data: { total: 2, failed: 1 },
    });
  });
});
