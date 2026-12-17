import { type DataSource } from 'typeorm';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { deriveMetaDeliveryQualification } from 'src/modules/inconnect-messaging/accounting/derive-meta-delivery-qualification';
import {
  estimateMessagingCost,
  resolveEstimationBasis,
  type MetaPricingObservation,
} from 'src/modules/inconnect-messaging/accounting/estimate-messaging-cost';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { type Qualification } from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { messagingAccountingProjection } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-read.sql';
import { selectMetaInboundCostReceipt } from 'src/modules/inconnect-messaging/accounting/meta-inbound-cost-evidence';
import { type InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

const messageId = '00000000-0000-4000-8000-000000000001';
const workspaceId = '00000000-0000-4000-8000-000000000002';
const connectionId = '00000000-0000-4000-8000-000000000003';
const memberId = '00000000-0000-4000-8000-000000000004';
const receiptId = '00000000-0000-4000-8000-000000000005';
const evidenceId = '00000000-0000-4000-8000-000000000006';
const effectiveAt = '2026-12-17T14:00:00.000004Z';
const effectiveFrom = '2026-10-01T06:00:00.000000Z';
const auth = {
  type: 'user',
  workspace: { id: workspaceId },
  workspaceMemberId: memberId,
} as UserWorkspaceAuthContext;
const message = {
  id: messageId,
  workspaceId,
  providerConnectionId: connectionId,
  direction: 'OUTBOUND',
  transport: 'META',
  providerMessageId: 'wamid.fixture',
  account: '1',
};
const billing = {
  kind: 'META_GRAPH_WABA_CURRENCY',
  accountId: message.account,
  currency: 'MXN',
  graphVersion: 'v25.0',
  observedAt: '2026-12-17T15:00:00.000000Z',
  recordedByWorkspaceMemberId: memberId,
};
const delivered = {
  receiptId,
  status: 'delivered',
  deliveredAt: effectiveAt,
  recipient: '+525512345678',
  correlated: true,
  pricing: {
    category: 'marketing',
    pricing_model: 'PMP',
    type: 'regular',
    billable: true,
  },
};
const observation = (
  category: string,
  kind = 'delivered',
): MetaPricingObservation => ({
  receiptId,
  kind,
  occurredAt: effectiveAt,
  pricing: { ...delivered.pricing, category },
});
const qualify = (category: string): Qualification => {
  const evidence = deriveMetaDeliveryQualification(message, billing, [
    { ...delivered, pricing: { ...delivered.pricing, category } },
  ]);

  if (!evidence) throw new Error('Missing test qualification');

  return evidence;
};

describe('Meta delivery qualification from persisted authority', () => {
  it.each([
    ['marketing', '0.7298'],
    ['service', '0.1565'],
  ])('selects only the accredited MXN tariff for %s', (category, amount) => {
    const evidence = qualify(category);
    expect(evidence).toMatchObject({
      source: {
        kind: 'PROVIDER_EXPORT',
        item: `meta-delivery/${receiptId}/waba-currency/v25.0/${billing.observedAt}`,
      },
      scope: {
        market: 'MX',
        currency: 'MXN',
        volumeTier: 'NOT_APPLICABLE',
        contract: 'PUBLIC',
      },
      effectiveAt,
    });
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'OUTBOUND',
      [observation(category)],
      [evidence],
    );
    const rate = {
      id: 'mxn-rate',
      scope: evidence.scope,
      component: 'META_DIRECT' as const,
      amount,
      effectiveFrom,
      effectiveUntil: null,
    };
    const usd = {
      ...rate,
      id: 'usd-rate',
      scope: { ...rate.scope, currency: 'USD' },
    };

    expect(estimateMessagingCost(basis, [usd, rate])).toMatchObject({
      status: 'ESTIMATED',
      amount,
      currency: 'MXN',
      tariffId: 'mxn-rate',
    });
    expect(estimateMessagingCost(basis, [usd])).toMatchObject({
      status: 'BILLABLE_UNRATED',
      amount: null,
    });
  });

  it.each([
    ['SENT', { ...delivered, status: 'sent' }],
    ['unknown market', { ...delivered, recipient: '+80012345678' }],
    [
      'unknown category',
      { ...delivered, pricing: { ...delivered.pricing, category: 'future' } },
    ],
    ['wrong recipient correlation', { ...delivered, correlated: false }],
    [
      'free Service',
      {
        ...delivered,
        pricing: {
          category: 'service',
          pricing_model: 'PMP',
          type: 'free_customer_service',
          billable: false,
          subtype: 'free_tier',
        },
      },
    ],
  ])('does not create an outbound qualification from %s', (_case, evidence) => {
    expect(
      deriveMetaDeliveryQualification(message, billing, [evidence]),
    ).toBeNull();
  });

  it('refuses another account and contradictory authenticated pricing', () => {
    expect(
      deriveMetaDeliveryQualification(message, { ...billing, accountId: '2' }, [
        delivered,
      ]),
    ).toBeNull();
    expect(
      deriveMetaDeliveryQualification(message, billing, [
        delivered,
        {
          ...delivered,
          status: 'read',
          pricing: { ...delivered.pricing, billable: false },
        },
      ]),
    ).toBeNull();
  });

  it.each(['utility', 'authentication'])(
    'does not attribute aggregate tiers to a %s message',
    (category) => {
      const paid = observation(category);
      const callback = { ...delivered, pricing: paid.pricing };

      expect(
        deriveMetaDeliveryQualification(message, billing, [callback]),
      ).toBeNull();
      expect(
        deriveMetaDeliveryQualification(message, billing, [
          {
            country: 'MX',
            pricing_category: category,
            tier: '0:1000000',
            volume: 1,
            cost: 0.1565,
          },
        ]),
      ).toBeNull();
      expect(
        estimateMessagingCost(
          resolveEstimationBasis('META_DIRECT', 'OUTBOUND', [paid], []),
          [],
        ),
      ).toMatchObject({ status: 'BILLABLE_UNRATED', amount: null });
    },
  );

  it('still applies the exact tier from accredited individual qualification', () => {
    const paid = observation('utility');
    const original = qualify('marketing');
    const individual = {
      ...original,
      source: { ...original.source, kind: 'INVOICE_LINE' as const },
      scope: {
        ...original.scope,
        category: 'utility',
        volumeTier: '1-1000000',
      },
    };
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'OUTBOUND',
      [paid],
      [individual],
    );

    expect(
      estimateMessagingCost(basis, [
        {
          ...individual,
          id: 'utility-rate',
          amount: '0.1565',
          effectiveFrom,
          effectiveUntil: null,
        },
      ]),
    ).toMatchObject({
      status: 'ESTIMATED',
      amount: '0.1565',
      tariffId: 'utility-rate',
    });
  });
});

describe('Meta inbound accounting', () => {
  it('recognizes an exact processed receipt without creating a Service category or currency', () => {
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'INBOUND',
      [],
      [],
      receiptId,
    );

    expect(estimateMessagingCost(basis, [])).toMatchObject({
      status: 'FREE',
      classification: 'FREE',
      amount: '0',
      currency: null,
      category: null,
    });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis('META_DIRECT', 'INBOUND', [], []),
        [],
      ),
    ).toMatchObject({ status: 'INSUFFICIENT', amount: null });
  });

  it('does not waive potential Twilio inbound fees or hide an explicit contradiction', () => {
    const original = qualify('marketing');
    const billable = {
      ...original,
      scope: { ...original.scope, direction: 'INBOUND' as const },
    };

    expect(
      resolveEstimationBasis('TWILIO_HANDLING', 'INBOUND', [], [], receiptId)
        .classification,
    ).toBe('NO_EVIDENCE');
    expect(
      estimateMessagingCost(
        resolveEstimationBasis(
          'META_DIRECT',
          'INBOUND',
          [],
          [billable],
          receiptId,
        ),
        [],
      ),
    ).toMatchObject({ status: 'CONTRADICTORY', amount: null });
  });

  it('uses the same exact receipt correlation for estimation and read freshness', () => {
    const projection = messagingAccountingProjection(
      'SELECT * FROM authorized_message',
    );
    for (const sql of [selectMetaInboundCostReceipt, projection]) {
      expect(sql).toContain('receipt."workspaceId"=message."workspaceId"');
      expect(sql).toContain(
        'receipt."providerConnectionId"=message."providerConnectionId"',
      );
      expect(sql).toContain(
        'receipt."firstReceivedAt"=message."serverReceivedAt"',
      );
      expect(sql).toContain('receipt."processingState"=\'PROCESSED\'');
      expect(sql).toContain(
        'receipt."normalizedMetadata"->>\'externalAddressNormalized\'=conversation."externalAddressNormalized"',
      );
    }
    expect(projection).toContain(
      'COALESCE(scoped_receipts.ids,inbound_receipts.ids',
    );
    expect(selectMetaInboundCostReceipt).not.toMatch(/insert|update|delete/i);
  });
});

describe('Persisted Meta delivery qualification', () => {
  const setup = (
    visible: typeof message | undefined,
    tariffs: { sourceKind: string }[],
  ) => {
    const builder = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(visible),
      getQueryAndParameters: jest
        .fn()
        .mockReturnValue(['SELECT * FROM authorized_message', []]),
    };
    let fingerprint: string | undefined;
    const calls: { sql: string; values: unknown[] }[] = [];
    const query = jest.fn(async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      if (sql.includes('metaBillingEvidence')) return [{ billing }];
      if (sql.includes('inconnectMessagingProviderStatusEvent'))
        return [delivered];
      if (sql.includes('rate.source')) return tariffs;
      if (sql.includes('INSERT INTO')) {
        fingerprint ??= String(values[10]);

        return [{ id: evidenceId, fingerprint }];
      }
      throw new Error('Unexpected query');
    });
    const manager = {
      createQueryBuilder: jest.fn().mockReturnValue(builder),
      query,
    };
    const dataSource = {
      transaction: async (
        _isolation: string,
        action: (value: typeof manager) => Promise<unknown>,
      ) => action(manager),
    } as unknown as DataSource;
    const authorization = {
      canManageMessagingPricing: jest.fn().mockResolvedValue(true),
      canReadMessagingCosts: jest.fn().mockResolvedValue(true),
      applyConversationReadScope: jest.fn().mockResolvedValue(undefined),
    };
    const service = new MessagingAccountingCatalogService(
      dataSource,
      authorization as unknown as InconnectMessagingAuthorizationService,
    );

    return { service, calls, builder, authorization };
  };

  it('uses the current actor, stable evidence key and existing qualification insert on repetition', async () => {
    const { service, calls, authorization } = setup(message, [
      { sourceKind: 'PROVIDER_EXPORT' },
    ]);

    await expect(
      service.qualifyDeliveredMetaMessage(auth, messageId),
    ).resolves.toEqual({ id: evidenceId });
    await expect(
      service.qualifyDeliveredMetaMessage(auth, messageId),
    ).resolves.toEqual({ id: evidenceId });

    const writes = calls.filter(({ sql }) => sql.includes('INSERT INTO'));
    expect(writes).toHaveLength(2);
    expect(writes[0].sql).toContain(
      'ON CONFLICT ("workspaceId", "sourceKey") DO NOTHING',
    );
    expect(writes[0].sql).toContain('EXISTS (SELECT 1 FROM');
    expect(writes[0].values.slice(0, 5)).toEqual([
      workspaceId,
      connectionId,
      messageId,
      'META_DIRECT',
      'QUALIFICATION',
    ]);
    expect(writes[0].values[12]).toBe(memberId);
    expect(writes[1].values).toEqual(writes[0].values);
    expect(authorization.canManageMessagingPricing).toHaveBeenCalledTimes(4);
  });

  it('denies a message outside the authorized scope before looking up its evidence', async () => {
    const { service, calls, builder } = setup(undefined, []);

    await expect(
      service.qualifyDeliveredMetaMessage(auth, messageId),
    ).rejects.toThrow('Not Found');
    expect(builder.where).toHaveBeenCalledWith(
      'message."workspaceId" = :costWorkspace',
      { costWorkspace: workspaceId },
    );
    expect(calls).toEqual([]);
  });

  it.each([
    { tariffs: [] },
    { tariffs: [{ sourceKind: 'CONTRACT' }] },
    {
      tariffs: [
        { sourceKind: 'PROVIDER_EXPORT' },
        { sourceKind: 'PROVIDER_EXPORT' },
      ],
    },
  ])(
    'rejects missing, incompatible or ambiguous tariffs %# before writing',
    async ({ tariffs }) => {
      const { service, calls } = setup(message, tariffs);

      await expect(
        service.qualifyDeliveredMetaMessage(auth, messageId),
      ).rejects.toThrow('No unique public tariff');
      expect(calls.some(({ sql }) => sql.includes('INSERT INTO'))).toBe(false);
    },
  );
});
