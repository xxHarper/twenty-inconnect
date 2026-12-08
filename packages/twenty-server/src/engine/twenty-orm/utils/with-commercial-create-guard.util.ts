import { msg } from '@lingui/core/macro';
import { type QueryRunner } from 'typeorm';

import {
  type CommercialInitialField,
  type CommercialInitialState,
  resolveCommercialInitialState,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import { parseCommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { quoteCommercialIdentifier } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { type FieldDependency } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TwentyORMException,
  TwentyORMExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

export const canPublishCommercialProcess = (
  object: Pick<FlatObjectMetadata, 'isSystem' | 'isRemote'>,
) => object.isSystem === false && object.isRemote === false;

const invalidInitialState = () =>
  new TwentyORMException(
    'The published commercial process has no valid initial state',
    TwentyORMExceptionCode.INVALID_INPUT,
    {
      userFriendlyMessage: msg`The published commercial process has no valid starting stage and phase.`,
    },
  );

const rejectedPair = () =>
  new TwentyORMException(
    'Commercial creation requires the configured initial stage and phase',
    TwentyORMExceptionCode.INVALID_INPUT,
    {
      userFriendlyMessage: msg`Create the record with the initial stage and phase, then use Change stage and phase.`,
    },
  );

export const unsupportedCommercialWrite = () =>
  new TwentyORMException(
    'Use Common Create or Common Update for records with a published commercial process',
    TwentyORMExceptionCode.METHOD_NOT_ALLOWED,
  );

const lockInitialState = async (
  runner: QueryRunner,
  workspaceId: string,
  objectId: string,
  table: { schema?: string; tableName: string },
) => {
  if (table.schema !== getWorkspaceSchemaName(workspaceId)) {
    throw invalidInitialState();
  }
  // Publications take SHARE ROW EXCLUSIVE before changing the process or the
  // matrix. Take the write lock before even deciding that no process applies.
  await runner.query(
    `LOCK TABLE ${quoteCommercialIdentifier(table.schema)}.${quoteCommercialIdentifier(table.tableName)} IN ROW EXCLUSIVE MODE`,
  );
  const [configuration]: {
    isolation: string;
    definition: unknown;
    dependencies: FieldDependency[] | null;
  }[] = await runner.query(
    `SELECT current_setting('transaction_isolation') AS isolation, p."definition", d."dependencies"
         FROM (VALUES ($1::uuid, $2::uuid)) AS target(workspace_id, object_id)
         LEFT JOIN "core"."inconnectCommercialProcess" p
           ON p."workspaceId" = target.workspace_id AND p."objectMetadataId" = target.object_id
         LEFT JOIN "core"."inconnectFieldDependencySet" d
           ON d."workspaceId" = p."workspaceId" AND d."objectMetadataId" = p."objectMetadataId"`,
    [workspaceId, objectId],
  );
  // An earlier repeatable snapshot can predate a publication even after the
  // table lock was acquired.
  if (!configuration || configuration.isolation !== 'read committed') {
    throw invalidInitialState();
  }
  if (configuration.definition === null) {
    return null;
  }

  let definition;
  try {
    definition = parseCommercialProcessDefinition(configuration.definition);
  } catch {
    throw invalidInitialState();
  }
  const fields: CommercialInitialField[] = await runner.query(
    `SELECT id, name, type, "isActive", "isSystem", "defaultValue", options
       FROM "core"."fieldMetadata"
      WHERE "workspaceId" = $1 AND "objectMetadataId" = $2
        AND id IN ($3, $4)
      ORDER BY id FOR SHARE`,
    [workspaceId, objectId, definition.stageFieldId, definition.phaseFieldId],
  );
  const initial = resolveCommercialInitialState(
    definition,
    fields,
    Array.isArray(configuration.dependencies) ? configuration.dependencies : [],
  );
  if (!initial) {
    throw invalidInitialState();
  }
  return initial;
};

export const validateCommercialCreateRows = (
  initial: CommercialInitialState,
  rows: unknown,
  allowDefaults: boolean,
) => {
  if (!Array.isArray(rows)) {
    throw rejectedPair();
  }
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw rejectedPair();
    }
    const stage: unknown = row[initial.stage.name];
    const phase: unknown = row[initial.phase.name];

    if (allowDefaults && stage === undefined && phase === undefined) {
      continue;
    }
    if (stage !== initial.stage.value || phase !== initial.phase.value) {
      throw rejectedPair();
    }
  }
};

export const withCommercialCreateGuard = async <Result>({
  runner,
  workspaceId,
  object,
  table,
  write,
}: {
  runner: QueryRunner;
  workspaceId: string;
  object: FlatObjectMetadata;
  table: { schema?: string; tableName: string };
  write: (initial: CommercialInitialState | null) => Promise<Result>;
}) => {
  if (!canPublishCommercialProcess(object)) {
    return write(null);
  }
  if (object.workspaceId !== workspaceId) {
    throw invalidInitialState();
  }
  const ownsTransaction = !runner.isTransactionActive;
  let hasSavepoint = false;
  try {
    if (ownsTransaction) {
      await runner.startTransaction('READ COMMITTED');
    }
    const initial = await lockInitialState(
      runner,
      workspaceId,
      object.id,
      table,
    );
    if (initial && !ownsTransaction) {
      // A returned physical default can disagree with metadata. Roll back only
      // the INSERT even when the caller handles the rejection in its own transaction.
      await runner.query('SAVEPOINT inconnect_commercial_create');
      hasSavepoint = true;
    }
    const result = await write(initial);
    if (ownsTransaction) {
      await runner.commitTransaction();
    } else if (hasSavepoint) {
      await runner.query('RELEASE SAVEPOINT inconnect_commercial_create');
    }
    return result;
  } catch (error) {
    if (ownsTransaction && runner.isTransactionActive) {
      await runner.rollbackTransaction();
    } else if (hasSavepoint) {
      await runner.query('ROLLBACK TO SAVEPOINT inconnect_commercial_create');
      await runner.query('RELEASE SAVEPOINT inconnect_commercial_create');
    }
    throw error;
  }
};
