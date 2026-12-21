import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import { type QueryRunner } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { quoteCommercialIdentifier } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';

type FieldHistoryOrigin =
  | 'API'
  | 'LEAD_CAPTURE'
  | 'LEAD_DISTRIBUTOR'
  | 'COMMERCIAL_RULE'
  | 'WORKFLOW';

const originStorage = new AsyncLocalStorage<FieldHistoryOrigin>();

export const FIELD_HISTORY_TRIGGER_PRESENT_SQL = `EXISTS (
  SELECT FROM pg_catalog.pg_trigger t
  WHERE t.tgrelid = pg_catalog.to_regclass($3) AND t.tgname = 'inconnect_field_history'
    AND (t.tgenabled = 'A' OR (t.tgenabled = 'O' AND current_setting('session_replication_role') IN ('origin','local')))
    AND NOT t.tgisinternal AND t.tgtype = 21 AND t.tgconstraint = 0
    AND t.tgqual IS NULL AND t.tgattr::text = ''
    AND t.tgfoid = pg_catalog.to_regprocedure('"core"."inconnectCaptureFieldHistory"()')
    AND t.tgargs = convert_to($1::text, 'UTF8') || decode('00','hex') || convert_to($2::text, 'UTF8') || decode('00','hex')
)`;

export const withFieldHistoryOrigin = <Result>(
  origin: FieldHistoryOrigin,
  execute: () => Promise<Result>,
) => originStorage.run(origin, execute);

export const isFieldHistoryLead = (
  object: Pick<FlatObjectMetadata, 'nameSingular' | 'isSystem' | 'isRemote'>,
) =>
  object.nameSingular === 'lead' &&
  object.isSystem === false &&
  object.isRemote === false;

export const fieldHistoryProvenance = (
  auth: WorkspaceAuthContext,
  objectId: string,
) => {
  const identity = { workspaceId: auth.workspace.id, objectId };
  const origin = originStorage.getStore();
  switch (auth.type) {
    case 'user':
      return {
        ...identity,
        actorKind: 'MEMBER',
        actorId: auth.workspaceMemberId,
        actorName: [
          auth.workspaceMember.name?.firstName,
          auth.workspaceMember.name?.lastName,
        ]
          .filter(Boolean)
          .join(' '),
        source: origin ?? (auth.application ? 'APPLICATION' : 'MANUAL'),
      };
    case 'apiKey':
      return {
        ...identity,
        actorKind: 'API_KEY',
        actorId: auth.apiKey.id,
        actorName: auth.apiKey.name,
        source: origin ?? 'API',
      };
    case 'application':
      return {
        ...identity,
        actorKind: 'APPLICATION',
        actorId: auth.application.id,
        actorName: auth.application.name,
        source: origin ?? 'APPLICATION',
      };
    default:
      return null;
  }
};

// The setting is scoped to the exact authorized ORM statement and connection.
// It supplies attribution only; the normal permission checks still control SQL.
export const withFieldHistoryProvenance = async <Result>(
  runner: QueryRunner,
  auth: WorkspaceAuthContext,
  objectId: string,
  storage: { schema?: string; tableName: string },
  execute: () => Promise<Result>,
) => {
  // TypeORM nests an active transaction with a savepoint. Using its lifecycle
  // preserves the existing WorkspaceEventEmitter transaction-depth contract.
  await runner.startTransaction(
    runner.isTransactionActive ? undefined : 'READ COMMITTED',
  );
  try {
    if (!storage.schema || storage.schema !== auth.workspace.databaseSchema)
      throw new Error('Field history workspace storage is unavailable');
    const table = `${quoteCommercialIdentifier(storage.schema)}.${quoteCommercialIdentifier(storage.tableName)}`;
    // Match the Settings publication lock before observing its configuration.
    await runner.query(`LOCK TABLE ${table} IN ROW EXCLUSIVE MODE`);
    const [readiness]: { isolation: string; ready: boolean }[] =
      await runner.query(
        `
      SELECT current_setting('transaction_isolation') AS isolation,
        NOT COALESCE(c.enabled, false) OR ${FIELD_HISTORY_TRIGGER_PRESENT_SQL} AS ready
      FROM (VALUES ($1::uuid, $2::uuid)) target(workspace_id, object_id)
      LEFT JOIN "core"."inconnectFieldHistoryConfiguration" c
        ON c."workspaceId" = target.workspace_id AND c."objectMetadataId" = target.object_id
    `,
        [auth.workspace.id, objectId, table],
      );
    if (readiness?.isolation !== 'read committed' || readiness.ready !== true)
      throw new Error('Field history capture is unavailable');
    const [previous]: { value: string | null; operationId: string | null }[] =
      await runner.query(
        `SELECT current_setting('inconnect.field_history', true) AS value,
        current_setting('inconnect.field_history_operation', true) AS "operationId"`,
      );
    const operationId = previous.operationId || randomUUID();
    await runner.query(
      "SELECT set_config('inconnect.field_history_operation', $1, true)",
      [operationId],
    );
    const provenance = fieldHistoryProvenance(auth, objectId);
    await runner.query(
      "SELECT set_config('inconnect.field_history', $1, true)",
      [JSON.stringify(provenance ? { ...provenance, operationId } : null)],
    );
    const result = await execute();
    await runner.query(
      "SELECT set_config('inconnect.field_history', $1, true)",
      [previous.value ?? ''],
    );
    await runner.commitTransaction();
    return result;
  } catch (error) {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    throw error;
  }
};
