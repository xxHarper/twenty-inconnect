import { type QueryRunner } from 'typeorm';
import { FieldMetadataType } from 'twenty-shared/types';

import { defaultCommercialOptionKey } from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

import { type parseInconnectPhoneIdentity } from 'src/engine/utils/inconnect-phone-identity.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export const leadIdentityConfigurationTable =
  '"core"."inconnectLeadIdentityConfiguration"';
export const leadIdentityTable = '"core"."inconnectLeadIdentity"';

export type LeadIdentityConfiguration = {
  workspaceId: string;
  objectMetadataId: string;
  phoneFieldId: string;
  emailFieldId: string;
  schemaName: string;
  tableName: string;
  phoneName: string;
  emailName: string;
  dateFieldId: string;
  typeFieldId: string;
  countFieldId: string;
  newOptionKey: string;
  matchOnlyPhoneFields?: { id: string; name: string }[];
  sourceFieldId?: string | null;
  unitFieldId?: string | null;
  whatsappSource?: LeadIntakeConfiguredValue | null;
  whatsappUnit?: LeadIntakeConfiguredValue | null;
};

type LeadIntakeConfiguredValue =
  | { kind: 'TEXT'; value: string }
  | { kind: 'SELECT'; optionKey: string }
  | { kind: 'BOOLEAN'; value: boolean };

const matchOnlyTable = '"core"."inconnectLeadIdentityMatchOnlyField"';

export const readLeadIdentityConfiguration = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectMetadataId: string,
): Promise<LeadIdentityConfiguration | null> => {
  const rows: LeadIdentityConfiguration[] = await runner.query(
    `SELECT * FROM ${leadIdentityConfigurationTable} WHERE "workspaceId"=$1 AND "objectMetadataId"=$2`,
    [workspaceId, objectMetadataId],
  );
  if (rows.length > 1) throw new Error('LEAD_IDENTITY_AUTHORITY_INVALID');
  if (!rows[0]) return null;
  const matchOnlyPhoneFields: { id: string; name: string }[] =
    await runner.query(
      `SELECT "fieldMetadataId" AS id, name FROM ${matchOnlyTable} WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 ORDER BY "fieldMetadataId"`,
      [workspaceId, objectMetadataId],
    );
  return { ...rows[0], matchOnlyPhoneFields };
};

export const isLeadIdentityStorageInstalled = async (
  runner: Pick<QueryRunner, 'query'>,
) => {
  // Existing F13 installations can predate the additive Fast. A present table
  // always uses database authority, including errors from its required reads.
  const rows: { installed: boolean }[] = await runner.query(
    `SELECT pg_catalog.to_regclass('"core"."inconnectLeadIdentityConfiguration"') IS NOT NULL AS installed`,
  );
  if (rows.length !== 1 || typeof rows[0].installed !== 'boolean')
    throw new Error('LEAD_IDENTITY_AUTHORITY_INVALID');
  return rows[0].installed;
};

export const readInstalledLeadIdentityConfiguration = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectMetadataId: string,
) => {
  return (await isLeadIdentityStorageInstalled(runner))
    ? readLeadIdentityConfiguration(runner, workspaceId, objectMetadataId)
    : null;
};

export const resolveLeadIdentityInitialFields = (
  config: LeadIdentityConfiguration,
  fields: FieldMetadataEntity[],
) => {
  const date = fields.find(({ id }) => id === config.dateFieldId);
  const type = fields.find(({ id }) => id === config.typeFieldId);
  const count = fields.find(({ id }) => id === config.countFieldId);
  const option = type?.options?.filter(
    (item) =>
      config.newOptionKey ===
      (item.id ? `id:${item.id}` : `value:${item.value}`),
  );
  if (
    date?.type !== FieldMetadataType.DATE_TIME ||
    type?.type !== FieldMetadataType.SELECT ||
    count?.type !== FieldMetadataType.NUMBER ||
    option?.length !== 1 ||
    defaultCommercialOptionKey(type) !== config.newOptionKey ||
    [date, type, count].some(
      (field) =>
        field.workspaceId !== config.workspaceId ||
        field.objectMetadataId !== config.objectMetadataId ||
        !field.isActive ||
        field.isSystem ||
        field.isSystemSideEffect ||
        !field.isUIEditable,
    )
  )
    throw new Error('LEAD_INTAKE_INITIAL_METADATA_UNAVAILABLE');
  const resolveConfiguredValue = (
    id: string | null | undefined,
    raw: LeadIntakeConfiguredValue | null | undefined,
  ) => {
    if (!raw) return undefined;
    const field = fields.find((item) => item.id === id);
    if (
      !field ||
      field.workspaceId !== config.workspaceId ||
      field.objectMetadataId !== config.objectMetadataId ||
      !field.isActive ||
      field.isSystem ||
      field.isSystemSideEffect ||
      !field.isUIEditable
    )
      throw new Error('LEAD_INTAKE_INITIAL_METADATA_UNAVAILABLE');
    if (raw.kind === 'SELECT' && field.type === FieldMetadataType.SELECT) {
      const options = field.options?.filter(
        (item) =>
          raw.optionKey === (item.id ? `id:${item.id}` : `value:${item.value}`),
      );
      if (options?.length === 1)
        return {
          id: field.id,
          name: field.name,
          fieldType: field.type,
          value: options[0].value,
        };
    } else if (
      (raw.kind === 'TEXT' &&
        field.type === FieldMetadataType.TEXT &&
        typeof raw.value === 'string' &&
        raw.value.trim()) ||
      (raw.kind === 'BOOLEAN' &&
        field.type === FieldMetadataType.BOOLEAN &&
        typeof raw.value === 'boolean')
    ) {
      return {
        id: field.id,
        name: field.name,
        fieldType: field.type,
        value: raw.value,
      };
    }
    throw new Error('LEAD_INTAKE_INITIAL_METADATA_UNAVAILABLE');
  };
  const source = resolveConfiguredValue(
    config.sourceFieldId,
    config.whatsappSource,
  );
  const unit = resolveConfiguredValue(config.unitFieldId, config.whatsappUnit);
  return {
    date: { id: date.id, name: date.name, fieldType: date.type },
    type: {
      id: type.id,
      name: type.name,
      fieldType: type.type,
      value: option[0].value,
    },
    count: { id: count.id, name: count.name, fieldType: count.type },
    ...(source ? { source } : {}),
    ...(unit ? { unit } : {}),
  };
};

export const leadIntakeInitialFields = (
  intake: ReturnType<typeof resolveLeadIdentityInitialFields> | undefined,
) =>
  intake
    ? [
        intake.date,
        intake.type,
        intake.count,
        ...(intake.source ? [intake.source] : []),
        ...(intake.unit ? [intake.unit] : []),
      ]
    : [];

export const assertLeadIdentityTrigger = async (
  runner: Pick<QueryRunner, 'query'>,
  config: LeadIdentityConfiguration,
) => {
  const rows: { ready: boolean }[] = await runner.query(
    `SELECT EXISTS (SELECT FROM pg_catalog.pg_trigger t
      WHERE t.tgrelid=pg_catalog.to_regclass($1) AND t.tgname='inconnect_lead_identity'
      AND (t.tgenabled='A' OR (t.tgenabled='O' AND current_setting('session_replication_role') IN ('origin','local')))
      AND NOT t.tgisinternal AND t.tgtype=29 AND t.tgconstraint=0 AND t.tgqual IS NULL
      AND t.tgfoid=pg_catalog.to_regprocedure('"core"."inconnectCaptureLeadIdentity"()')
      AND t.tgargs=convert_to($2::text,'UTF8') || decode('00','hex') || convert_to($3::text,'UTF8') || decode('00','hex')) AS ready`,
    [
      `${escapeIdentifier(config.schemaName)}.${escapeIdentifier(config.tableName)}`,
      config.workspaceId,
      config.objectMetadataId,
    ],
  );
  if (rows.length !== 1 || rows[0].ready !== true)
    throw new Error('LEAD_IDENTITY_TRIGGER_NOT_READY');
};

export const lockLeadIdentityTable = async (
  runner: Pick<QueryRunner, 'query'>,
  config: LeadIdentityConfiguration,
) => {
  await runner.query(
    `LOCK TABLE ${escapeIdentifier(config.schemaName)}.${escapeIdentifier(config.tableName)} IN EXCLUSIVE MODE`,
  );
  await assertLeadIdentityTrigger(runner, config);
};

export const publishLeadIdentity = async (
  runner: Pick<QueryRunner, 'query'>,
  config: LeadIdentityConfiguration,
) => {
  const table = `${escapeIdentifier(config.schemaName)}.${escapeIdentifier(config.tableName)}`;
  await runner.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
  // No historical attribution is invented: register only the identities
  // physically present at publication, including soft-deleted records.
  await runner.query(
    `INSERT INTO ${leadIdentityConfigurationTable}("workspaceId","objectMetadataId","phoneFieldId","emailFieldId","schemaName","tableName","phoneName","emailName","dateFieldId","typeFieldId","countFieldId","newOptionKey","sourceFieldId","unitFieldId","whatsappSource","whatsappUnit") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      config.workspaceId,
      config.objectMetadataId,
      config.phoneFieldId,
      config.emailFieldId,
      config.schemaName,
      config.tableName,
      config.phoneName,
      config.emailName,
      config.dateFieldId,
      config.typeFieldId,
      config.countFieldId,
      config.newOptionKey,
      config.sourceFieldId ?? null,
      config.unitFieldId ?? null,
      config.whatsappSource ?? null,
      config.whatsappUnit ?? null,
    ],
  );
  for (const field of config.matchOnlyPhoneFields ?? []) {
    await runner.query(
      `INSERT INTO ${matchOnlyTable}("workspaceId","objectMetadataId","fieldMetadataId",name) VALUES($1,$2,$3,$4)`,
      [config.workspaceId, config.objectMetadataId, field.id, field.name],
    );
  }
  await runner.query(
    `INSERT INTO ${leadIdentityTable}("workspaceId","objectMetadataId",kind,identity,"recordId",active)
    SELECT $1,$2,k.kind,k.identity,r.id,true FROM ${table} r
    CROSS JOIN LATERAL (SELECT DISTINCT 'PHONE' AS kind,"core"."inconnectLeadIdentityKey"(to_jsonb(r),p.name,'PHONE') AS identity
      FROM unnest($3::text[]) p(name) UNION ALL SELECT 'EMAIL',"core"."inconnectLeadIdentityKey"(to_jsonb(r),$4,'EMAIL')) k
    WHERE k.identity IS NOT NULL`,
    [
      config.workspaceId,
      config.objectMetadataId,
      [
        config.phoneName,
        ...(config.matchOnlyPhoneFields ?? []).map(({ name }) => name),
      ],
      config.emailName,
    ],
  );
  // The IDs are obtained from authenticated workspace/metadata references.
  // Reject any non-UUID string before using trigger arguments in DDL.
  if (
    ![config.workspaceId, config.objectMetadataId].every((id) =>
      /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id),
    )
  )
    throw new Error('LEAD_IDENTITY_AUTHORITY_INVALID');
  await runner.query(`CREATE TRIGGER "inconnect_lead_identity" AFTER INSERT OR UPDATE OR DELETE ON ${table}
    FOR EACH ROW EXECUTE FUNCTION "core"."inconnectCaptureLeadIdentity"('${config.workspaceId}','${config.objectMetadataId}')`);
  await assertLeadIdentityTrigger(runner, config);
};

type IdentityRow = { recordId: string; active: boolean };

export const resolveLeadIdentity = async (
  runner: Pick<QueryRunner, 'query'>,
  config: LeadIdentityConfiguration,
  phone: ReturnType<typeof parseInconnectPhoneIdentity>,
  email: string | undefined,
) => {
  const rows: IdentityRow[] = await runner.query(
    `SELECT "recordId", active FROM ${leadIdentityTable}
     WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 AND
       ((kind='PHONE' AND identity=$3) OR (kind='EMAIL' AND identity=$4)) FOR SHARE`,
    [
      config.workspaceId,
      config.objectMetadataId,
      phone?.canonicalIdentity ?? null,
      email ?? null,
    ],
  );
  if (
    rows.length > 2 ||
    rows.some(
      ({ recordId, active }) =>
        typeof recordId !== 'string' ||
        !recordId ||
        typeof active !== 'boolean',
    )
  )
    throw new Error('LEAD_IDENTITY_AUTHORITY_INVALID');
  const ids = new Set(rows.map(({ recordId }) => recordId));
  if (ids.size > 1) return { state: 'CONFLICT' as const };
  if (!rows.length) return { state: 'NO_MATCH' as const };
  if (!rows.some(({ active }) => active))
    return { state: 'HISTORICAL' as const };
  return { state: 'UNIQUE' as const, recordId: rows[0].recordId };
};
