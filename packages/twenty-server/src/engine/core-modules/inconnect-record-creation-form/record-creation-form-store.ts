import { type EntityManager, type QueryRunner } from 'typeorm';

import { parseCommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { loadCommercialFieldRules } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import {
  type CreationFields,
  type CreationForm,
  EMPTY_CREATION_FORM,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-definition';

type Queryable = Pick<EntityManager, 'query'>;

export const readCreationForm = async (
  runner: Queryable,
  workspaceId: string,
  objectId: string,
) => {
  const [form]: CreationForm[] = await runner.query(
    `SELECT "revision"::text, "enabled", "fieldIds"
       FROM "core"."inconnectRecordCreationForm"
      WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
    [workspaceId, objectId],
  );

  return form ?? EMPTY_CREATION_FORM;
};

export const lockCreationForm = (
  runner: Queryable,
  workspaceId: string,
  objectId: string,
  mode: 'shared' | 'exclusive' = 'exclusive',
) =>
  runner.query(
    mode === 'shared'
      ? 'SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))'
      : 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [`inconnect:record-creation-form:${workspaceId}:${objectId}`],
  );

export const readCreationFormModel = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectId: string,
  lock = false,
) => {
  const fields: CreationFields = await runner.query(
    `SELECT f."id", f."name", f."type", f."isActive", f."isSystem", f."isSystemSideEffect",
            f."isUIEditable", f."isNullable", f."defaultValue", f."options", f."settings",
            target.id AS "relationTargetObjectMetadataId"
       FROM "core"."fieldMetadata" f
       LEFT JOIN "core"."objectMetadata" target
         ON target.id = f."relationTargetObjectMetadataId" AND target."workspaceId" = f."workspaceId"
         AND target."isActive" AND NOT target."isRemote"
      WHERE f."workspaceId" = $1 AND f."objectMetadataId" = $2
      ORDER BY f.id ${lock ? 'FOR SHARE OF f' : ''}`,
    [workspaceId, objectId],
  );
  const [configuration]: { definition: unknown }[] = await runner.query(
    `SELECT "definition" FROM "core"."inconnectCommercialProcess"
      WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
    [workspaceId, objectId],
  );
  const { dependencies, rules } = await loadCommercialFieldRules(
    runner,
    workspaceId,
    objectId,
  );

  return {
    fields,
    process:
      configuration?.definition == null
        ? null
        : parseCommercialProcessDefinition(configuration.definition),
    dependencies: dependencies.dependencies,
    rules: rules.rules,
  };
};
