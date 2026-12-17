import { type DataSource, type QueryRunner } from 'typeorm';

import { CreateInconnectMessagingAccountingFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797375600000-create-inconnect-messaging-accounting';
import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { completeAccountingPricingCounts } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-pricing-counts';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { type MessagingCostRequestService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import { MessagingCostQueryService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-query.service';
import { InconnectMessagingFinancialResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-financial.resolver';
import { type InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

const workspace = '00000000-0000-4000-8000-000000000001';
const message = '00000000-0000-4000-8000-000000000002';
const conversation = '00000000-0000-4000-8000-000000000009';
const connection = '00000000-0000-4000-8000-000000000003';
const rate = '00000000-0000-4000-8000-000000000004';
const actor = '00000000-0000-4000-8000-000000000005';
const evidenceId = '00000000-0000-4000-8000-000000000006';
const authContext = {
  type: 'user',
  workspace: { id: workspace },
  workspaceMemberId: actor,
} as UserWorkspaceAuthContext;
const date = '2026-12-15T22:15:10.000001Z';
const source = {
  kind: 'CONTRACT',
  reference: 'fixture/accounting',
  item: 'one',
  observedAt: date,
};
const scope = {
  market: 'US',
  category: 'utility',
  pricingModel: 'PMP',
  pricingType: 'regular',
  volumeTier: 'FIXTURE',
  contract: 'fixture',
  currency: 'USD',
  direction: 'OUTBOUND',
};
const pricing = {
  pricing_model: 'PMP',
  type: 'regular',
  category: 'utility',
  billable: true,
};
const emptyPricingCounts = {
  freeMessageCount: '0',
  billableMessageCount: '0',
  contradictoryMessageCount: '0',
  pricingEvidenceMessageCount: '0',
  metaBillableMessageCount: '0',
  pricingCohorts: [],
  periods: [],
};
const target = {
  id: message,
  workspaceId: workspace,
  providerConnectionId: connection,
  providerMessageId: 'wamid.fixture',
  account: '999',
  direction: 'OUTBOUND',
  transport: 'META',
};

const fixtures = () => {
  const builder = {
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
    setLock: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue(target),
    getQueryAndParameters: jest
      .fn()
      .mockReturnValue([
        'SELECT id,"workspaceId","providerConnectionId" FROM fixture WHERE record_access_scope=$1',
        [actor],
      ]),
  };
  const query = jest.fn();
  const manager = {
    createQueryBuilder: jest.fn().mockReturnValue(builder),
    query,
  };
  const dataSource = {
    manager,
    query,
    transaction: jest.fn(
      async (_isolation, operation: (value: typeof manager) => unknown) =>
        operation(manager),
    ),
  } as unknown as DataSource;
  const authorization = {
    canReadMessagingCosts: jest.fn().mockResolvedValue(true),
    canManageMessagingPricing: jest.fn().mockResolvedValue(true),
    canReadConversation: jest.fn().mockResolvedValue(true),
    applyConversationReadScope: jest.fn().mockResolvedValue(undefined),
  };

  return {
    query,
    builder,
    dataSource,
    authorization:
      authorization as unknown as InconnectMessagingAuthorizationService,
    flags: authorization,
  };
};

describe('Messaging accounting persistence and SQL scope', () => {
  it('classifies scoped pricing cohorts before estimating without counting callbacks as messages', () => {
    const free = {
      pricing_model: 'PMP',
      category: 'service',
      type: 'free_customer_service',
      billable: false,
    };
    const day = '2026-12-07';
    const counts = completeAccountingPricingCounts({
      ...emptyPricingCounts,
      pricingEvidenceMessageCount: '7',
      pricingCohorts: [
        { day, observations: [free, free], messages: '3' },
        { day, observations: [pricing], messages: '2' },
        { day, observations: [free, pricing], messages: '1' },
        { day, observations: [{ malformed: true }], messages: '1' },
      ],
      periods: [{ day, freeMessageCount: '0', billableMessageCount: '0' }],
    });
    expect(counts).toMatchObject({
      freeMessageCount: '3',
      billableMessageCount: '2',
      contradictoryMessageCount: '1',
      unclassifiedPricingMessageCount: '1',
      periods: [{ day, freeMessageCount: '3', billableMessageCount: '2' }],
    });
    expect(counts).not.toHaveProperty('pricingCohorts');
    expect(
      completeAccountingPricingCounts({
        ...emptyPricingCounts,
        pricingCohorts: Array.from({ length: 1001 }, () => ({
          day,
          observations: [free],
          messages: '1',
        })),
      }),
    ).toMatchObject({
      pricingClassificationAvailable: false,
      freeMessageCount: null,
    });
  });

  it('routes explicit refresh through the authenticated human without leaking internal failures', async () => {
    const { dataSource, authorization } = fixtures();
    const estimator = new MessagingCostEstimationService(
      dataSource,
      authorization,
    );
    const resolver = new InconnectMessagingFinancialResolver(
      new MessagingCostQueryService(dataSource, authorization),
      estimator,
      new MessagingAccountingCatalogService(dataSource, authorization),
      { request: jest.fn() } as unknown as MessagingCostRequestService,
    );
    const refresh = jest
      .spyOn(estimator, 'refreshEstimates')
      .mockResolvedValue([]);
    const system = {
      type: 'system' as const,
      workspace: authContext.workspace,
    };
    await expect(
      withWorkspaceAuthContext(system, () =>
        resolver.refreshInconnectMessagingMessageCosts(message),
      ),
    ).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
    await expect(
      withWorkspaceAuthContext(authContext, () =>
        resolver.refreshInconnectMessagingMessageCosts(message),
      ),
    ).resolves.toBe(true);
    expect(refresh).toHaveBeenCalledWith(authContext, message);
    refresh.mockRejectedValueOnce(new Error('private SQL fixture'));
    await expect(
      withWorkspaceAuthContext(authContext, () =>
        resolver.refreshInconnectMessagingMessageCosts(message),
      ),
    ).rejects.toThrow('Financial operation could not be completed');
  });

  it('bounds dashboard reads, scopes filters in SQL and preserves partial subtotals as decimal strings', async () => {
    const { query, builder, dataSource, authorization, flags } = fixtures();
    const reader = new MessagingCostQueryService(dataSource, authorization);
    const filter = {
      from: '2026-12-01T06:00:00Z',
      until: '2026-12-08T06:00:00Z',
      category: 'utility',
      timeZone: 'America/Mexico_City',
      providerConnectionId: connection,
      linkedRecord: { objectMetadataId: evidenceId, recordId: message },
    };
    flags.canReadMessagingCosts.mockResolvedValueOnce(false);
    await expect(reader.dashboard(authContext, filter)).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
    await expect(
      reader.dashboard(authContext, {
        ...filter,
        until: '2027-06-01T05:00:00Z',
      }),
    ).rejects.toThrow('period');
    await expect(
      reader.dashboard(authContext, { ...filter, timeZone: 'Invalid/Country' }),
    ).rejects.toThrow('time zone');

    const report = {
      ...emptyPricingCounts,
      estimatedCoverageComplete: false,
      byCategory: [
        {
          currency: null,
          amount: '0',
          component: 'META_DIRECT',
          category: 'service',
        },
        {
          currency: null,
          amount: null,
          component: 'TWILIO_HANDLING',
          category: null,
        },
      ],
      estimatedByCurrency: [
        { currency: 'USD', amount: '1.000000000001' },
        { currency: 'MXN', amount: '19.123456789123' },
      ],
    };
    query.mockResolvedValueOnce([{ report }]);
    await expect(reader.dashboard(authContext, filter)).resolves.toMatchObject({
      estimatedByCurrency: report.estimatedByCurrency,
      byCategory: report.byCategory,
      pricingClassificationAvailable: true,
    });
    expect(builder.where).toHaveBeenCalledWith(
      expect.stringContaining('workspaceId'),
      { costWorkspace: workspace },
    );
    expect(builder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('linkedRecordObjectMetadataId'),
      { costValue7: evidenceId },
    );
    expect(authorization.applyConversationReadScope).toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(
        /WITH visible AS MATERIALIZED \(.*record_access_scope=\$1/,
      ),
      [actor, 'utility', 'America/Mexico_City', authContext.userWorkspaceId],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('GROUP BY currency,component'),
      expect.any(Array),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        "currency IS NOT NULL OR (status='FREE' AND amount=0)",
      ),
      expect.any(Array),
    );
  });

  it('shows accredited Meta pricing on read without persisting or disclosing the pricing observations', async () => {
    const { query, dataSource, authorization, flags } = fixtures();
    const reader = new MessagingCostQueryService(dataSource, authorization);
    query.mockResolvedValueOnce([
      {
        report: {
          messageId: message,
          metaObservations: [
            {
              pricing_model: 'PMP',
              category: 'service',
              type: 'free_customer_service',
              subtype: 'free_tier',
              billable: false,
            },
          ],
          estimates: [
            {
              component: 'META_DIRECT',
              classification: 'UNKNOWN',
              status: 'NEEDS_ESTIMATION',
              amount: null,
            },
          ],
        },
      },
    ]);

    await expect(reader.findForMessage(authContext, message)).resolves.toEqual({
      messageId: message,
      estimates: [
        {
          component: 'META_DIRECT',
          classification: 'FREE',
          status: 'NEEDS_ESTIMATION',
          amount: null,
        },
      ],
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
    flags.canReadConversation.mockResolvedValueOnce(false);
    await expect(
      reader.summarize(authContext, { conversationId: conversation }),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('invokes at most 20 scoped estimates and keeps the cursor on a recoverable financial failure', async () => {
    const { builder, dataSource, authorization, flags } = fixtures();
    const estimator = new MessagingCostEstimationService(
      dataSource,
      authorization,
    );
    const ids = Array.from({ length: 21 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${(100 + index).toString().padStart(12, '0')}`,
    }));
    const refresh = jest
      .spyOn(estimator, 'refreshEstimates')
      .mockResolvedValue([]);

    flags.canManageMessagingPricing.mockResolvedValueOnce(false);
    await expect(
      estimator.refreshConversationEstimates(
        authContext,
        conversation,
        message,
      ),
    ).rejects.toThrow();
    expect(builder.getRawMany).not.toHaveBeenCalled();
    builder.getRawMany.mockResolvedValue(ids);
    refresh.mockRejectedValueOnce(new Error('fixture failure'));
    await expect(
      estimator.refreshConversationEstimates(
        authContext,
        conversation,
        message,
      ),
    ).resolves.toEqual({
      updated: 19,
      failed: 1,
      hasMore: true,
      nextCursor: message,
    });
    expect(builder.limit).toHaveBeenCalledWith(21);
    expect(builder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('afterCostMessageId'),
      { afterCostMessageId: message },
    );
    expect(refresh).toHaveBeenCalledTimes(20);
    expect(refresh).not.toHaveBeenCalledWith(authContext, ids[20].id);
    await expect(
      estimator.refreshConversationEstimates(
        authContext,
        conversation,
        message,
      ),
    ).resolves.toEqual({
      updated: 20,
      failed: 0,
      hasMore: true,
      nextCursor: ids[19].id,
    });
  });

  it('denies financial reads before SQL and enforces the current conversation scope before counts or sums', async () => {
    const { query, builder, dataSource, authorization, flags } = fixtures();
    const reader = new MessagingCostQueryService(dataSource, authorization);
    flags.canReadMessagingCosts.mockResolvedValueOnce(false);

    await expect(reader.summarize(authContext, {})).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce([
      { report: { ...emptyPricingCounts, messageCount: '0' } },
    ]);
    await expect(
      reader.summarize(authContext, { providerConnectionId: connection }),
    ).resolves.toMatchObject({
      messageCount: '0',
      pricingClassificationAvailable: true,
    });
    expect(authorization.applyConversationReadScope).toHaveBeenCalledWith({
      authContext,
      queryBuilder: builder,
      conversationAlias: 'conversation',
    });
    const sql = query.mock.calls[0][0] as string;
    expect(sql).toContain(
      'WITH visible AS MATERIALIZED (SELECT id,"workspaceId","providerConnectionId" FROM fixture WHERE record_access_scope=$1)',
    );
    expect(sql).toContain(
      "WHERE claim.component='TWILIO_COMBINED' OR NOT EXISTS",
    );
    expect(sql).toContain('GROUP BY currency,component,reconciled');
    expect(sql).toContain("bool_and(fresh AND status='FREE') AS free");
    expect(sql).toContain('observedCoverageComplete');
  });

  it('denies Manage without View and never writes on wrong account or invisible message', async () => {
    const { query, builder, dataSource, authorization, flags } = fixtures();
    const service = new MessagingAccountingCatalogService(
      dataSource,
      authorization,
    );
    const facts = {
      kind: 'QUALIFICATION',
      component: 'META_DIRECT',
      providerMessageId: target.providerMessageId,
      providerAccountId: target.account,
      classification: null,
      scope,
      effectiveAt: null,
      source,
    };
    flags.canReadMessagingCosts.mockResolvedValueOnce(false);

    await expect(
      service.recordMessageEvidence(authContext, message, facts),
    ).rejects.toMatchObject({ status: 403 });
    builder.getRawOne.mockResolvedValueOnce(undefined);
    await expect(
      service.recordMessageEvidence(authContext, message, facts),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.recordMessageEvidence(authContext, message, {
        ...facts,
        providerAccountId: '1000',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(query).not.toHaveBeenCalled();
  });

  it('returns the same evidence on exact replay and rejects reuse with different facts', async () => {
    const { query, dataSource, authorization } = fixtures();
    const service = new MessagingAccountingCatalogService(
      dataSource,
      authorization,
    );
    let fingerprint: string | undefined;
    query.mockImplementation(async (_sql, parameters: string[]) => {
      fingerprint ??= parameters[10];

      return [{ id: evidenceId, fingerprint }];
    });
    const facts = {
      kind: 'QUALIFICATION',
      component: 'META_DIRECT',
      providerMessageId: target.providerMessageId,
      providerAccountId: target.account,
      classification: null,
      scope,
      effectiveAt: null,
      source,
    };

    await expect(
      service.recordMessageEvidence(authContext, message, facts),
    ).resolves.toEqual({ id: evidenceId });
    await expect(
      service.recordMessageEvidence(authContext, message, facts),
    ).resolves.toEqual({ id: evidenceId });
    await expect(
      service.recordMessageEvidence(authContext, message, {
        ...facts,
        effectiveAt: date,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(query.mock.calls[0][0]).toContain('record_access_scope=$14');
    expect(query.mock.calls[0][0]).toContain(
      'ON CONFLICT ("workspaceId", "sourceKey") DO NOTHING',
    );
    expect(query.mock.calls[0][1]).toEqual(
      expect.arrayContaining([workspace, actor]),
    );
  });

  it('links immutable estimate revisions, and an exact repeat has no insert', async () => {
    const { query, builder, dataSource, authorization } = fixtures();
    const service = new MessagingCostEstimationService(
      dataSource,
      authorization,
    );
    const facts = {
      kind: 'QUALIFICATION',
      component: 'META_DIRECT',
      providerMessageId: target.providerMessageId,
      providerAccountId: target.account,
      classification: null,
      scope,
      effectiveAt: null,
      source,
    };
    const latest: {
      revision: string;
      component: string;
      fingerprint: string;
    }[] = [];
    const inserts: unknown[][] = [];
    let rateId = rate;
    let amount = '0.321654987123';
    query.mockImplementation(async (sql: string, parameters: unknown[]) => {
      if (sql.includes('event."originalStatus"'))
        return [
          {
            receiptId: evidenceId,
            kind: 'delivered',
            occurredAt: date,
            pricing,
          },
        ];
      if (sql.includes("e.kind='QUALIFICATION'"))
        return [{ id: evidenceId, payload: facts }];
      if (sql.includes('jsonb_to_recordset'))
        return [
          {
            id: rateId,
            tariff: {
              component: 'META_DIRECT',
              scope,
              source,
              amount,
              version: 'fixture',
              effectiveFrom: date,
              effectiveUntil: null,
            },
          },
        ];
      if (sql.includes('DISTINCT ON')) return latest.slice(-1);
      if (sql.includes('INSERT INTO')) {
        inserts.push(parameters);
        const next = {
          revision: String(inserts.length),
          component: 'META_DIRECT',
          fingerprint: String(parameters[10]),
        };
        latest.push(next);

        return [next];
      }
      throw Error('Unexpected SQL');
    });

    await expect(
      service.refreshEstimates(authContext, message),
    ).resolves.toMatchObject([{ revision: '1', tariffId: rate, amount }]);
    await expect(
      service.refreshEstimates(authContext, message),
    ).resolves.toMatchObject([{ revision: '1', tariffId: rate }]);
    rateId = '00000000-0000-4000-8000-000000000040';
    amount = '0.222222222221';
    await expect(
      service.refreshEstimates(authContext, message),
    ).resolves.toMatchObject([{ revision: '2', tariffId: rateId, amount }]);
    expect(inserts).toHaveLength(2);
    expect(inserts[1][8]).toBe('1');
    expect(builder.setLock).toHaveBeenCalledWith(
      'pessimistic_write',
      undefined,
      ['message'],
    );
  });

  it('prepares an append-only isolated schema and refuses a populated downgrade', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const runner = { query } as unknown as QueryRunner;
    const command = new CreateInconnectMessagingAccountingFastInstanceCommand();

    await command.up(runner);
    expect(query.mock.calls[0][0]).toContain('tstzrange');
    expect(query.mock.calls[0][0]).toContain(
      '"messageId", "providerConnectionId", "workspaceId"',
    );
    await command.down(runner);
    expect(query.mock.calls[1][0]).toContain(
      'Preserve the populated Messaging accounting ledger',
    );
  });
});
