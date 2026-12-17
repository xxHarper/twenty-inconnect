import { type DataSource, type QueryRunner } from 'typeorm';

import { AddInconnectAutomaticQualificationOriginFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797523200000-add-inconnect-automatic-qualification-origin';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { MessagingAutomaticCostService } from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost.service';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { MessagingCostRequestService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import { MessagingAutomaticCostJob } from 'src/modules/inconnect-messaging/jobs/messaging-automatic-cost.job';
import { type InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { type InconnectMessagingRealtimeRecipientService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-realtime-recipient.service';

const id = (suffix: number) =>
  `00000000-0000-4000-8000-0000000000${String(suffix).padStart(2, '0')}`;
const message = {
  id: id(1),
  workspaceId: id(2),
  providerConnectionId: id(3),
  providerMessageId: 'wamid.fixture',
  account: '100000000000000',
  transport: 'META',
  direction: 'OUTBOUND',
  status: 'READ',
};
const sourceId = id(4);
const receiptId = id(5);
const requestId = id(6);
const estimateId = id(7);
const qualificationId = id(8);
const auth = {
  workspace: { id: message.workspaceId },
  workspaceMemberId: id(9),
  userWorkspaceId: id(10),
} as UserWorkspaceAuthContext;
const from = '2026-10-01T06:00:00.000000Z';
const until = '2026-12-17T18:00:00.000000Z';
const deliveredAt = '2026-12-17T17:09:01.000004Z';
const currencyEvidence = {
  kind: 'META_GRAPH_WABA_CURRENCY',
  accountId: message.account,
  currency: 'MXN',
  graphVersion: 'v25.0',
  observedAt: '2026-12-17T16:00:00.000000Z',
  recordedByWorkspaceMemberId: auth.workspaceMemberId,
};
const sampleAmounts = { marketing: '0.7298', service: '0.1565' };

type IntentState =
  | 'COST_PENDING'
  | 'COST_PROCESSING'
  | 'COST_PROCESSED'
  | 'COST_FAILED';
type Intent = {
  id: string;
  source: string;
  processingState: IntentState;
  attemptCount: number;
  due: boolean;
  leaseToken: string | null;
};

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
}

function moneyWorker(category: string) {
  const facts: {
    id: string;
    payload: unknown;
    fingerprint: string;
    sourceKey: unknown;
    actor: unknown;
    origin: unknown;
  }[] = [];
  const revisions: {
    component: unknown;
    fingerprint: unknown;
    revision: string;
    values: unknown[];
  }[] = [];
  const original: Intent = {
    id: sourceId,
    source: 'META_RECEIPT',
    processingState: 'COST_PENDING',
    attemptCount: 0,
    due: true,
    leaseToken: null,
  };
  const intents = new Map([[original.id, original]]);
  const fixture = {
    sourceWorkspace: message.workspaceId,
    sourceConnection: message.providerConnectionId,
    billing: currencyEvidence as typeof currencyEvidence | null,
    recipient: '+525512345678',
    correlated: true,
    kind: 'delivered',
    billable: true,
    contradictory: false,
    ambiguousRates: false,
    failEstimate: false,
    beforeEstimate: () => Promise.resolve(),
  };
  const scope = {
    market: 'MX',
    category,
    pricingModel: 'PMP',
    pricingType: 'regular',
    volumeTier: 'NOT_APPLICABLE',
    contract: 'PUBLIC',
    direction: 'OUTBOUND',
    currency: 'MXN',
  };
  const matchesScope = (value: unknown) =>
    typeof value === 'object' &&
    value !== null &&
    Object.entries(scope).every(
      ([key, field]) => Reflect.get(value, key) === field,
    );
  const tariff = {
    scope,
    component: 'META_DIRECT',
    version: 'published-fixture',
    amount: sampleAmounts[category as keyof typeof sampleAmounts],
    effectiveFrom: from,
    effectiveUntil: null,
    source: {
      kind: 'PROVIDER_EXPORT',
      reference: 'published-fixture',
      item: category,
      observedAt: from,
    },
  };
  const scoped = jest.fn(async () => undefined);
  const financial = jest.fn(async () => true);
  const authorization = {
    canReadMessagingCosts: financial,
    canManageMessagingPricing: financial,
    applyConversationReadScope: scoped,
  } as unknown as InconnectMessagingAuthorizationService;
  const recipientService = {
    getCandidateAuthContexts: jest.fn(async () => [auth]),
  } as unknown as InconnectMessagingRealtimeRecipientService;

  let messageLock = Promise.resolve();
  const externalQuery = jest.fn(async (sql: string, values: unknown[]) => {
    if (sql.includes('selected AS MATERIALIZED')) {
      if (
        intents.has(requestId) ||
        original.processingState === 'COST_PROCESSED'
      )
        return [{ queued: 0, alreadyRequested: 1 }];
      intents.set(requestId, {
        id: requestId,
        source: 'HUMAN_REQUEST',
        processingState: 'COST_PROCESSING',
        attemptCount: 0,
        due: true,
        leaseToken: null,
      });

      return [{ queued: 1, alreadyRequested: 0 }];
    }
    if (sql.includes('WITH due AS')) {
      const claim = [...intents.values()].find(
        (intent) =>
          intent.due &&
          intent.processingState ===
            (values[3] ? 'COST_PENDING' : 'COST_PROCESSING'),
      );

      if (claim === undefined) return [];

      claim.due = false;
      claim.leaseToken = String(values[0]);
      claim.processingState = 'COST_PROCESSING';
      claim.attemptCount++;

      return [
        { ...claim, workspaceId: message.workspaceId, aggregateId: message.id },
      ];
    }
    if (sql.includes('WITH released')) {
      const claim = intents.get(String(values[0]));
      if (claim?.leaseToken !== values[1] || claim === undefined) return [];

      claim.leaseToken = null;
      claim.processingState = values[2] as IntentState;

      return [{ id: claim.id }];
    }
    throw new Error(`Unexpected external SQL ${sql}`);
  });

  const query = jest.fn();
  const transaction = async (
    mode: string | ((manager: unknown) => Promise<unknown>),
    callback?: (manager: unknown) => Promise<unknown>,
  ) => {
    let release: (() => void) | undefined;
    let snapshot: { facts: number; revisions: number } | undefined;
    const lockMessage = async () => {
      const previous = messageLock;
      messageLock = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      snapshot = { facts: facts.length, revisions: revisions.length };
    };
    const applyClaim = (values: unknown[]) => {
      original.processingState = 'COST_PROCESSING';
      original.leaseToken = String(values[1]);
    };
    const manager = {
      queryRunner: { isTransactionActive: true },
      createQueryBuilder: () => makeScope(lockMessage),
      query: async (sql: string, values: unknown[] = []) => {
        query(sql, values);
        if (sql.startsWith('SET LOCAL') || sql.includes('WITH siblings AS'))
          return [];
        if (sql.includes('pg_try_advisory_xact_lock'))
          return [{ locked: true }];
        if (
          sql.includes('SELECT "workspaceId","aggregateId","immutablePayload"')
        ) {
          return [
            {
              workspaceId: message.workspaceId,
              aggregateId: message.id,
              immutablePayload: {
                source: 'HUMAN_REQUEST',
                sourceId,
                workspaceMemberId: auth.workspaceMemberId,
                userWorkspaceId: auth.userWorkspaceId,
              },
            },
          ];
        }
        if (sql.includes('SELECT "processingState","availableAt"'))
          return [{ ...original }];
        if (
          sql.includes('WHERE id=$1') &&
          sql.includes('SET\n         "processingState"=\'COST_PROCESSING\'')
        ) {
          applyClaim(values);
          return [];
        }
        if (sql.includes('SELECT "immutablePayload"')) {
          return [
            {
              immutablePayload: {
                connectionId: fixture.sourceConnection,
                source: original.source,
                sourceId: receiptId,
              },
            },
          ];
        }
        if (
          sql.includes('AND intent."deduplicationKey"') &&
          !sql.includes('INSERT INTO')
        ) {
          if (sql.endsWith('FOR UPDATE OF message')) await lockMessage();
          return fixture.sourceWorkspace === message.workspaceId &&
            fixture.sourceConnection === message.providerConnectionId
            ? [{ ...message, costIntentId: sourceId }]
            : [];
        }
        if (
          sql.includes('connection)->') &&
          sql.includes('metaBillingEvidence')
        ) {
          expect(values).toEqual([
            message.providerConnectionId,
            message.workspaceId,
            message.account,
          ]);
          return [{ billing: fixture.billing }];
        }
        const pricing = {
          billable: fixture.billable,
          category,
          pricing_model: 'PMP',
          type: fixture.billable ? 'regular' : 'free_customer_service',
        };
        const deliveries = [
          { receiptId, kind: fixture.kind, occurredAt: deliveredAt, pricing },
          ...(fixture.contradictory
            ? [
                {
                  receiptId: id(11),
                  kind: 'read',
                  occurredAt: deliveredAt,
                  pricing: {
                    ...pricing,
                    billable: false,
                    type: 'free_customer_service',
                  },
                },
              ]
            : []),
        ];
        if (sql.includes('SELECT receipt.id AS "receiptId"')) {
          return deliveries;
        }
        if (sql.includes('AS correlated')) {
          return deliveries.map(({ receiptId, kind, occurredAt, pricing }) => ({
            receiptId,
            status: kind,
            deliveredAt: occurredAt,
            recipient: fixture.recipient,
            correlated: fixture.correlated,
            pricing,
          }));
        }
        if (sql.includes('SELECT e.id, e.payload')) return [...facts];
        if (sql.includes('AS "sourceKind"')) {
          if (
            !matchesScope(JSON.parse(String(values[2]))) ||
            values[3] !== deliveredAt
          )
            return [];
          const matches = [{ sourceKind: 'PROVIDER_EXPORT' }];
          return fixture.ambiguousRates ? [...matches, ...matches] : matches;
        }
        if (
          sql.includes('INSERT INTO core."inconnectMessagingFinancialEvidence"')
        ) {
          const technical = sql.includes('"automaticOutboxEventId"');
          if (technical) {
            expect(sql).toContain('visible."costIntentId"=$14');
            expect(values[13]).toBe(sourceId);
          }
          const prior = facts.find(({ sourceKey }) => sourceKey === values[9]);
          if (prior !== undefined) return [prior];
          const fact = {
            id: qualificationId,
            payload: JSON.parse(String(values[8])),
            fingerprint: String(values[10]),
            sourceKey: values[9],
            actor: values[12],
            origin: technical ? values[13] : null,
          };
          facts.push(fact);
          if (!technical) expect(sql).not.toContain('"automaticOutboxEventId"');
          return [fact];
        }
        if (sql.includes('SELECT rate.id')) {
          const candidates: { scope: unknown }[] = JSON.parse(
            String(values[2]),
          );
          return candidates.some((candidate) => matchesScope(candidate.scope))
            ? [{ id: estimateId, tariff }]
            : [];
        }
        if (sql.includes('SELECT DISTINCT ON')) return revisions.slice(-1);
        if (sql.includes('INSERT INTO core."inconnectMessagingCostEstimate"')) {
          await fixture.beforeEstimate();
          if (fixture.failEstimate)
            throw new Error('Interrupted before estimate');
          const revision = String(1 + revisions.length);
          revisions.push({
            component: values[0],
            fingerprint: values[10],
            revision,
            values,
          });
          return [{ revision }];
        }
        if (sql.includes('WITH completed')) {
          return (values[0] as string[]).map((intentId) => {
            const row = intents.get(intentId);
            if (row !== undefined) {
              row.processingState = (values[2] as string[]).includes(row.id)
                ? 'COST_PROCESSED'
                : 'COST_FAILED';
              row.leaseToken = null;
            }
            return { id: intentId };
          });
        }
        if (
          sql.includes('SET\n         "processingState"=\'COST_PROCESSED\'')
        ) {
          original.processingState = 'COST_PROCESSED';
          original.leaseToken = null;
          return [];
        }
        throw new Error(`Unexpected transaction SQL ${sql}`);
      },
    };
    const run = typeof mode === 'function' ? mode : callback;
    try {
      return await run?.(manager);
    } catch (error) {
      if (snapshot !== undefined) {
        facts.splice(snapshot.facts);
        revisions.splice(snapshot.revisions);
      }
      throw error;
    } finally {
      release?.();
    }
  };

  function makeScope(lock?: () => Promise<void>) {
    let locked = false;
    const builder = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockImplementation(function (this: unknown) {
        locked = true;

        return this;
      }),
      getRawOne: async () => {
        if (locked) await lock?.();
        return message;
      },
      getQueryAndParameters: () => ['SELECT visible fixture_scope', []],
    };

    return builder;
  }

  const dataSource = {
    manager: { createQueryBuilder: () => makeScope() },
    query: externalQuery,
    transaction,
  } as unknown as DataSource;
  const estimation = new MessagingCostEstimationService(
    dataSource,
    authorization,
  );
  const requests = new MessagingCostRequestService(
    dataSource,
    authorization,
    recipientService,
    estimation,
  );
  const automatic = new MessagingAutomaticCostService(
    dataSource,
    estimation,
    requests,
    {} as MessageQueueService,
  );
  const worker = new MessagingAutomaticCostJob(automatic);
  const catalog = new MessagingAccountingCatalogService(
    dataSource,
    authorization,
  );
  const administrative = jest.fn(
    catalog.qualifyDeliveredMetaMessage.bind(catalog),
  );
  const request = () =>
    requests.request(auth, { messageId: message.id, from, until });
  const makeDue = (key: string) => {
    const intent = intents.get(key);
    if (intent !== undefined) intent.due = true;
  };

  return {
    worker,
    request,
    makeDue,
    facts,
    revisions,
    original,
    intents,
    query,
    fixture,
    administrative,
    financial,
    scoped,
  };
}

describe('Delivery qualification through the hybrid Messaging cost worker', () => {
  const flag = process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS;

  beforeEach(() => {
    process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS = 'true';
  });
  afterEach(() => {
    if (flag === undefined)
      delete process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS;
    else process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS = flag;
  });

  it.each([
    ['marketing', 'periodic', '0.7298'],
    ['service', 'periodic', '0.1565'],
    ['marketing', 'on demand', '0.7298'],
    ['service', 'on demand', '0.1565'],
  ])(
    'qualifies %s through %s at the exact tariff',
    async (category, pathway, amount) => {
      const h = moneyWorker(category);
      if (pathway === 'periodic') {
        await h.worker.handlePeriodic();
        expect(h.financial).not.toHaveBeenCalled();
      } else {
        await expect(h.request()).resolves.toMatchObject({ queued: 1 });
        await h.worker.handle();
        expect(h.scoped).toHaveBeenCalled();
      }
      expect(h.administrative).not.toHaveBeenCalled();
      expect(h.facts).toHaveLength(1);
      expect(h.facts[0]).toMatchObject({
        actor: null,
        origin: sourceId,
        payload: {
          classification: 'BILLABLE',
          effectiveAt: deliveredAt,
          scope: {
            market: 'MX',
            category,
            currency: 'MXN',
            volumeTier: 'NOT_APPLICABLE',
          },
          source: { item: expect.stringContaining(receiptId) },
        },
      });
      expect(h.revisions).toHaveLength(1);
      expect(h.revisions[0].values.slice(0, 8)).toEqual([
        'META_DIRECT',
        'BILLABLE',
        'ESTIMATED',
        amount,
        'MXN',
        category,
        deliveredAt,
        estimateId,
      ]);
      expect(
        JSON.parse(String(h.revisions[0].values[9])).qualificationIds,
      ).toEqual([qualificationId]);
      expect(h.revisions[0].values[11]).toBe(
        pathway === 'periodic' ? null : auth.workspaceMemberId,
      );
      expect(h.original.processingState).toBe('COST_PROCESSED');
      expect(
        h.query.mock.calls.every(
          ([sql]) => !sql.includes('UPDATE core."inconnectMessagingMessage"'),
        ),
      ).toBe(true);
    },
  );

  it('converges after periodic and on-demand attempts overlap and the receipt intent is replayed', async () => {
    const h = moneyWorker('marketing');
    const estimating = deferred();
    const unblock = deferred();
    h.fixture.beforeEstimate = () => {
      estimating.resolve();
      return unblock.promise;
    };
    const periodic = h.worker.handlePeriodic();
    await estimating.promise;

    await h.request();
    await h.worker.handle();
    expect(h.intents.get(requestId)?.processingState).toBe('COST_PROCESSING');
    unblock.resolve();
    await periodic;
    h.makeDue(requestId);
    await h.worker.handle();
    expect(h.intents.get(requestId)?.processingState).toBe('COST_PROCESSED');

    h.original.processingState = 'COST_PENDING';
    h.makeDue(sourceId);
    await h.worker.handlePeriodic();
    expect(h.facts).toHaveLength(1);
    expect(h.revisions).toHaveLength(1);
    expect(h.intents.size).toBe(2);
  });

  it('converges with a concurrent administrative derivation and retains the first provenance', async () => {
    const h = moneyWorker('service');
    const estimating = deferred();
    const unblock = deferred();
    h.fixture.beforeEstimate = () => {
      estimating.resolve();
      return unblock.promise;
    };
    const periodic = h.worker.handlePeriodic();
    await estimating.promise;
    const administrative = h.administrative(auth, message.id);
    unblock.resolve();

    await expect(administrative).resolves.toEqual({ id: qualificationId });
    await periodic;
    expect(h.facts).toHaveLength(1);
    expect(h.facts[0].origin).toBe(sourceId);
    expect(h.revisions).toHaveLength(1);
  });

  it('rolls back qualification on interruption and recovery commits exactly once', async () => {
    const h = moneyWorker('service');
    h.fixture.failEstimate = true;
    await h.worker.handlePeriodic();
    expect(h.facts).toHaveLength(0);
    expect(h.revisions).toHaveLength(0);
    expect(h.original.processingState).toBe('COST_PROCESSING');

    h.fixture.failEstimate = false;
    h.makeDue(sourceId);
    await h.worker.handle();
    expect(h.facts).toHaveLength(1);
    expect(h.revisions).toHaveLength(1);
    expect(h.original.processingState).toBe('COST_PROCESSED');
    expect(h.original.attemptCount).toBe(2);
  });

  it.each([
    ['missing currency', { billing: null }],
    [
      'incompatible currency',
      { billing: { ...currencyEvidence, currency: 'USD' } },
    ],
    [
      'different WABA',
      { billing: { ...currencyEvidence, accountId: '100000000000001' } },
    ],
    ['unknown market', { recipient: '+12025550123' }],
    ['uncorrelated recipient', { correlated: false }],
    ['ambiguous tariffs', { ambiguousRates: true }],
    ['contradictory pricing', { contradictory: true }],
    ['sent without delivery', { kind: 'sent' }],
  ])('preserves conservative results with %s', async (_scenario, overrides) => {
    const h = moneyWorker('marketing');
    Object.assign(h.fixture, overrides);
    await h.worker.handlePeriodic();
    expect(h.facts).toHaveLength(0);
    expect(h.revisions).toHaveLength(1);
    expect(h.revisions[0].values[3]).toBeNull();
    if (!h.fixture.contradictory && h.fixture.kind === 'delivered')
      expect(h.revisions[0].values[2]).toBe('BILLABLE_UNRATED');
  });

  it.each(['utility', 'authentication'])(
    'preserves %s without individual tier evidence',
    async (category) => {
      const h = moneyWorker(category);
      await h.worker.handlePeriodic();
      expect(h.facts).toHaveLength(0);
      expect(h.revisions[0].values.slice(1, 4)).toEqual([
        'BILLABLE',
        'BILLABLE_UNRATED',
        null,
      ]);
    },
  );

  it.each(['sourceWorkspace', 'sourceConnection'] as const)(
    'rejects a mismatched %s',
    async (key) => {
      const h = moneyWorker('marketing');
      h.fixture[key] = id(12);
      await h.worker.handlePeriodic();
      expect(h.facts).toHaveLength(0);
      expect(h.revisions).toHaveLength(0);
      expect(h.original.processingState).toBe('COST_FAILED');
    },
  );
});

it('scopes the technical evidence FK and avoids capturing technical qualification twice', async () => {
  const query = jest.fn();
  const runner = { query } as unknown as QueryRunner;
  const command =
    new AddInconnectAutomaticQualificationOriginFastInstanceCommand();
  await command.up(runner);
  const up = String(query.mock.calls[0][0]);
  expect(up).toContain(
    'FOREIGN KEY ("automaticOutboxEventId","workspaceId","messageId")',
  );
  expect(up).toContain('AND NEW."automaticOutboxEventId" IS NULL');
  expect(up).toContain('SELECT tgenabled INTO STRICT previous_mode');
  expect(up).toContain("WHEN 'D' THEN ALTER TABLE");
  await command.down(runner);
  const down = String(query.mock.calls[1][0]);
  expect(down).toContain('roll back code only');
  expect(down).not.toContain('AND NEW."automaticOutboxEventId" IS NULL');
});
