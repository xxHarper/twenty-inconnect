import { type QueryRunner } from 'typeorm';

import { AddInconnectVoiceConferenceSlowInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-slow-1795784400000-add-inconnect-voice-conference';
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
import {
  inspectVoiceV21,
  VOICE_V21_INSTANCE,
} from 'src/database/scripts/inconnect-voice-v21/voice-v21-install';
import { TWENTY_CURRENT_VERSION } from 'src/engine/core-modules/upgrade/constants/twenty-current-version.constant';
import { getRegisteredInstanceCommandMetadata } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { buildInstanceUpgradeMigrationRows } from 'src/engine/core-modules/upgrade/utils/build-instance-upgrade-migration-rows.util';

export const VOICE_V3_TIMESTAMP = '1795784400000';
export const VOICE_V3_INSTANCE =
  '2.32.0_AddInconnectVoiceConferenceSlowInstanceCommand_1795784400000';

export function voiceV3Command() {
  const command = AddInconnectVoiceConferenceSlowInstanceCommand;
  const metadata = getRegisteredInstanceCommandMetadata(command);
  requireVoiceInstall(
    metadata?.type === 'slow' &&
      TWENTY_CURRENT_VERSION === '2.32.0' &&
      `${metadata.version}_${command.name}_${metadata.timestamp}` ===
        VOICE_V3_INSTANCE,
    'Unexpected Voice V3 Slow command registration',
  );
  return new command();
}

export async function inspectVoiceV3(runner: QueryRunner, workspaceId: string) {
  const [catalog]: {
    alias: boolean;
    columns: number;
    objects: number;
    trigger: boolean;
  }[] = await runner.query(
    `SELECT EXISTS (SELECT FROM core."upgradeMigration" WHERE name<>$1 AND
      (name LIKE '%' || $2 || '%' OR name LIKE '%AddInconnectVoiceConferenceSlowInstanceCommand%')) AS alias,
     (SELECT count(*)::int FROM pg_attribute WHERE NOT attisdropped AND (
       (attrelid='core."inconnectVoiceCall"'::regclass AND attname IN ('conference','conferenceDueAt'))
       OR (attrelid='core."inconnectVoiceCallLeg"'::regclass AND attname='conferenceParticipantId'))) AS columns,
     (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='core'
       AND NOT c.relrowsecurity AND pg_get_userbyid(c.relowner)=current_user
       AND c.relname IN ('inconnectVoiceTransferReservation','IDX_inconnectVoiceCall_conferenceSid',
         'IDX_inconnectVoiceCall_conferenceDue')) AS objects,
     EXISTS (SELECT FROM pg_trigger WHERE tgrelid='core."inconnectVoiceCall"'::regclass AND
       tgname='TRG_inconnectVoiceCheckTransferReservation' AND tgenabled='O' AND NOT tgisinternal) AS trigger`,
    [VOICE_V3_INSTANCE, VOICE_V3_TIMESTAMP],
  );
  const tracking = await readTracking(runner, VOICE_V3_INSTANCE);
  const installed = tracking.length > 0;
  requireVoiceInstall(
    catalog?.alias === false &&
      (installed
        ? catalog.columns === 3 && catalog.objects === 3 && catalog.trigger
        : catalog.columns === 0 && catalog.objects === 0 && !catalog.trigger),
    'Partial or conflicting Voice V3 tracking or catalog',
  );
  if (installed) {
    verifyInstanceRows(VOICE_V3_INSTANCE, workspaceId, tracking);
    verifyInstanceRows(
      VOICE_V21_INSTANCE,
      workspaceId,
      await readTracking(runner, VOICE_V21_INSTANCE),
    );
  } else {
    requireVoiceInstall(
      (await inspectVoiceV21(runner, workspaceId)).state === 'installed',
      'Voice V2.1 must already be installed',
    );
  }

  const [history]: {
    calls: number;
    legs: number;
    offers: number;
    active: number;
    openOffers: number;
    durationSeconds: string;
  }[] = await runner.query(`SELECT count(*)::int AS calls,
      count(*) FILTER (WHERE status<>'finished')::int AS active,
      (SELECT count(*)::int FROM core."inconnectVoiceCallLeg") AS legs,
      (SELECT count(*)::int FROM core."inconnectVoiceInboundOffer") AS offers,
      (SELECT count(*)::int FROM core."inconnectVoiceInboundOffer" WHERE result IS NULL) AS "openOffers",
      COALESCE(sum("durationSeconds"),0)::text AS "durationSeconds"
      FROM core."inconnectVoiceCall"`);
  requireVoiceInstall(
    history &&
      history.calls >= 41 &&
      history.legs >= 74 &&
      history.offers >= 14 &&
      /^\d+$/.test(history.durationSeconds) &&
      BigInt(history.durationSeconds) >= BigInt(504),
    'The recorded Voice V2.1 closure inventory is incomplete',
  );
  return {
    ...history,
    state: installed ? ('installed' as const) : ('ready' as const),
  };
}

async function preservationDigest(runner: QueryRunner) {
  const [digest]: Record<string, string>[] = await runner.query(
    `SELECT
      (SELECT md5(COALESCE(string_agg((to_jsonb(c)-ARRAY['conference','conferenceDueAt'])::text,E'\\n' ORDER BY id),''))
        FROM core."inconnectVoiceCall" c) AS calls,
      (SELECT md5(COALESCE(string_agg((to_jsonb(l)-'conferenceParticipantId')::text,E'\\n' ORDER BY "accountSid","providerCallSid"),''))
        FROM core."inconnectVoiceCallLeg" l) AS legs,
      (SELECT md5(COALESCE(string_agg(to_jsonb(o)::text,E'\\n' ORDER BY id),''))
        FROM core."inconnectVoiceInboundOffer" o) AS offers,
      (SELECT md5(COALESCE(string_agg(to_jsonb(c)::text,E'\\n' ORDER BY "workspaceId",pool),''))
        FROM core."inconnectVoicePhoneCursor" c) AS distribution,
      (SELECT md5(COALESCE(string_agg(to_jsonb(m)::text,E'\\n' ORDER BY id),''))
        FROM core."upgradeMigration" m WHERE name<>$1) AS tracking,
      (SELECT md5(COALESCE(string_agg(to_jsonb(p)::text,E'\\n' ORDER BY id),''))
        FROM core."permissionFlag" p) AS permissions,
      (SELECT md5(COALESCE(string_agg(to_jsonb(g)::text,E'\\n' ORDER BY id),''))
        FROM core."rolePermissionFlag" g) AS grants`,
    [VOICE_V3_INSTANCE],
  );
  requireVoiceInstall(
    digest && Object.values(digest).every(Boolean),
    'Voice preservation digest is unavailable',
  );
  return JSON.stringify(digest);
}

export async function installVoiceV3(
  runner: QueryRunner,
  pid: number,
  workspaceId: string,
  backup: (snapshot: string) => Promise<void>,
) {
  const command = voiceV3Command();
  let committing = false;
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
    await runner.query(`LOCK TABLE core.workspace, core.application, core."objectMetadata", core."upgradeMigration",
      core."permissionFlag", core."rolePermissionFlag", core."inconnectVoiceCall", core."inconnectVoiceCallLeg",
      core."inconnectVoiceInboundOffer", core."inconnectVoicePhoneCursor" IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
    await runner.query(`SET LOCAL ROLE ${VOICE_DEV_LOCAL_R1.owner}`);
    const before = await inspectVoiceV3(runner, workspaceId);
    if (before.state === 'installed') {
      await runner.rollbackTransaction();
      return before;
    }
    requireVoiceInstall(
      before.active === 0 && before.openOffers === 0,
      'An active Voice call or offer still exists',
    );
    const digest = await preservationDigest(runner);
    const [snapshot]: { id: string }[] = await runner.query(
      'SELECT pg_export_snapshot() AS id',
    );
    requireVoiceInstall(
      snapshot && /^[a-f\d]+-[a-f\d]+-\d+$/i.test(snapshot.id),
      'Snapshot could not be pinned',
    );
    await backup(snapshot.id);
    await verifyOtherClientsStopped(runner);
    await command.runDataMigration();
    await command.up(runner);
    const rows = buildInstanceUpgradeMigrationRows({
      name: VOICE_V3_INSTANCE,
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
    const after = await inspectVoiceV3(runner, workspaceId);
    requireVoiceInstall(
      after.state === 'installed' &&
        (await preservationDigest(runner)) === digest,
      'Existing Voice history, tracking or grants changed',
    );
    committing = true;
    await runner.commitTransaction();
    return after;
  } catch (error) {
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } catch {
      throw Object.assign(
        new Error(
          'Transaction outcome uncertain. Run --inspect before any retry.',
        ),
        { cause: error },
      );
    }
    if (committing)
      throw Object.assign(
        new Error('Commit unconfirmed. Run --inspect before any retry.'),
        { cause: error },
      );
    throw error;
  }
}
