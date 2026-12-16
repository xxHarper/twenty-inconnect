import { z } from 'zod';

import {
  ACCOUNTING_FAST,
  ACCOUNTING_WORKSPACE,
  PREVIOUS_WORKSPACE,
  requireEvidence,
  type TrialRegistry,
  VOICE_REFRESH,
} from 'src/database/scripts/inconnect-messaging-accounting-trial/trial-registry';
import {
  VOICE_HISTORY_FOLLOWING_SLOW_NAME,
  VOICE_HISTORY_UPGRADE_NAME,
} from 'src/engine/core-modules/upgrade/utils/voice-history-upgrade-order.util';

const targetSchema = z
  .strictObject({
    systemId: z.string().regex(/^[1-9]\d{17,19}$/),
    database: z.string().regex(/^ic_msg_b_[a-f0-9]{12}$/),
    role: z.string().regex(/^ic_msg_b_[a-f0-9]{12}_owner$/),
    address: z.literal('127.0.0.1'),
    port: z.literal(58432),
    dataDirectory: z.literal('/trial/pgdata'),
    serverVersion: z.string().regex(/^1800\d\d$/),
  })
  .refine(({ database, role }) => role === `${database}_owner`);

export const trialIdentitySchema = z.strictObject({
  target: targetSchema,
  independentFrom: z.array(z.string().regex(/^[1-9]\d{17,19}$/)).min(1),
  expectedWorkspaceIds: z.array(z.uuid()).min(1),
  // Reviewed common legacy names from the current build, not inferred from filenames or the SQL snapshot.
  expectedLegacyNames: z.array(z.string().min(1)).min(1),
});

const databaseTimestamp = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);

const tracking = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1),
  workspaceId: z.uuid().nullable(),
  attempt: z.number().int().positive(),
  isInitial: z.boolean(),
  status: z.enum(['completed', 'failed']),
  createdAt: databaseTimestamp,
});

export const trialSnapshotSchema = z.strictObject({
  target: targetSchema,
  workspaces: z.array(z.uuid()).min(1),
  workspaceCreatedAt: z.record(z.uuid(), databaseTimestamp),
  legacyNames: z.array(z.string().min(1)),
  accountingTables: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
  tracking: z.array(tracking).min(1),
});

type Identity = z.infer<typeof trialIdentitySchema>;
type Snapshot = z.infer<typeof trialSnapshotSchema>;
type Tracking = z.infer<typeof tracking>;

const rowKey = (row: Pick<Tracking, 'workspaceId' | 'name'>) =>
  JSON.stringify([row.workspaceId, row.name]);
const equalSet = (left: readonly string[], right: readonly string[]) =>
  new Set(left).size === left.length &&
  new Set(right).size === right.length &&
  left.length === right.length &&
  left.every((value) => right.includes(value));

const latestByScope = (rows: Tracking[]) => {
  const result = new Map<string, Tracking>();
  const attempts = new Set<string>();

  for (const row of rows) {
    const key = rowKey(row);
    const attemptKey = `${key}/${row.attempt}`;
    requireEvidence(
      !attempts.has(attemptKey),
      `Duplicate tracking attempt for ${row.name}`,
    );
    attempts.add(attemptKey);
    if ((result.get(key)?.attempt ?? 0) < row.attempt) result.set(key, row);
  }

  return [...result.values()];
};

const cursorRows = (rows: Tracking[]) => {
  const slow = rows.find(
    ({ name, workspaceId }) =>
      name === VOICE_HISTORY_FOLLOWING_SLOW_NAME && workspaceId === null,
  );

  if (slow?.status !== 'completed' || slow.isInitial) return rows;

  return rows.filter(
    ({ name, workspaceId }) =>
      name !== VOICE_HISTORY_UPGRADE_NAME ||
      (workspaceId !== null &&
        !rows.some(
          (row) =>
            row.workspaceId === workspaceId &&
            row.name === VOICE_HISTORY_FOLLOWING_SLOW_NAME &&
            row.status === 'completed',
        )),
  );
};

const latestCursor = (rows: Tracking[]) => {
  const ordered = [...rows].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
  const cursor = ordered[0];
  requireEvidence(
    cursor?.status === 'completed',
    'Missing or failed upgrade cursor',
  );
  requireEvidence(
    ordered.every(
      (row) =>
        row.createdAt !== cursor.createdAt ||
        (row.name === cursor.name && row.status === cursor.status),
    ),
    'Ambiguous latest cursor',
  );

  return cursor;
};

const snapshotIdentity = (snapshot: Snapshot, identity: Identity) => {
  requireEvidence(
    Object.entries(identity.target).every(
      ([key, value]) =>
        snapshot.target[key as keyof Identity['target']] === value,
    ) &&
      !identity.independentFrom.includes(snapshot.target.systemId) &&
      new Set(identity.independentFrom).size ===
        identity.independentFrom.length,
    'Snapshot is not bound to the pinned disposable cluster',
  );
  requireEvidence(
    equalSet(snapshot.workspaces, identity.expectedWorkspaceIds) &&
      equalSet(snapshot.workspaces, Object.keys(snapshot.workspaceCreatedAt)),
    'Unexpected provisioned fixture workspaces',
  );
  requireEvidence(
    equalSet(snapshot.legacyNames, identity.expectedLegacyNames),
    'Legacy inventory differs from the reviewed common migrations',
  );
  requireEvidence(
    new Set(snapshot.tracking.map(({ id }) => id)).size ===
      snapshot.tracking.length,
    'Duplicate tracking row id',
  );
};

const assertDelta = (
  before: Snapshot,
  after: Snapshot,
  required: { name: string; workspaceId: string | null }[],
) => {
  requireEvidence(
    equalSet(before.workspaces, after.workspaces) &&
      before.workspaces.every(
        (id) => before.workspaceCreatedAt[id] === after.workspaceCreatedAt[id],
      ),
    'Provisioned fixture workspaces changed',
  );
  const previous = new Map(before.tracking.map((row) => [row.id, row]));
  const delta = after.tracking.filter(({ id }) => !previous.has(id));
  requireEvidence(
    after.tracking.length === before.tracking.length + delta.length &&
      after.tracking.every(
        (row) =>
          !previous.has(row.id) ||
          JSON.stringify(previous.get(row.id)) === JSON.stringify(row),
      ),
    'Existing tracking was changed or removed',
  );
  requireEvidence(
    equalSet(delta.map(rowKey), required.map(rowKey)) &&
      delta.every(
        (row) =>
          row.status === 'completed' &&
          !row.isInitial &&
          row.attempt ===
            1 +
              before.tracking.filter(
                (previousRow) => rowKey(previousRow) === rowKey(row),
              ).length,
      ),
    'Actual tracking delta is outside the expected scope',
  );

  return delta;
};

export const inspectAccountingTrial = (
  registry: TrialRegistry,
  identity: Identity,
  baseline: Snapshot,
  afterFast?: Snapshot,
  afterWorkspace?: Snapshot,
) => {
  snapshotIdentity(baseline, identity);
  requireEvidence(
    baseline.accountingTables.every((exists) => !exists) &&
      baseline.tracking.every(
        ({ name }) => name !== ACCOUNTING_FAST && name !== ACCOUNTING_WORKSPACE,
      ),
    'Baseline already contains accounting schema or attempts',
  );

  const latest = latestByScope(baseline.tracking);
  const instances = latest.filter(({ workspaceId }) => workspaceId === null);
  const pendingFast = registry.fast.filter(
    (name) =>
      !instances.some(
        (row) =>
          row.name === name && row.status === 'completed' && !row.isInitial,
      ),
  );
  requireEvidence(
    pendingFast.length === 1 &&
      pendingFast[0] === ACCOUNTING_FAST &&
      registry.slow.every((name) =>
        instances.some(
          (row) =>
            row.name === name && row.status === 'completed' && !row.isInitial,
        ),
      ),
    'Non-accounting instance dependencies are incomplete',
  );

  const voiceRow = instances.find(
    ({ name }) => name === VOICE_HISTORY_UPGRADE_NAME,
  );
  requireEvidence(
    voiceRow &&
      baseline.workspaces
        .filter((id) => baseline.workspaceCreatedAt[id] <= voiceRow.createdAt)
        .every((workspaceId) =>
          latest.some(
            (row) =>
              row.workspaceId === workspaceId &&
              row.name === VOICE_HISTORY_UPGRADE_NAME &&
              row.status === 'completed' &&
              !row.isInitial &&
              row.attempt === voiceRow.attempt,
          ),
        ),
    'The official Voice History prerequisite lacks genuine completions',
  );

  const eligibleInitial = new Set([
    ...registry.fast.filter((name) => name.startsWith('2.32.0_')),
    ...registry.slow.filter((name) => name.startsWith('2.32.0_')),
    VOICE_REFRESH,
  ]);
  for (const workspaceId of baseline.workspaces) {
    const previous = latest.find(
      (row) =>
        row.workspaceId === workspaceId && row.name === PREVIOUS_WORKSPACE,
    );
    const initial = baseline.tracking.filter(
      (row) => row.workspaceId === workspaceId && row.isInitial,
    );
    requireEvidence(
      previous
        ? previous.status === 'completed'
        : initial.length === 1 &&
            initial[0].status === 'completed' &&
            eligibleInitial.has(initial[0].name),
      'Workspace lacks the official previous-version or later provisioning cursor',
    );
  }
  const cursorCandidates = cursorRows(latest);
  const start = latestCursor(
    cursorCandidates.filter(
      (row) =>
        !row.isInitial &&
        (row.workspaceId === null ||
          baseline.workspaces.includes(row.workspaceId)),
    ),
  );
  requireEvidence(
    start.name.startsWith('2.32.0_') &&
      [...registry.fast, ...registry.slow, ...registry.workspace].includes(
        start.name,
      ),
    'Baseline has an unexpected global cursor',
  );
  const workspaceCursors = baseline.workspaces.map((id) =>
    latestCursor(cursorCandidates.filter((row) => row.workspaceId === id)),
  );
  const directVisitsFast = registry.fast.includes(start.name);
  // The aggregate runner keeps its pre-instance workspace cursors for this loop.
  const directFinancialOnlyShape =
    directVisitsFast &&
    workspaceCursors.every(({ name }) => name === VOICE_REFRESH);

  const nextWorkspaceCommands = [VOICE_REFRESH, ACCOUNTING_WORKSPACE];
  const expectedFastRows = [null, ...baseline.workspaces].map(
    (workspaceId) => ({ workspaceId, name: ACCOUNTING_FAST }),
  );
  const expectedWorkspaceRows = baseline.workspaces.flatMap((workspaceId) =>
    nextWorkspaceCommands.map((name) => ({ workspaceId, name })),
  );
  let fastVerified = false;
  let companionRunVerified = false;

  if (afterFast) {
    snapshotIdentity(afterFast, identity);
    requireEvidence(
      afterFast.accountingTables.every(Boolean),
      'Financial tables missing after the Fast',
    );
    assertDelta(baseline, afterFast, expectedFastRows);
    const cursors = cursorRows(latestByScope(afterFast.tracking));
    requireEvidence(
      latestCursor(
        cursors.filter(
          (row) =>
            !row.isInitial &&
            (row.workspaceId === null ||
              afterFast.workspaces.includes(row.workspaceId)),
        ),
      ).name === ACCOUNTING_FAST &&
        afterFast.workspaces.every(
          (id) =>
            latestCursor(cursors.filter((row) => row.workspaceId === id))
              .name === ACCOUNTING_FAST,
        ),
      'The Fast did not become the official continuation cursor',
    );
    fastVerified = true;
  }

  if (afterWorkspace) {
    requireEvidence(
      afterFast,
      'Workspace proof requires a captured Fast checkpoint',
    );
    snapshotIdentity(afterWorkspace, identity);
    requireEvidence(
      afterWorkspace.accountingTables.every(Boolean),
      'Financial tables missing after workspace continuation',
    );
    const delta = assertDelta(afterFast, afterWorkspace, expectedWorkspaceRows);
    requireEvidence(
      baseline.workspaces.every((workspaceId) => {
        const fast = afterFast.tracking.find(
          (row) =>
            row.workspaceId === workspaceId && row.name === ACCOUNTING_FAST,
        );
        const voice = delta.find(
          (row) =>
            row.workspaceId === workspaceId && row.name === VOICE_REFRESH,
        );
        const accounting = delta.find(
          (row) =>
            row.workspaceId === workspaceId &&
            row.name === ACCOUNTING_WORKSPACE,
        );

        return (
          fast &&
          voice &&
          accounting &&
          fast.createdAt < voice.createdAt &&
          voice.createdAt < accounting.createdAt
        );
      }),
      'Actual workspace tracking does not prove Fast, Voice, then accounting order',
    );
    companionRunVerified = true;
  }

  return {
    authority: 'OFFLINE_EVIDENCE_ONLY',
    financialOnly:
      directFinancialOnlyShape && !afterFast
        ? 'DIRECT_CURSOR_SHAPE_ONLY_REQUIRES_AUTHENTIC_BASELINE_REVIEW'
        : 'BLOCKED_BY_REQUIRED_VOICE_WORKSPACE_REPLAY',
    baselineCursor: start.name,
    baselineWorkspaceCursors: workspaceCursors.map(
      ({ workspaceId, name, isInitial }) => ({ workspaceId, name, isInitial }),
    ),
    directUpgradeSkipsFinancialFast: !directVisitsFast,
    instanceRunner: { pendingLegacy: [], pendingFast, pendingSlow: [] },
    workspaceContinuation: nextWorkspaceCommands,
    expectedFastRows,
    expectedWorkspaceRows,
    fastVerified,
    companionRunVerified,
  };
};
