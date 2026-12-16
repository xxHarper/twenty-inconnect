import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readTrialRegistry } from 'src/database/scripts/inconnect-messaging-accounting-trial/trial-registry';
import {
  inspectAccountingTrial,
  trialIdentitySchema,
  trialSnapshotSchema,
} from 'src/database/scripts/inconnect-messaging-accounting-trial/trial-plan';

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(path, 'utf8'));

try {
  const [mode, identity, baseline, afterFast, afterWorkspace, extra] =
    process.argv.slice(2);
  const registry = readTrialRegistry(resolve('packages/twenty-server'));

  if (mode === 'inventory' && identity === undefined) {
    process.stdout.write(JSON.stringify(registry, null, 2) + '\n');
  } else if (mode === 'plan' && identity && baseline && extra === undefined) {
    const report = inspectAccountingTrial(
      registry,
      trialIdentitySchema.parse(readJson(identity)),
      trialSnapshotSchema.parse(readJson(baseline)),
      afterFast === undefined
        ? undefined
        : trialSnapshotSchema.parse(readJson(afterFast)),
      afterWorkspace === undefined
        ? undefined
        : trialSnapshotSchema.parse(readJson(afterWorkspace)),
    );

    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    // A valid report still identifies a blocker for the financial-only command set.
    process.exitCode = 3;
  } else {
    throw new Error(
      'Use inventory | plan <identity.json> <baseline.json> [after-fast.json] [after-workspace.json]',
    );
  }
} catch (error) {
  process.stderr.write(
    `Offline preflight rejected: ${error instanceof Error ? error.message : 'unknown evidence error'}\n`,
  );
  process.exitCode = 1;
}
