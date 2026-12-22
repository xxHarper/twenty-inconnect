import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { PermissionFlagType } from 'twenty-shared/constants';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { DataSource, type QueryRunner } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  ConflictError,
  ForbiddenError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  loadCommercialStorage,
  quoteCommercialIdentifier,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { FIELD_HISTORY_TRIGGER_PRESENT_SQL } from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';

const configurationTable = '"core"."inconnectFieldHistoryConfiguration"';
const selectionTable = '"core"."inconnectFieldHistorySelection"';
const triggerName = '"inconnect_field_history"';

type Configuration = { enabled: boolean; revision: string | null };
export type HistoryField = {
  id: string;
  label: string;
  name: string;
  type: string;
  column: string;
};

const configurationInput = z
  .object({
    enabled: z.boolean(),
    expectedRevision: z
      .string()
      .regex(/^[1-9][0-9]{0,18}$/)
      .nullable(),
    fieldIds: z.array(z.string().uuid()).max(500),
  })
  .strict();

export const loadHistoryLead = async (
  reader: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectId: string,
) => {
  const [object] = await loadCommercialStorage(reader, workspaceId, [objectId]);
  if (
    object?.isActive !== true ||
    object.isSystem !== false ||
    object.isRemote !== false ||
    object.nameSingular !== 'lead'
  ) {
    throw new ForbiddenError('Field history is unavailable for this object.');
  }
  return object;
};

export const loadHistoryFields = async (
  reader: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectId: string,
): Promise<HistoryField[]> =>
  reader.query(
    `
    SELECT f.id, f.name, f.label, f.type::text AS type, "core"."inconnectHistoryColumn"(f) AS "column"
    FROM "core"."fieldMetadata" f
    WHERE f."workspaceId" = $1 AND f."objectMetadataId" = $2
      AND "core"."inconnectHistoryColumn"(f) IS NOT NULL
    ORDER BY f.label, f.id
  `,
    [workspaceId, objectId],
  );

@Injectable()
export class FieldHistorySettingsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly permissions: PermissionsService,
    private readonly recordAccess: InconnectRecordAccessAuthorizationService,
  ) {}

  private async authorize(auth: UserWorkspaceAuthContext) {
    const workspaceId = auth.workspace.id;
    if (
      auth.workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE ||
      !(await this.recordAccess.isAuthenticatedWorkspaceMemberValid({
        workspaceId,
        authContext: auth,
      })) ||
      !(await this.permissions.userHasWorkspaceSettingPermission({
        workspaceId,
        userWorkspaceId: auth.userWorkspaceId,
        applicationId: auth.application?.id,
        setting: PermissionFlagType.SECURITY,
      })) ||
      !(await this.permissions.userHasWorkspaceSettingPermission({
        workspaceId,
        userWorkspaceId: auth.userWorkspaceId,
        applicationId: auth.application?.id,
        setting: PermissionFlagType.DATA_MODEL,
      }))
    ) {
      throw new ForbiddenError('Field history administration is unavailable.');
    }
  }

  private async configuration(
    reader: Pick<QueryRunner, 'query'>,
    workspaceId: string,
    objectId: string,
  ) {
    const [configuration]: Configuration[] = await reader.query(
      `SELECT enabled, revision::text FROM ${configurationTable} WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
      [workspaceId, objectId],
    );
    const selections: { fieldMetadataId: string }[] = await reader.query(
      `SELECT "fieldMetadataId" FROM ${selectionTable} WHERE "workspaceId" = $1 AND "objectMetadataId" = $2 ORDER BY "fieldMetadataId"`,
      [workspaceId, objectId],
    );
    return {
      ...(configuration ?? { enabled: false, revision: null }),
      fieldIds: selections.map(({ fieldMetadataId }) => fieldMetadataId),
    };
  }

  async read(auth: UserWorkspaceAuthContext, objectId: string) {
    await this.authorize(auth);
    const workspaceId = auth.workspace.id;
    await loadHistoryLead(this.dataSource.manager, workspaceId, objectId);
    const configuration = await this.configuration(
      this.dataSource.manager,
      workspaceId,
      objectId,
    );
    const fields = await loadHistoryFields(
      this.dataSource.manager,
      workspaceId,
      objectId,
    );
    return {
      ...configuration,
      availableFields: fields.map(({ id, label, name, type }) => ({
        id,
        label,
        name,
        type,
      })),
    };
  }

  async replace(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    input: unknown,
  ) {
    await this.authorize(auth);
    const result = configurationInput.safeParse(input);
    if (!result.success)
      throw new UserInputError('Invalid field history configuration.');
    const { enabled, expectedRevision } = result.data;
    const fieldIds = result.data.fieldIds.map((id) => id.toLowerCase());
    if (
      new Set(fieldIds).size !== fieldIds.length ||
      (enabled && !fieldIds.length)
    ) {
      throw new UserInputError('Select unique fields to track.');
    }
    const workspaceId = auth.workspace.id;
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const object = await loadHistoryLead(manager, workspaceId, objectId);
      const schema = auth.workspace.databaseSchema;
      if (!schema)
        throw new ForbiddenError('Workspace storage is unavailable.');
      const table = `${quoteCommercialIdentifier(schema)}.${quoteCommercialIdentifier(computeObjectTargetTable(object))}`;
      // Publication and record updates serialize through the same physical table.
      await manager.query(`LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE`);
      const freshObject = await loadHistoryLead(manager, workspaceId, objectId);
      if (JSON.stringify(freshObject) !== JSON.stringify(object))
        throw new ConflictError('Lead metadata changed. Reload settings.');
      const existing = await this.configuration(manager, workspaceId, objectId);
      if (existing.revision !== expectedRevision)
        throw new ConflictError('Field history changed. Reload settings.');
      const available = await loadHistoryFields(manager, workspaceId, objectId);
      const selected = available.filter(({ id }) => fieldIds.includes(id));
      if (selected.length !== fieldIds.length)
        throw new UserInputError('A selected field is unavailable.');
      const columns: { name: string }[] = await manager.query(
        `
        SELECT attname AS name FROM pg_catalog.pg_attribute
        WHERE attrelid = pg_catalog.to_regclass($1) AND attnum > 0 AND NOT attisdropped
      `,
        [table],
      );
      if (
        selected.some(({ column, type, name }) => {
          const required =
            type === 'PHONES'
              ? [
                  column,
                  `${name}PrimaryPhoneCountryCode`,
                  `${name}PrimaryPhoneCallingCode`,
                  `${name}AdditionalPhones`,
                ]
              : type === 'EMAILS'
                ? [column, `${name}AdditionalEmails`]
                : [column];
          return required.some(
            (requiredColumn) =>
              !columns.some(({ name }) => name === requiredColumn),
          );
        })
      ) {
        throw new UserInputError('Lead field storage is unavailable.');
      }
      const [configuration]: Configuration[] = await manager.query(
        `
        INSERT INTO ${configurationTable} ("workspaceId", "objectMetadataId", enabled, revision) VALUES ($1, $2, $3, 1)
        ON CONFLICT ("workspaceId", "objectMetadataId") DO UPDATE SET enabled = EXCLUDED.enabled,
          revision = "inconnectFieldHistoryConfiguration".revision + 1
        RETURNING enabled, revision::text
      `,
        [workspaceId, objectId, enabled],
      );
      await manager.query(
        `DELETE FROM ${selectionTable} WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
        [workspaceId, objectId],
      );
      await manager.query(
        `INSERT INTO ${selectionTable} ("workspaceId", "objectMetadataId", "fieldMetadataId")
        SELECT $1, $2, selected.id FROM unnest($3::uuid[]) AS selected(id)`,
        [workspaceId, objectId, fieldIds],
      );
      if (existing.revision === null) {
        const args = [workspaceId, object.id].map(
          (id) => `'${z.string().uuid().parse(id)}'`,
        );
        await manager.query(`CREATE TRIGGER ${triggerName} AFTER INSERT OR UPDATE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION "core"."inconnectCaptureFieldHistory"(${args.join(', ')})`);
      }
      if (enabled) {
        const [capture]: { ready: boolean }[] = await manager.query(
          `SELECT ${FIELD_HISTORY_TRIGGER_PRESENT_SQL} AS ready`,
          [workspaceId, objectId, table],
        );
        if (capture?.ready !== true)
          throw new ConflictError('Field history capture is unavailable.');
      }
      return {
        ...configuration,
        fieldIds,
        availableFields: available.map(({ id, label, name, type }) => ({
          id,
          label,
          name,
          type,
        })),
      };
    });
  }
}
