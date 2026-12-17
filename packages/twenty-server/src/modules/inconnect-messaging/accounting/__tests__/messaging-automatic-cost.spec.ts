import { MODULE_METADATA } from '@nestjs/common/constants';
import { Test, type TestingModule } from '@nestjs/testing';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';

import { AddInconnectMessagingAutomaticCostsFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797462000000-add-inconnect-messaging-automatic-costs';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  MessageQueue,
  PROCESS_METADATA,
  PROCESSOR_METADATA,
} from 'src/engine/core-modules/message-queue/message-queue.constants';
import { getQueueToken } from 'src/engine/core-modules/message-queue/utils/get-queue-token.util';
import {
  MESSAGING_AUTOMATIC_COST_JOB,
  MessagingAutomaticCostService,
} from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost.service';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { MessagingCostRequestService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import { InconnectMessagingOutboxRecoveryCronCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-outbox-recovery.cron.command';
import { type MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { InconnectMessagingModule } from 'src/modules/inconnect-messaging/inconnect-messaging.module';
import { InconnectMessagingOutboxRecoveryCronJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-outbox-recovery.cron.job';
import { MessagingAutomaticCostJob } from 'src/modules/inconnect-messaging/jobs/messaging-automatic-cost.job';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { InconnectMessagingOutboxService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';

const message = {
  id: '00000000-0000-4000-8000-000000000001',
  workspaceId: '00000000-0000-4000-8000-000000000002',
  providerConnectionId: '00000000-0000-4000-8000-000000000003',
  direction: 'OUTBOUND',
  transport: 'META',
  providerMessageId: 'wamid.fixture',
  account: 'fixture-account',
};
const intentId = '00000000-0000-4000-8000-000000000004';
const receiptId = '00000000-0000-4000-8000-000000000005';
const leaseToken = '00000000-0000-4000-8000-000000000006';
const effectiveAt = '2026-12-15T22:15:10.000004Z';
const paid = {
  receiptId,
  kind: 'delivered',
  occurredAt: effectiveAt,
  pricing: {
    billable: true,
    category: 'utility',
    pricing_model: 'PMP',
    type: 'regular',
  },
};
const free = {
  ...paid,
  pricing: { ...paid.pricing, billable: false, type: 'free_customer_service' },
};
const scope = {
  market: 'MX',
  category: 'utility',
  pricingModel: 'PMP',
  pricingType: 'regular',
  volumeTier: 'FIXTURE',
  contract: 'fixture',
  direction: 'OUTBOUND',
  currency: 'MXN',
};
const source = {
  kind: 'CONTRACT',
  reference: 'fixture/contract',
  item: 'qualification',
  observedAt: effectiveAt,
};
const qualification = {
  id: '00000000-0000-4000-8000-000000000007',
  payload: {
    kind: 'QUALIFICATION',
    component: 'META_DIRECT',
    providerAccountId: message.account,
    providerMessageId: message.providerMessageId,
    scope,
    source,
    effectiveAt: null,
    classification: null,
  },
};
const rate = {
  id: '00000000-0000-4000-8000-000000000008',
  tariff: {
    scope,
    source,
    component: 'META_DIRECT',
    version: 'fixture-v1',
    amount: '0.123456789012',
    effectiveFrom: '2026-12-15T22:15:10.000003Z',
    effectiveUntil: '2026-12-15T22:15:10.000005Z',
  },
};

describe('Messaging automatic cost capture schema', () => {
  it('captures new rows and correlated evidence independent of delivery projection, with activation off initially', async () => {
    const query = jest.fn();
    const migration =
      new AddInconnectMessagingAutomaticCostsFastInstanceCommand();
    const runner = { query } as unknown as QueryRunner;

    await migration.up(runner);

    const sql: string = query.mock.calls[0][0];

    expect(sql).toContain('AFTER INSERT ON core."inconnectMessagingMessage"');
    expect(sql).toContain('AND NEW."eventKind"=\'STATUS_CALLBACK\'');
    expect(sql).toContain('event."webhookReceiptId"=NEW.id');
    expect(sql).not.toContain('appliedToProjection');
    expect(sql).toContain("WHEN (NEW.kind='QUALIFICATION'");
    expect(sql).toContain('ON CONFLICT ("deduplicationKey") DO NOTHING');
    expect(sql.match(/DISABLE TRIGGER/g)).toHaveLength(3);
    expect(sql).not.toContain('ON core."inconnectMessagingCostRate"');

    await migration.down(runner);
    expect(query.mock.calls[1][0]).toContain('roll back code only');
  });
});

describe('Messaging automatic costs worker composition', () => {
  const queue = { add: jest.fn() };
  const publication = { recoverPublishableEvents: jest.fn() };
  const authorization = {
    canReadMessagingCosts: jest.fn(),
    canManageMessagingPricing: jest.fn(),
    applyConversationReadScope: jest.fn(),
  };
  const query = jest.fn<Promise<unknown>, [string, unknown[]?]>();
  const manager = {
    query,
    queryRunner: { isTransactionActive: true },
    createQueryBuilder: jest.fn(),
  };
  const dataSource = {
    query: jest.fn<Promise<unknown>, [string, unknown[]?]>(),
    transaction: jest.fn(
      (
        level: string | ((current: typeof manager) => Promise<unknown>),
        work?: (current: typeof manager) => Promise<unknown>,
      ) => (typeof level === 'function' ? level : work)?.(manager),
    ),
  };
  const originalFlag = process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS;
  const claim = { id: intentId, attemptCount: 1, leaseToken };
  let testingModule: TestingModule;
  let scopeRows: unknown[];
  let observations: unknown[];
  let qualifications: unknown[];
  let rates: unknown[];
  let latest: unknown[];
  let loseCompletion: boolean;
  let canTakePeriodicLock: boolean;
  let siblingIds: string[];

  beforeEach(async () => {
    process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS = 'true';
    scopeRows = [message];
    observations = [];
    qualifications = [];
    rates = [];
    latest = [];
    loseCompletion = false;
    canTakePeriodicLock = true;
    siblingIds = [];
    authorization.canReadMessagingCosts.mockReset();
    authorization.canManageMessagingPricing.mockReset();
    dataSource.query.mockReset().mockResolvedValue([]);
    queue.add.mockReset().mockResolvedValue(undefined);
    publication.recoverPublishableEvents.mockReset().mockResolvedValue(0);
    query.mockImplementation(async (sql, values) => {
      if (sql.includes('pg_try_advisory_xact_lock'))
        return [{ locked: canTakePeriodicLock }];
      if (sql.includes('WITH siblings'))
        return siblingIds.map((id) => ({ id }));
      if (sql.includes('SELECT "immutablePayload"')) {
        return [
          {
            immutablePayload: {
              connectionId: message.providerConnectionId,
              source: 'META_RECEIPT',
              sourceId: receiptId,
            },
          },
        ];
      }
      if (sql.endsWith('FOR UPDATE OF message')) return scopeRows;
      if (sql.includes("jsonb_build_object('connectionId'")) return scopeRows;
      if (sql.includes('SELECT receipt.id')) return observations;
      if (sql.includes('SELECT e.id, e.payload')) return qualifications;
      if (sql.includes('SELECT rate.id')) return rates;
      if (sql.includes('SELECT DISTINCT ON')) return latest;
      if (sql.includes('INSERT INTO'))
        return [{ revision: '10000000000000001' }];
      if (sql.includes('WITH completed')) {
        if (loseCompletion)
          throw new Error('simulated interrupted transaction');

        return (values?.[0] as string[]).map((id) => ({ id }));
      }

      return [];
    });

    const registered: unknown[] = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      InconnectMessagingModule,
    );
    const financialProviders = [
      MessagingAutomaticCostService,
      MessagingAutomaticCostJob,
      MessagingCostEstimationService,
      InconnectMessagingOutboxRecoveryCronJob,
    ];

    expect(registered).toEqual(expect.arrayContaining(financialProviders));
    testingModule = await Test.createTestingModule({
      providers: [
        ...financialProviders,
        { provide: DataSource, useValue: dataSource },
        { provide: getQueueToken(MessageQueue.cronQueue), useValue: queue },
        {
          provide: InconnectMessagingAuthorizationService,
          useValue: authorization,
        },
        { provide: InconnectMessagingOutboxService, useValue: publication },
        {
          provide: MessagingCostRequestService,
          useValue: { process: jest.fn() },
        },
      ],
    }).compile();
  });

  afterEach(async () => {
    if (originalFlag === undefined) {
      delete process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS;
    } else {
      process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS = originalFlag;
    }
    await testingModule?.close();
  });

  const insertions = () =>
    query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO'));

  it('recovers after enqueue failure and estimates exact free cost without human privileges', async () => {
    const cron = testingModule.get(InconnectMessagingOutboxRecoveryCronJob);

    expect(
      Reflect.getMetadata(PROCESSOR_METADATA, MessagingAutomaticCostJob),
    ).toMatchObject({ queueName: MessageQueue.cronQueue });
    expect(
      Reflect.getMetadata(
        PROCESS_METADATA,
        MessagingAutomaticCostJob.prototype.handle,
      ),
    ).toMatchObject({ jobName: MESSAGING_AUTOMATIC_COST_JOB });

    queue.add.mockRejectedValueOnce(new Error('simulated unavailable queue'));
    dataSource.query.mockResolvedValueOnce([{ id: intentId }]);
    await cron.handle();
    expect(insertions()).toHaveLength(0);
    dataSource.query.mockResolvedValueOnce([{ id: intentId }]);
    await cron.handle();
    expect(queue.add).toHaveBeenLastCalledWith(
      MESSAGING_AUTOMATIC_COST_JOB,
      {},
    );
    expect(publication.recoverPublishableEvents).toHaveBeenCalledTimes(2);

    observations = [free];
    dataSource.query.mockResolvedValueOnce([claim]);
    await testingModule.get(MessagingAutomaticCostJob).handle();
    expect(insertions()[0][1]?.slice(0, 5)).toEqual([
      'META_DIRECT',
      'FREE',
      'FREE',
      '0',
      null,
    ]);
    expect(insertions()[0][1]?.slice(11, 13)).toEqual([null, intentId]);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('COST_PROCESSED'),
      [[intentId], leaseToken, [intentId]],
    );
    expect(authorization.canReadMessagingCosts).not.toHaveBeenCalled();
    expect(authorization.canManageMessagingPricing).not.toHaveBeenCalled();
  });

  it.each([
    {
      facts: [],
      approved: [],
      tariffs: [],
      expected: ['NO_EVIDENCE', 'INSUFFICIENT', null, null],
    },
    {
      facts: [paid],
      approved: [],
      tariffs: [],
      expected: ['BILLABLE', 'BILLABLE_UNRATED', null, null],
    },
    {
      facts: [paid],
      approved: [qualification],
      tariffs: [rate],
      expected: ['BILLABLE', 'ESTIMATED', '0.123456789012', 'MXN'],
    },
    {
      facts: [paid, free],
      approved: [],
      tariffs: [],
      expected: ['CONTRADICTORY', 'CONTRADICTORY', null, null],
    },
  ])(
    'evaluates persisted facts on the worker with outcome $expected',
    async ({ facts, approved, tariffs, expected }) => {
      observations = facts;
      qualifications = approved;
      rates = tariffs;
      dataSource.query.mockResolvedValueOnce([claim]);

      await testingModule.get(MessagingAutomaticCostJob).handle();

      expect(insertions()[0][1]?.slice(1, 5)).toEqual(expected);
      if (tariffs.length > 0) {
        expect(query).toHaveBeenCalledWith(
          expect.stringContaining('lookup.instant >= rate."effectiveFrom"'),
          [
            message.workspaceId,
            message.providerConnectionId,
            JSON.stringify([
              { component: 'META_DIRECT', scope, instant: effectiveAt },
            ]),
          ],
        );
      }
    },
  );

  it('uses the Message lock and skips an equivalent latest revision on worker replay', async () => {
    observations = [free];
    dataSource.query.mockResolvedValueOnce([claim]);
    await testingModule.get(MessagingAutomaticCostJob).handle();
    const fingerprint = insertions()[0][1]?.[10];

    latest = [
      { revision: '10000000000000001', component: 'META_DIRECT', fingerprint },
    ];
    dataSource.query.mockResolvedValueOnce([{ ...claim, attemptCount: 2 }]);
    await testingModule.get(MessagingAutomaticCostJob).handle();

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('FOR UPDATE OF message'),
      [
        intentId,
        leaseToken,
        message.providerConnectionId,
        'META_RECEIPT',
        receiptId,
      ],
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('FOR UPDATE SKIP LOCKED'),
      [expect.any(String), 5, 120, false],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY entry.component, entry.revision DESC'),
      [message.workspaceId, message.id, message.providerConnectionId],
    );
    expect(insertions()).toHaveLength(1);
  });

  it('reevaluates late delivered pricing without regressing free classification', async () => {
    observations = [{ ...free, kind: 'read' }];
    const worker = testingModule.get(MessagingAutomaticCostJob);

    dataSource.query.mockResolvedValueOnce([claim]);
    await worker.handle();

    latest = [
      {
        revision: '10000000000000001',
        component: 'META_DIRECT',
        fingerprint: insertions()[0][1]?.[10],
      },
    ];
    observations = [
      free,
      { ...free, receiptId: qualification.id, kind: 'read' },
    ];
    dataSource.query.mockResolvedValueOnce([
      { ...claim, id: qualification.id },
    ]);
    await worker.handle();

    expect(insertions()[1][1]?.slice(1, 8)).toEqual([
      'FREE',
      'FREE',
      '0',
      null,
      'utility',
      effectiveAt,
      null,
    ]);
    expect(insertions()[1][1]?.[8]).toBe('10000000000000001');
  });

  it('converges with a manual revision and leaves manual authorization in force', async () => {
    const engine = testingModule.get(MessagingCostEstimationService);
    const authContext = {
      workspace: { id: message.workspaceId },
      workspaceMemberId: qualification.id,
    } as UserWorkspaceAuthContext;
    const builder = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(message),
      getQueryAndParameters: jest
        .fn()
        .mockReturnValue(['SELECT manual_scope', []]),
    };

    await expect(
      engine.refreshEstimates(authContext, message.id),
    ).rejects.toThrow('Forbidden');
    authorization.canReadMessagingCosts.mockResolvedValue(true);
    authorization.canManageMessagingPricing.mockResolvedValue(true);
    manager.createQueryBuilder.mockReturnValue(builder);
    observations = [free];
    await engine.refreshEstimates(authContext, message.id);

    latest = [
      {
        revision: '10000000000000001',
        component: 'META_DIRECT',
        fingerprint: insertions()[0][1]?.[10],
      },
    ];
    dataSource.query.mockResolvedValueOnce([claim]);
    await testingModule.get(MessagingAutomaticCostJob).handle();

    expect(builder.setLock).toHaveBeenCalledWith(
      'pessimistic_write',
      undefined,
      ['message'],
    );
    expect(authorization.applyConversationReadScope).toHaveBeenCalledTimes(2);
    expect(insertions()).toHaveLength(1);
    expect(insertions()[0][1]?.[11]).toBe(authContext.workspaceMemberId);
  });

  it('converges on the same authenticated inbound zero for periodic and requested processing', async () => {
    scopeRows = [{ ...message, direction: 'INBOUND' }];
    const baseQuery = query.getMockImplementation();

    query.mockImplementation(async (sql, args) => {
      if (sql.includes('SELECT "immutablePayload"')) {
        return [
          {
            immutablePayload: {
              connectionId: message.providerConnectionId,
              source: 'MESSAGE',
              sourceId: message.id,
            },
          },
        ];
      }
      if (
        sql.includes('SELECT receipt.id') &&
        sql.includes("message.direction='INBOUND'")
      ) {
        return [{ id: receiptId }];
      }
      return baseQuery?.(sql, args);
    });

    const engine = testingModule.get(MessagingCostEstimationService);
    await expect(
      engine.refreshClaimedCost(
        manager as unknown as EntityManager,
        intentId,
        leaseToken,
      ),
    ).resolves.toBe(true);

    const first = insertions()[0][1];
    expect(first?.slice(0, 7)).toEqual([
      'META_DIRECT',
      'FREE',
      'FREE',
      '0',
      null,
      null,
      null,
    ]);
    expect(JSON.parse(String(first?.[9])).receiptIds).toEqual([receiptId]);
    latest = [
      {
        revision: '10000000000000001',
        component: 'META_DIRECT',
        fingerprint: first?.[10],
      },
    ];

    authorization.canReadMessagingCosts.mockResolvedValue(true);
    authorization.canManageMessagingPricing.mockResolvedValue(true);
    manager.createQueryBuilder.mockReturnValue({
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getQueryAndParameters: jest
        .fn()
        .mockReturnValue(['SELECT manual_scope', []]),
    });
    const actor = {
      workspace: { id: message.workspaceId },
      workspaceMemberId: qualification.id,
    } as UserWorkspaceAuthContext;
    await expect(
      engine.refreshClaimedCost(
        manager as unknown as EntityManager,
        intentId,
        leaseToken,
        actor,
      ),
    ).resolves.toBe(true);

    expect(insertions()).toHaveLength(1);
    expect(
      query.mock.calls.some(([sql]) =>
        /UPDATE\s+core\."inconnectMessagingMessage"/.test(sql),
      ),
    ).toBe(false);
  });

  it('converges when two workers claim separate intents for the same Message', async () => {
    observations = [free];
    let completeFirstCommit: () => void = () => undefined;
    const firstCommit = new Promise<void>((resolve) => {
      completeFirstCommit = resolve;
    });
    const sqlResult = query.getMockImplementation();

    query.mockImplementation(async (sql, parameters) => {
      if (
        sql.endsWith('FOR UPDATE OF message') &&
        parameters?.[0] === qualification.id
      ) {
        await firstCommit;
      }

      return sqlResult?.(sql, parameters);
    });
    dataSource.transaction.mockImplementationOnce(async (_isolation, work) => {
      const result = await work?.(manager);

      latest = [
        {
          revision: '10000000000000001',
          component: 'META_DIRECT',
          fingerprint: insertions()[0][1]?.[10],
        },
      ];
      completeFirstCommit();

      return result;
    });
    const worker = testingModule.get(MessagingAutomaticCostJob);

    dataSource.query.mockResolvedValueOnce([claim]).mockResolvedValueOnce([
      {
        ...claim,
        id: qualification.id,
      },
    ]);
    await Promise.all([worker.handle(), worker.handle()]);

    expect(insertions()).toHaveLength(1);
    expect(
      query.mock.calls.filter(([sql]) => sql.includes('WITH completed')),
    ).toHaveLength(2);
  });

  it('keeps separate exact Twilio components and currencies in automatic estimates', async () => {
    scopeRows = [{ ...message, transport: 'TWILIO' }];
    qualifications = [
      {
        ...qualification,
        payload: {
          ...qualification.payload,
          component: 'META_PASSTHROUGH',
          effectiveAt,
          classification: 'BILLABLE',
        },
      },
      {
        ...qualification,
        payload: {
          ...qualification.payload,
          component: 'TWILIO_HANDLING',
          scope: { ...scope, currency: 'USD' },
          effectiveAt,
          classification: 'BILLABLE',
        },
      },
    ];
    rates = [
      { ...rate, tariff: { ...rate.tariff, component: 'META_PASSTHROUGH' } },
      {
        ...rate,
        id: qualification.id,
        tariff: {
          ...rate.tariff,
          component: 'TWILIO_HANDLING',
          scope: { ...scope, currency: 'USD' },
          amount: '0.000000000001',
        },
      },
    ];
    dataSource.query.mockResolvedValueOnce([claim]);
    await testingModule.get(MessagingAutomaticCostJob).handle();

    expect(insertions().map(([, values]) => values?.slice(0, 5))).toEqual([
      ['META_PASSTHROUGH', 'BILLABLE', 'ESTIMATED', '0.123456789012', 'MXN'],
      ['TWILIO_HANDLING', 'BILLABLE', 'ESTIMATED', '0.000000000001', 'USD'],
    ]);
  });

  it('fails closed when durable references are outside scope', async () => {
    scopeRows = [];
    dataSource.query.mockResolvedValueOnce([claim]);
    await testingModule.get(MessagingAutomaticCostJob).handle();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('message."workspaceId"=intent."workspaceId"'),
      [
        intentId,
        leaseToken,
        message.providerConnectionId,
        'META_RECEIPT',
        receiptId,
      ],
    );
    expect(insertions()).toHaveLength(0);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('INVALID_COST_INTENT'),
      [[intentId], leaseToken, []],
    );
  });

  it.each([1, 5])(
    'keeps a fenced disposition when completion fails after insertion on attempt %i',
    async (attemptCount) => {
      loseCompletion = true;
      dataSource.query.mockResolvedValueOnce([{ ...claim, attemptCount }]);
      await testingModule.get(MessagingAutomaticCostJob).handle();
      expect(dataSource.transaction).toHaveBeenCalledWith(
        'READ COMMITTED',
        expect.any(Function),
      );
      expect(insertions()).toHaveLength(1);
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('WHERE id=$1 AND "leaseToken"=$2'),
        [
          intentId,
          leaseToken,
          attemptCount === 5 ? 'COST_FAILED' : 'COST_PROCESSING',
          60 * attemptCount,
          attemptCount === 5 ? 'ATTEMPTS_EXHAUSTED' : 'COST_CALCULATION_FAILED',
        ],
      );
    },
  );

  it('does no estimation for a worker abandoned on its last lease', async () => {
    dataSource.query.mockResolvedValueOnce([
      { id: intentId, attemptCount: 5, leaseToken: null },
    ]);
    await testingModule.get(MessagingAutomaticCostJob).handle();
    expect(query).not.toHaveBeenCalled();
  });

  it('leaves pending work untouched while disabled and still runs normal outbox recovery', async () => {
    delete process.env.INCONNECT_MESSAGING_AUTOMATIC_COSTS;
    await testingModule.get(InconnectMessagingOutboxRecoveryCronJob).handle();
    await testingModule.get(MessagingAutomaticCostJob).handle();

    expect(publication.recoverPublishableEvents).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled();
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('keeps an idle recovery tick off Redis', async () => {
    await testingModule.get(InconnectMessagingOutboxRecoveryCronJob).handle();

    expect(queue.add).not.toHaveBeenCalled();
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('"processingState"=\'COST_PROCESSING\''),
    );
  });

  it('groups validated sibling intents in one periodic evaluation', async () => {
    observations = [free];
    siblingIds = [receiptId];
    dataSource.query.mockResolvedValueOnce([claim]);

    await testingModule.get(MessagingAutomaticCostJob).handlePeriodic();

    expect(insertions()).toHaveLength(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('COST_PROCESSED'),
      [[intentId, receiptId], leaseToken, [intentId, receiptId]],
    );
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('FOR UPDATE SKIP LOCKED'),
      [expect.any(String), 5, 120, true],
    );
  });

  it('does not start another periodic drain while its distributed lock is held', async () => {
    canTakePeriodicLock = false;

    await testingModule.get(MessagingAutomaticCostJob).handlePeriodic();

    expect(dataSource.query).not.toHaveBeenCalled();
    expect(insertions()).toHaveLength(0);
  });

  it('preserves Messaging recovery registration even with invalid periodic configuration', async () => {
    const configured = process.env.INCONNECT_MESSAGING_COST_PERIOD_HOURS;
    const addCron = jest.fn().mockResolvedValue(undefined);
    const command = new InconnectMessagingOutboxRecoveryCronCommand({
      addCron,
    } as unknown as MessageQueueService);

    process.env.INCONNECT_MESSAGING_COST_PERIOD_HOURS = '7';
    try {
      await expect(command.run()).rejects.toThrow();
      expect(addCron).toHaveBeenCalledTimes(1);
      expect(addCron).toHaveBeenCalledWith(
        expect.objectContaining({
          jobName: InconnectMessagingOutboxRecoveryCronJob.name,
        }),
      );
    } finally {
      if (configured === undefined) {
        delete process.env.INCONNECT_MESSAGING_COST_PERIOD_HOURS;
      } else {
        process.env.INCONNECT_MESSAGING_COST_PERIOD_HOURS = configured;
      }
    }
  });
});
