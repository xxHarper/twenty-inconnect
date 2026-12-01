import { parseEnv } from 'node:util';

import { type QueryRunner } from 'typeorm';

import { AddInconnectVoiceRecordingSlowInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-slow-1795791600000-add-inconnect-voice-recording';
import {
  verifyVoiceDatabaseIdentity,
  VOICE_DEV_LOCAL_R1,
} from 'src/database/scripts/inconnect-voice-v12/voice-v12-install';
import { requireVoiceInstall } from 'src/database/scripts/inconnect-voice-v12/voice-v12-schema';
import {
  readTracking,
  trackingColumns,
  verifyInstanceRows,
} from 'src/database/scripts/inconnect-voice-v14/voice-v14-install';
import { verifyOtherClientsStopped } from 'src/database/scripts/inconnect-voice-v2/voice-v2-install';
import { inspectVoiceV3 } from 'src/database/scripts/inconnect-voice-v3/voice-v3-install';
import {
  backupVoiceSnapshot,
  readPrivateVoiceFile,
  withVoiceConnection,
} from 'src/database/scripts/inconnect-voice-install-runtime';
import { TWENTY_CURRENT_VERSION } from 'src/engine/core-modules/upgrade/constants/twenty-current-version.constant';
import { getRegisteredInstanceCommandMetadata } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { buildInstanceUpgradeMigrationRows } from 'src/engine/core-modules/upgrade/utils/build-instance-upgrade-migration-rows.util';

const target = VOICE_DEV_LOCAL_R1;
const timestamp = 1795791600000;
const name = `2.32.0_AddInconnectVoiceRecordingSlowInstanceCommand_${timestamp}`;
const command = new AddInconnectVoiceRecordingSlowInstanceCommand();

const inspect = async (runner: QueryRunner, workspaceId: string) => {
  const v3 = await inspectVoiceV3(runner, workspaceId);
  requireVoiceInstall(v3.state === 'installed', 'Voice V3 must be installed');
  const tracking = await readTracking(runner, name);
  const [catalog]: {
    objects: number;
    owned: boolean;
    alias: boolean;
    reservations: number;
  }[] = await runner.query(
    `SELECT count(*)::int AS objects, COALESCE(bool_and(pg_get_userbyid(c.relowner)=current_user AND NOT c.relrowsecurity),true) AS owned,
      EXISTS (SELECT FROM core."upgradeMigration" WHERE name<>$1 AND
        (name LIKE '%' || $2::text || '%' OR name LIKE '%AddInconnectVoiceRecordingSlowInstanceCommand%')) AS alias,
      (SELECT count(*)::int FROM core."inconnectVoiceTransferReservation") AS reservations
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='core' AND
        c.relname IN ('inconnectVoiceRecordingPolicy','inconnectVoiceRecording','inconnectVoiceRecordingEvent','IDX_inconnectVoiceRecording_due')`,
    [name, timestamp],
  );
  const installed = tracking.length > 0;
  requireVoiceInstall(
    catalog?.owned && !catalog.alias && catalog.objects === (installed ? 4 : 0),
    'Partial or conflicting Voice V4 tracking or catalog',
  );
  if (installed) verifyInstanceRows(name, workspaceId, tracking);
  return {
    ...v3,
    reservations: catalog.reservations,
    state: installed ? 'installed' : 'ready',
  };
};

const write = async (
  runner: QueryRunner,
  pid: number,
  workspaceId: string,
  password: string,
) => {
  let commitAttempted = false;
  await runner.startTransaction('READ COMMITTED');
  try {
    await runner.query('SET TRANSACTION READ WRITE');
    requireVoiceInstall(
      (await verifyVoiceDatabaseIdentity(runner, true)) === pid,
      'Database connection changed',
    );
    await runner.query('SET LOCAL search_path=pg_catalog');
    const [gate]: { locked: boolean }[] = await runner.query(
      'SELECT pg_try_advisory_xact_lock(1795521600000::bigint) AS locked',
    );
    requireVoiceInstall(gate?.locked, 'Voice maintenance is already running');
    await verifyOtherClientsStopped(runner);
    await runner.query(`LOCK TABLE core.workspace, core.file, core."upgradeMigration",
      core."inconnectVoiceCall", core."inconnectVoiceCallLeg", core."inconnectVoiceInboundOffer",
      core."inconnectVoiceTransferReservation" IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
    await runner.query(`SET LOCAL ROLE ${target.owner}`);
    const before = await inspect(runner, workspaceId);
    if (before.state === 'installed') {
      await runner.rollbackTransaction();
      return before;
    }
    requireVoiceInstall(
      before.active === 0 &&
        before.openOffers === 0 &&
        before.reservations === 0,
      'Voice calls, offers or reservations are still active',
    );
    const [snapshot]: { id: string }[] = await runner.query(
      'SELECT pg_export_snapshot() AS id',
    );
    requireVoiceInstall(
      snapshot && /^[a-f\d]+-[a-f\d]+-\d+$/i.test(snapshot.id),
      'Snapshot could not be pinned',
    );
    await backupVoiceSnapshot(snapshot.id, password, '4', name);
    await verifyOtherClientsStopped(runner);
    await command.runDataMigration();
    await command.up(runner);
    const rows = buildInstanceUpgradeMigrationRows({
      name,
      workspaceIds: [workspaceId],
      previousAttempts: 0,
      executedByVersion: TWENTY_CURRENT_VERSION,
      status: 'completed',
      errorMessage: null,
    });
    await runner.query(
      `INSERT INTO core."upgradeMigration" (${trackingColumns})
      SELECT name,status,attempt,"executedByVersion","workspaceId","errorMessage",false
      FROM jsonb_to_recordset($1::jsonb) AS rows(name text,status text,attempt int,"executedByVersion" text,"workspaceId" uuid,"errorMessage" text)`,
      [JSON.stringify(rows)],
    );
    const after = await inspect(runner, workspaceId);
    requireVoiceInstall(
      after.state === 'installed' &&
        after.calls === before.calls &&
        after.legs === before.legs &&
        after.offers === before.offers &&
        after.durationSeconds === before.durationSeconds &&
        after.active === 0 &&
        after.openOffers === 0 &&
        after.reservations === 0,
      'Voice history or tracking verification failed',
    );
    commitAttempted = true;
    await runner.commitTransaction();
    return after;
  } catch (error) {
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } catch {
      throw new Error(
        'Voice V4 transaction outcome is uncertain. Inspect the dedicated cluster before retrying.',
      );
    }
    if (commitAttempted)
      throw new Error(
        'Voice V4 commit is unconfirmed. Inspect the dedicated cluster before retrying.',
      );
    throw error;
  }
};

async function main(args: string[]) {
  const metadata = getRegisteredInstanceCommandMetadata(command.constructor);
  requireVoiceInstall(
    metadata?.type === 'slow' &&
      metadata.version === TWENTY_CURRENT_VERSION &&
      metadata.version === '2.32.0' &&
      metadata.timestamp === timestamp,
    'Unexpected Voice V4 command registration',
  );
  const [option, value] = args;
  if (option === '--plan' && args.length === 1) {
    const statements: string[] = [];
    await command.up({
      query: async (sql: string) => statements.push(sql),
    } as unknown as QueryRunner);
    process.stdout.write(
      JSON.stringify(
        { instance: name, target: 'DEV-LOCAL-R1 only', statements },
        null,
        2,
      ) + '\n',
    );
    return;
  }
  const installing =
    option === '--install' && value === String(timestamp) && args.length === 2;
  requireVoiceInstall(
    installing || (option === '--inspect' && args.length === 1),
    'Use --plan, --inspect or --install with the exact authorized Voice V4 timestamp',
  );
  process.umask(0o077);
  const config = parseEnv(await readPrivateVoiceFile('app.env'));
  const workspaceId = config.INCONNECT_VOICE_WORKSPACE_ID;
  const identity = (await readPrivateVoiceFile('verified-identity')).match(
    /^pg_system_identifier=\d+$/gm,
  );
  requireVoiceInstall(
    identity?.length === 1 &&
      identity[0] === `pg_system_identifier=${target.instance}`,
    'Dedicated Gate A identity differs',
  );
  requireVoiceInstall(
    workspaceId &&
      /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(
        workspaceId,
      ),
    'Missing dedicated Voice workspace',
  );
  if (installing)
    requireVoiceInstall(
      config.INCONNECT_VOICE_RECORDING_ADMISSION !== 'true' &&
        config.INCONNECT_VOICE_RECORDING_RECOVERY !== 'true',
      'Disable V4 admission and recovery before dedicated installation',
    );
  const password = (await readPrivateVoiceFile('credentials/postgres')).trim();
  requireVoiceInstall(
    password && !/[\r\n\0]/.test(password),
    'Invalid dedicated database credential',
  );
  const result = await withVoiceConnection(
    '4',
    password,
    async (runner, pid) => {
      if (installing) return write(runner, pid, workspaceId, password);
      await runner.startTransaction('REPEATABLE READ');
      try {
        await runner.query('SET TRANSACTION READ ONLY');
        await runner.query('SET LOCAL search_path=pg_catalog');
        await runner.query(`SET LOCAL ROLE ${target.owner}`);
        return await inspect(runner, workspaceId);
      } finally {
        await runner.rollbackTransaction();
      }
    },
  );
  process.stdout.write(JSON.stringify(result) + '\n');
}

void main(process.argv.slice(2)).catch((error: unknown) => {
  const message =
    error instanceof Error && !('query' in error) && !('code' in error)
      ? error.message
      : 'Voice V4 database operation failed. Inspect dedicated state before retrying.';
  process.stderr.write(message + '\n');
  process.exitCode = 1;
});
