import { compareMessagingAggregate } from 'src/modules/inconnect-messaging/accounting/compare-messaging-aggregate';
import {
  estimateMessagingCost,
  resolveEstimationBasis,
  type MetaPricingObservation,
} from 'src/modules/inconnect-messaging/accounting/estimate-messaging-cost';
import {
  billingInstant,
  messageFinancialEvidenceSchema,
  providerAggregateSchema,
  type Qualification,
  type TariffScope,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import {
  monetaryDecimal,
  subtractMonetaryDecimals,
} from 'src/modules/inconnect-messaging/accounting/messaging-money';
import { normalizeTwilioMessagingPrice } from 'src/modules/inconnect-messaging/accounting/normalize-twilio-messaging-price';

const instant = billingInstant.parse('2026-12-15T22:15:10.000004Z');
const start = billingInstant.parse('2026-12-15T22:15:10.000003Z');
const end = billingInstant.parse('2026-12-15T22:15:10.000005Z');
const scope: TariffScope = {
  market: 'US',
  category: 'utility',
  pricingModel: 'PMP',
  pricingType: 'regular',
  volumeTier: 'FIXTURE',
  contract: 'fixture-contract',
  direction: 'OUTBOUND',
  currency: 'USD',
};
const acct = `AC${'a'.repeat(32)}`;
const sid = `SM${'b'.repeat(32)}`;
const fixtureSource = {
  kind: 'CONTRACT' as const,
  reference: 'fixture/accounting',
  item: 'fixture-001',
  observedAt: instant,
};
const qualification: Qualification = {
  kind: 'QUALIFICATION',
  component: 'META_DIRECT',
  scope,
  classification: null,
  effectiveAt: null,
  source: fixtureSource,
  providerAccountId: '1',
  providerMessageId: 'wamid.fixture',
};
const tariff = {
  id: 'fixture-1',
  component: 'META_DIRECT' as const,
  scope,
  amount: '0.123456789012',
  effectiveFrom: start,
  effectiveUntil: end,
};
const paid: MetaPricingObservation = {
  receiptId: 'pricedFixture',
  kind: 'delivered',
  occurredAt: instant,
  pricing: {
    category: 'utility',
    pricing_model: 'PMP',
    type: 'regular',
    billable: true,
  },
};

describe('Messaging cost engine with fictional tariffs', () => {
  it.each(['marketing', 'utility', 'authentication'])(
    'prices %s only with matching accredited market, tier and validity',
    (category) => {
      const scoped = { ...scope, category };
      const basis = resolveEstimationBasis(
        'META_DIRECT',
        'OUTBOUND',
        [{ ...paid, pricing: { ...paid.pricing, category } }],
        [{ ...qualification, scope: scoped }],
      );

      expect(
        estimateMessagingCost(basis, [{ ...tariff, scope: scoped }]),
      ).toMatchObject({
        status: 'ESTIMATED',
        classification: 'BILLABLE',
        amount: tariff.amount,
        tariffId: tariff.id,
      });
      expect(
        estimateMessagingCost(basis, [
          { ...tariff, scope: { ...scoped, market: 'MX' } },
        ]),
      ).toMatchObject({ status: 'BILLABLE_UNRATED', amount: null });
    },
  );

  it('preserves half-open validity and rejects an ambiguous rate', () => {
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'OUTBOUND',
      [paid],
      [qualification],
    );

    expect(
      estimateMessagingCost({ ...basis, effectiveAt: start }, [tariff]).status,
    ).toBe('ESTIMATED');
    expect(
      estimateMessagingCost({ ...basis, effectiveAt: end }, [tariff]).status,
    ).toBe('BILLABLE_UNRATED');
    expect(
      estimateMessagingCost(basis, [
        tariff,
        { ...tariff, id: 'fixture-2', amount: '0.000000000001' },
      ]),
    ).toMatchObject({ status: 'CONTRADICTORY', amount: null });
    expect(
      estimateMessagingCost(basis, [
        { ...tariff, id: 'fixture-correction', amount: '0.000000000002' },
      ]),
    ).toMatchObject({
      tariffId: 'fixture-correction',
      amount: '0.000000000002',
    });
  });

  it('retains provider classification while an accredited market or date conflicts', () => {
    const competing = { ...qualification, scope: { ...scope, market: 'MX' } };
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'OUTBOUND',
      [paid],
      [qualification, competing],
    );

    expect(estimateMessagingCost(basis, [tariff])).toMatchObject({
      classification: 'BILLABLE',
      status: 'CONTRADICTORY',
      amount: null,
    });
  });

  it('estimates accredited Meta Utility free as zero with no invented currency', () => {
    const free = {
      ...paid,
      pricing: {
        ...paid.pricing,
        type: 'free_customer_service',
        billable: false,
      },
    };
    const basis = resolveEstimationBasis(
      'META_DIRECT',
      'OUTBOUND',
      [free, { ...free, kind: 'read' }, free],
      [],
    );

    expect(estimateMessagingCost(basis, [tariff])).toMatchObject({
      status: 'FREE',
      amount: '0',
      currency: null,
    });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis('META_DIRECT', 'OUTBOUND', [free, paid], []),
        [tariff],
      ),
    ).toMatchObject({ status: 'CONTRADICTORY', amount: null });
  });

  it('keeps historical absence, unknown observations and statuses without a billable effective date distinct', () => {
    expect(
      estimateMessagingCost(
        resolveEstimationBasis('META_DIRECT', 'OUTBOUND', [], []),
        [],
      ),
    ).toMatchObject({
      status: 'INSUFFICIENT',
      classification: 'NO_EVIDENCE',
      amount: null,
    });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis(
          'META_DIRECT',
          'OUTBOUND',
          [{ ...paid, pricing: {} }],
          [],
        ),
        [],
      ),
    ).toMatchObject({
      status: 'INSUFFICIENT',
      classification: 'UNKNOWN',
      amount: null,
    });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis(
          'META_DIRECT',
          'OUTBOUND',
          [{ ...paid, kind: 'sent' }],
          [qualification],
        ),
        [tariff],
      ),
    ).toMatchObject({ status: 'BILLABLE_UNRATED', amount: null });
  });

  it('retains one equivalent estimate despite duplicate and reordered callbacks', () => {
    const read = { ...paid, kind: 'read', occurredAt: end };
    const first = estimateMessagingCost(
      resolveEstimationBasis(
        'META_DIRECT',
        'OUTBOUND',
        [paid, read],
        [qualification],
      ),
      [tariff],
    );
    const later = estimateMessagingCost(
      resolveEstimationBasis(
        'META_DIRECT',
        'OUTBOUND',
        [read, paid, paid],
        [qualification],
      ),
      [tariff],
    );

    expect(first).toEqual(later);
    expect(first.status).toBe('ESTIMATED');
  });

  it('treats Meta passthrough and Twilio handling independently', () => {
    const passthrough: Qualification = {
      ...qualification,
      component: 'META_PASSTHROUGH',
      classification: 'FREE',
    };
    const handling: Qualification = {
      ...qualification,
      component: 'TWILIO_HANDLING',
      classification: 'BILLABLE',
      effectiveAt: instant,
    };

    expect(
      estimateMessagingCost(
        resolveEstimationBasis(
          'META_PASSTHROUGH',
          'OUTBOUND',
          [],
          [passthrough],
        ),
        [],
      ),
    ).toMatchObject({ amount: '0' });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis('TWILIO_HANDLING', 'OUTBOUND', [], [handling]),
        [{ ...tariff, component: 'TWILIO_HANDLING' }],
      ),
    ).toMatchObject({ amount: tariff.amount });
    expect(
      estimateMessagingCost(
        resolveEstimationBasis('TWILIO_HANDLING', 'OUTBOUND', [], []),
        [],
      ),
    ).toMatchObject({ amount: null });
  });

  it('never uses binary floating point for prices or exact differences', () => {
    expect(
      subtractMonetaryDecimals(
        '10000000000000000.000000000009',
        '10000000000000000.000000000008',
      ),
    ).toBe('0.000000000001');
    expect(subtractMonetaryDecimals('0.100000000001', '0.300000000002')).toBe(
      '-0.200000000001',
    );
    expect(monetaryDecimal.safeParse('0.0000000000001').success).toBe(false);
  });

  it('keeps Twilio Message price unallocated and distinguishes unavailable and unexplained positive amounts', () => {
    const resource = {
      sid,
      account_sid: acct,
      api_version: '2010-04-01',
      price: '-0.010010',
      price_unit: 'usd',
    };

    expect(
      normalizeTwilioMessagingPrice(resource, fixtureSource),
    ).toMatchObject({
      kind: 'OBSERVED',
      component: 'TWILIO_COMBINED',
      amount: '0.01001',
      currency: 'USD',
      coverage: 'UNVERIFIED',
      providerAmount: '-0.01001',
    });
    expect(
      normalizeTwilioMessagingPrice(
        { ...resource, price: null },
        fixtureSource,
      ),
    ).toBeNull();
    expect(
      normalizeTwilioMessagingPrice(
        { ...resource, price: '0.010010' },
        fixtureSource,
      ),
    ).toMatchObject({ amount: null, providerAmount: '0.01001' });
  });

  it('compares aggregated invoices only at the same billing scope and with a complete population', () => {
    const aggregate = providerAggregateSchema.parse({
      source: { ...fixtureSource, kind: 'META_PRICING_ANALYTICS' },
      providerAccountId: 'fixture-account',
      component: 'META_DIRECT',
      periodFrom: start,
      periodUntil: end,
      granularity: 'DAILY',
      dimensions: { pricingCategory: 'utility', country: 'US' },
      amount: '0.100000000002',
      currency: 'USD',
      volume: '2',
    });
    const estimate = { ...aggregate, amount: '0.1', complete: true };

    expect(compareMessagingAggregate(estimate, aggregate)).toEqual({
      state: 'COMPARED',
      difference: '0.000000000002',
    });
    expect(
      compareMessagingAggregate({ ...estimate, complete: false }, aggregate),
    ).toEqual({ state: 'INCOMPLETE_POPULATION', difference: null });
    expect(
      compareMessagingAggregate({ ...estimate, currency: 'MXN' }, aggregate),
    ).toEqual({ state: 'SCOPE_CONFLICT', difference: null });
  });

  it('rejects a tariff quote as observed evidence and Analytics as an individual reconciliation', () => {
    const observation = {
      kind: 'OBSERVED',
      component: 'META_DIRECT',
      providerMessageId: 'wamid.fixture',
      providerAccountId: 'fixture-account',
      amount: '0.01',
      currency: 'USD',
      coverage: 'COMPONENT',
      source: fixtureSource,
    };

    expect(messageFinancialEvidenceSchema.safeParse(observation).success).toBe(
      false,
    );
    expect(
      messageFinancialEvidenceSchema.safeParse({
        ...observation,
        kind: 'RECONCILED',
        source: { ...fixtureSource, kind: 'META_PRICING_ANALYTICS' },
      }).success,
    ).toBe(false);
    expect(
      messageFinancialEvidenceSchema.safeParse({
        ...observation,
        kind: 'RECONCILED',
        source: { ...fixtureSource, kind: 'INVOICE_LINE' },
      }).success,
    ).toBe(true);
  });
});
