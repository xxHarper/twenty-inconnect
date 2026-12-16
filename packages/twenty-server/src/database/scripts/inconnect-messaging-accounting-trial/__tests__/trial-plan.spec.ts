import {
  inspectAccountingTrial,
  type trialIdentitySchema,
  type trialSnapshotSchema,
} from 'src/database/scripts/inconnect-messaging-accounting-trial/trial-plan';
import {
  ACCOUNTING_FAST,
  ACCOUNTING_WORKSPACE,
  PREVIOUS_WORKSPACE,
  readTrialRegistry,
  VOICE_REFRESH,
} from 'src/database/scripts/inconnect-messaging-accounting-trial/trial-registry';
import {
  VOICE_HISTORY_FOLLOWING_SLOW_NAME,
  VOICE_HISTORY_UPGRADE_NAME,
} from 'src/engine/core-modules/upgrade/utils/voice-history-upgrade-order.util';
import { resolve } from 'node:path';
import { type z } from 'zod';

type Identity = z.infer<typeof trialIdentitySchema>;
type Snapshot = z.infer<typeof trialSnapshotSchema>;
type Tracking = Snapshot['tracking'][number];

const voiceHistory = VOICE_HISTORY_UPGRADE_NAME;
const slow = VOICE_HISTORY_FOLLOWING_SLOW_NAME;
const workspace = '00000000-0000-4000-8000-000000000010';
const clock = (seconds: number) =>
  `2026-01-01T01:00:${String(seconds).padStart(2, '0')}.000000Z`;
const row = (
  name: string,
  workspaceId: string | null,
  serial: number,
  patch: Partial<Tracking> = {},
): Tracking => ({
  id: `00000000-0000-4000-8000-${String(serial).padStart(12, '0')}`,
  name,
  workspaceId,
  attempt: 1,
  isInitial: false,
  status: 'completed',
  createdAt: clock(serial),
  ...patch,
});

const registry = {
  fast: [voiceHistory, ACCOUNTING_FAST],
  slow: [slow],
  workspace: [PREVIOUS_WORKSPACE, VOICE_REFRESH, ACCOUNTING_WORKSPACE],
};
const target: Identity['target'] = {
  systemId: '1111111111111111111',
  database: 'ic_msg_b_000000000000',
  role: 'ic_msg_b_000000000000_owner',
  address: '127.0.0.1',
  port: 58432,
  dataDirectory: '/trial/pgdata',
  serverVersion: '180007',
};
const identity: Identity = {
  target,
  independentFrom: ['2222222222222222222', '3333333333333333333'],
  expectedWorkspaceIds: [workspace],
  expectedLegacyNames: ['FixtureLegacyMigration'],
};
const baseline: Snapshot = {
  target,
  workspaces: [workspace],
  workspaceCreatedAt: { [workspace]: clock(3) },
  legacyNames: ['FixtureLegacyMigration'],
  accountingTables: [false, false, false],
  tracking: [
    row(voiceHistory, null, 1),
    row(slow, null, 2),
    row(VOICE_REFRESH, workspace, 3, { isInitial: true }),
  ],
};
const afterFast: Snapshot = {
  ...baseline,
  accountingTables: [true, true, true],
  tracking: [
    ...baseline.tracking,
    row(ACCOUNTING_FAST, null, 4),
    row(ACCOUNTING_FAST, workspace, 5),
  ],
};
const afterWorkspace: Snapshot = {
  ...afterFast,
  tracking: [
    ...afterFast.tracking,
    row(VOICE_REFRESH, workspace, 6, { attempt: 2 }),
    row(ACCOUNTING_WORKSPACE, workspace, 7),
  ],
};

describe('001-B offline rehearsal preflight', () => {
  it('discovers the actual workspace companions and the last Fast without importing migration bodies', () => {
    const inventory = readTrialRegistry(resolve(__dirname, '../../../../..'));

    expect(inventory.fast[inventory.fast.length - 1]).toBe(ACCOUNTING_FAST);
    expect(inventory.workspace.slice(-2)).toEqual([
      VOICE_REFRESH,
      ACCOUNTING_WORKSPACE,
    ]);
  });

  it('accounts for the initial cursor and diagnoses why a direct upgrade skips the new Fast', () => {
    const report = inspectAccountingTrial(registry, identity, baseline);

    expect(report).toMatchObject({
      baselineCursor: slow,
      directUpgradeSkipsFinancialFast: true,
      fastVerified: false,
      instanceRunner: {
        pendingLegacy: [],
        pendingFast: [ACCOUNTING_FAST],
        pendingSlow: [],
      },
      workspaceContinuation: [VOICE_REFRESH, ACCOUNTING_WORKSPACE],
      financialOnly: 'BLOCKED_BY_REQUIRED_VOICE_WORKSPACE_REPLAY',
    });
  });

  it('checks genuine-shaped deltas without accepting a financial-only workspace rewrite', () => {
    expect(
      inspectAccountingTrial(
        registry,
        identity,
        baseline,
        afterFast,
        afterWorkspace,
      ),
    ).toMatchObject({ fastVerified: true, companionRunVerified: true });
    expect(() =>
      inspectAccountingTrial(registry, identity, baseline, afterFast, {
        ...afterFast,
        tracking: [
          ...afterFast.tracking,
          row(ACCOUNTING_WORKSPACE, workspace, 7),
        ],
      }),
    ).toThrow('outside the expected scope');
    expect(() =>
      inspectAccountingTrial(registry, identity, baseline, afterFast, {
        ...afterWorkspace,
        tracking: afterWorkspace.tracking.map((entry) =>
          entry.name === ACCOUNTING_WORKSPACE
            ? { ...entry, createdAt: clock(5) }
            : entry,
        ),
      }),
    ).toThrow('does not prove Fast, Voice, then accounting order');
  });

  it('distinguishes a possible direct cursor shape from certified provenance', () => {
    const meta =
      '2.32.0_AddInconnectMessagingMetaFastInstanceCommand_1797274800000';
    const projected = {
      ...baseline,
      workspaceCreatedAt: { [workspace]: clock(5) },
      tracking: [
        row(voiceHistory, null, 1),
        row(slow, null, 2),
        row(meta, null, 4),
        row(VOICE_REFRESH, workspace, 5, { isInitial: true }),
      ],
    };
    const report = inspectAccountingTrial(
      { ...registry, fast: [voiceHistory, meta, ACCOUNTING_FAST] },
      identity,
      projected,
    );

    expect(report).toMatchObject({
      directUpgradeSkipsFinancialFast: false,
      financialOnly:
        'DIRECT_CURSOR_SHAPE_ONLY_REQUIRES_AUTHENTIC_BASELINE_REVIEW',
      authority: 'OFFLINE_EVIDENCE_ONLY',
    });
  });

  it('rejects occupied schemas, incomplete prior runs, unpinned targets and substituted tracking', () => {
    expect(() =>
      inspectAccountingTrial(registry, identity, {
        ...baseline,
        accountingTables: [true, false, false],
      }),
    ).toThrow('already contains');
    expect(() =>
      inspectAccountingTrial(registry, identity, {
        ...baseline,
        tracking: baseline.tracking.filter((entry) => entry.name !== slow),
      }),
    ).toThrow('dependencies are incomplete');
    expect(() =>
      inspectAccountingTrial(registry, identity, {
        ...baseline,
        legacyNames: [],
      }),
    ).toThrow('Legacy inventory');
    expect(() =>
      inspectAccountingTrial(registry, identity, {
        ...baseline,
        target: { ...target, systemId: '2222222222222222222' },
      }),
    ).toThrow('pinned disposable');
    expect(() =>
      inspectAccountingTrial(registry, identity, baseline, {
        ...afterFast,
        tracking: afterFast.tracking.map((entry) =>
          entry.id === baseline.tracking[0].id
            ? { ...entry, attempt: 2 }
            : entry,
        ),
      }),
    ).toThrow('tracking was changed');
  });
});
