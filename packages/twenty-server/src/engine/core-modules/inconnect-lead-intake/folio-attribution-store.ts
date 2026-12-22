import { type QueryRunner } from 'typeorm';

import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export const readFolioAttributionAuthority = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  leadObjectId: string,
) => {
  const rows: {
    folioObjectId: string;
    relationFieldId: string;
    schemaName: string;
    folioTableName: string;
    leadTableName: string;
  }[] = await runner.query(
    `SELECT c."folioObjectId",c."relationFieldId",c."schemaName",c."folioTableName",c."leadTableName" FROM "core"."inconnectFolioAttributionConfiguration" c JOIN "core"."inconnectCommercialProcess" p ON p."workspaceId"=c."workspaceId" AND p."objectMetadataId"=c."leadObjectId" AND p.definition->>'folioObjectId'=c."folioObjectId"::text AND p.definition->>'folioLeadFieldId'=c."relationFieldId"::text WHERE c."workspaceId"=$1 AND c."leadObjectId"=$2`,
    [workspaceId, leadObjectId],
  );
  if (rows.length !== 1)
    throw new Error('FOLIO_ATTRIBUTION_AUTHORITY_UNAVAILABLE');
  const config = rows[0];
  const [trigger]: { ready: boolean }[] = await runner.query(
    `SELECT EXISTS(SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid=pg_catalog.to_regclass($1) AND t.tgname='inconnect_folio_attribution' AND (t.tgenabled='A' OR(t.tgenabled='O' AND current_setting('session_replication_role') IN('origin','local'))) AND NOT t.tgisinternal AND t.tgtype=5 AND t.tgconstraint=0 AND t.tgqual IS NULL AND t.tgfoid=pg_catalog.to_regprocedure('"core"."inconnectCaptureFolioAttribution"()') AND t.tgargs=convert_to($2::text,'UTF8')||decode('00','hex')||convert_to($3::text,'UTF8')||decode('00','hex')) AS ready`,
    [
      `${escapeIdentifier(config.schemaName)}.${escapeIdentifier(config.folioTableName)}`,
      workspaceId,
      config.folioObjectId,
    ],
  );
  if (trigger?.ready !== true)
    throw new Error('FOLIO_ATTRIBUTION_TRIGGER_NOT_READY');
  const fields: { fieldMetadataId: string }[] = await runner.query(
    `SELECT "fieldMetadataId" FROM "core"."inconnectFolioAttributionSelection" WHERE "workspaceId"=$1 AND "folioObjectId"=$2 AND "leadObjectId"=$3 ORDER BY "fieldMetadataId"`,
    [workspaceId, config.folioObjectId, leadObjectId],
  );
  if (!fields.length)
    throw new Error('FOLIO_ATTRIBUTION_AUTHORITY_UNAVAILABLE');
  return {
    ...config,
    fieldIds: fields.map(({ fieldMetadataId }) => fieldMetadataId),
  };
};

export const publishFolioAttribution = async (
  runner: Pick<QueryRunner, 'query'>,
  config: {
    workspaceId: string;
    leadObjectId: string;
    folioObjectId: string;
    relationFieldId: string;
    schemaName: string;
    folioTableName: string;
    leadTableName: string;
    relationColumn: string;
    attributionFieldIds: string[];
  },
) => {
  if (
    !config.attributionFieldIds.length ||
    ![config.workspaceId, config.folioObjectId].every((id) =>
      /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id),
    )
  )
    throw new Error('FOLIO_ATTRIBUTION_AUTHORITY_INVALID');
  await runner.query(
    `INSERT INTO "core"."inconnectFolioAttributionConfiguration" ("workspaceId","folioObjectId","leadObjectId","relationFieldId","schemaName","folioTableName","leadTableName","relationColumn") VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      config.workspaceId,
      config.folioObjectId,
      config.leadObjectId,
      config.relationFieldId,
      config.schemaName,
      config.folioTableName,
      config.leadTableName,
      config.relationColumn,
    ],
  );
  await runner.query(
    `INSERT INTO "core"."inconnectFolioAttributionSelection" ("workspaceId","folioObjectId","leadObjectId","fieldMetadataId") SELECT $1,$2,$3,unnest($4::uuid[])`,
    [
      config.workspaceId,
      config.folioObjectId,
      config.leadObjectId,
      config.attributionFieldIds,
    ],
  );
  await runner.query(
    `CREATE TRIGGER "inconnect_folio_attribution" AFTER INSERT ON ${escapeIdentifier(config.schemaName)}.${escapeIdentifier(config.folioTableName)} FOR EACH ROW EXECUTE FUNCTION "core"."inconnectCaptureFolioAttribution"('${config.workspaceId}','${config.folioObjectId}')`,
  );
};
