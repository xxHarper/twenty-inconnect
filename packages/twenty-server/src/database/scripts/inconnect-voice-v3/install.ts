import { parseEnv } from 'node:util';

import { type QueryRunner } from 'typeorm';

import { VOICE_DEV_LOCAL_R1 } from 'src/database/scripts/inconnect-voice-v12/voice-v12-install';
import { requireVoiceInstall } from 'src/database/scripts/inconnect-voice-v12/voice-v12-schema';
import {
  backupVoiceSnapshot,
  readPrivateVoiceFile,
  withVoiceConnection,
} from 'src/database/scripts/inconnect-voice-install-runtime';
import {
  inspectVoiceV3,
  installVoiceV3,
  voiceV3Command,
  VOICE_V3_INSTANCE,
  VOICE_V3_TIMESTAMP,
} from 'src/database/scripts/inconnect-voice-v3/voice-v3-install';

const target = VOICE_DEV_LOCAL_R1;
const version = '3';

async function main(args: string[]) {
  const command = voiceV3Command();
  const [option, timestamp] = args;
  if (option === '--plan' && args.length === 1) {
    const statements: string[] = [];
    await command.up({
      query: async (sql: string) => statements.push(sql),
    } as unknown as QueryRunner);
    process.stdout.write(
      JSON.stringify(
        {
          target: `${target.database}@${target.host}:${target.port}`,
          instance: VOICE_V3_INSTANCE,
          type: 'slow',
          dataMigration: 'empty',
          statements,
        },
        null,
        2,
      ) + '\n',
    );
    return;
  }
  const writing =
    option === '--install' &&
    args.length === 2 &&
    timestamp === VOICE_V3_TIMESTAMP;
  requireVoiceInstall(
    writing || (option === '--inspect' && args.length === 1),
    'Use --plan, --inspect or --install with the exact authorized Voice V3 timestamp',
  );

  process.umask(0o077);
  const config = parseEnv(await readPrivateVoiceFile('app.env'));
  const identity = (await readPrivateVoiceFile('verified-identity')).match(
    /^pg_system_identifier=\d+$/gm,
  );
  requireVoiceInstall(
    identity?.length === 1 &&
      identity[0] === `pg_system_identifier=${target.instance}`,
    'Dedicated Gate A identity differs',
  );
  const workspaceId = config.INCONNECT_VOICE_WORKSPACE_ID;
  requireVoiceInstall(
    workspaceId &&
      /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(
        workspaceId,
      ),
    'Missing dedicated Voice workspace',
  );
  if (writing)
    requireVoiceInstall(
      config.INCONNECT_VOICE_ENABLE_OUTBOUND === 'false' &&
        config.INCONNECT_VOICE_ENABLE_INBOUND === 'false' &&
        config.INCONNECT_VOICE_ENABLE_V3 !== 'true' &&
        config.INCONNECT_VOICE_V3_ENABLE_RECOVERY !== 'true',
      'Stop the dedicated API and persist the Voice flags off before installing',
    );
  const password = (await readPrivateVoiceFile('credentials/postgres')).trim();
  requireVoiceInstall(
    password.length > 0 && !/[\r\n\0]/.test(password),
    'Invalid dedicated database credential',
  );
  const result = await withVoiceConnection(
    version,
    password,
    async (runner, pid) => {
      if (writing)
        return installVoiceV3(runner, pid, workspaceId, (snapshot) =>
          backupVoiceSnapshot(snapshot, password, version, VOICE_V3_INSTANCE),
        );
      await runner.startTransaction('REPEATABLE READ');
      try {
        await runner.query('SET TRANSACTION READ ONLY');
        await runner.query('SET LOCAL search_path=pg_catalog');
        await runner.query(`SET LOCAL ROLE ${target.owner}`);
        return await inspectVoiceV3(runner, workspaceId);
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
      : 'Database operation failed. Inspect the dedicated state before retrying.';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
