import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, type QueryRunner } from 'typeorm';

import {
  ConflictError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { resolveCommercialContactRequirements } from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-definition';
import { type ConditionalFieldRuleSet } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import { type FieldDependencySet } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import {
  type CommercialObjectStorage,
  type CommercialProcessConfiguration,
  invalidCommercialProcess,
  parseCommercialProcessDefinition,
  resolveCommercialProcess,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const CONFIG_SQL = `
  SELECT "revision"::text AS "revision", "definition"
  FROM "core"."inconnectCommercialProcess"
  WHERE "workspaceId" = $1 AND "objectMetadataId" = $2
`;
const EMPTY_CONFIG: CommercialProcessConfiguration = {
  revision: null,
  definition: null,
};
export const COMMERCIAL_TRIGGER = '"inconnect_commercial_transition"';

export const quoteCommercialIdentifier = (value: string) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(value))
    throw invalidCommercialProcess();
  return `"${value}"`;
};

export const commercialTable = (
  workspaceId: string,
  object: CommercialObjectStorage,
) =>
  `${quoteCommercialIdentifier(getWorkspaceSchemaName(workspaceId))}.${quoteCommercialIdentifier(computeObjectTargetTable(object))}`;

export const loadCommercialStorage = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectIds: string[],
) => {
  const rows: CommercialObjectStorage[] = await runner.query(
    `SELECT o.id, o."nameSingular", o."isActive", o."isRemote", o."isSystem",
            a."universalIdentifier" AS "applicationUniversalIdentifier"
     FROM "core"."objectMetadata" o
     JOIN "core"."application" a ON a.id = o."applicationId" AND a."workspaceId" = o."workspaceId"
     WHERE o."workspaceId" = $1 AND o.id = ANY($2::uuid[]) ORDER BY o.id`,
    [workspaceId, objectIds],
  );
  return rows;
};

export const loadCommercialFieldRules = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectId: string,
) => {
  const [dependencies]: FieldDependencySet[] = await runner.query(
    `SELECT "revision"::text, "dependencies" FROM "core"."inconnectFieldDependencySet"
     WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
    [workspaceId, objectId],
  );
  const [rules]: ConditionalFieldRuleSet[] = await runner.query(
    `SELECT "revision"::text, "rules" FROM "core"."inconnectConditionalFieldRuleSet"
     WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
    [workspaceId, objectId],
  );
  return {
    dependencies: dependencies ?? { revision: null, dependencies: [] },
    rules: rules ?? { revision: null, rules: [] },
  };
};

export const assertCommercialNumberUnique = async (
  runner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  folio: CommercialObjectStorage,
  fieldName: string,
) => {
  const [row]: { ready: boolean }[] = await runner.query(
    `SELECT EXISTS (
       SELECT FROM pg_catalog.pg_index i
       JOIN pg_catalog.pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
       WHERE i.indrelid = pg_catalog.to_regclass($1) AND a.attname = $2
         AND i.indisunique AND i.indisvalid AND i.indisready AND i.indnkeyatts = 1
         AND i.indpred IS NULL
     ) AS ready`,
    [commercialTable(workspaceId, folio), fieldName],
  );
  if (!row?.ready) throw invalidCommercialProcess();
};

@Injectable()
export class CommercialProcessSettingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(
    workspaceId: string,
    objectId: string,
  ): Promise<CommercialProcessConfiguration> {
    const [result]: CommercialProcessConfiguration[] =
      await this.dataSource.query(CONFIG_SQL, [workspaceId, objectId]);
    return result ?? EMPTY_CONFIG;
  }

  async publish(
    workspaceId: string,
    objectId: string,
    expectedRevision: string | null,
    candidate: unknown,
  ) {
    const definition =
      candidate === null ? null : parseCommercialProcessDefinition(candidate);

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const objectIds = definition
        ? [objectId, definition.folioObjectId]
        : [objectId];
      const storage = await loadCommercialStorage(
        manager,
        workspaceId,
        objectIds,
      );
      const lead = storage.find(({ id }) => id === objectId);
      if (!lead?.isActive || lead.isRemote || lead.isSystem)
        throw invalidCommercialProcess();
      const leadTable = commercialTable(workspaceId, lead);
      const tables = [
        ...new Set(
          storage.map((object) => commercialTable(workspaceId, object)),
        ),
      ].sort();
      await manager.query(
        `LOCK TABLE ${tables.join(', ')} IN SHARE ROW EXCLUSIVE MODE`,
      );
      const currentStorage = await loadCommercialStorage(
        manager,
        workspaceId,
        objectIds,
      );
      if (JSON.stringify(storage) !== JSON.stringify(currentStorage)) {
        throw new ConflictError(
          'Object metadata changed. Reload before publishing.',
        );
      }

      const [existing]: CommercialProcessConfiguration[] = await manager.query(
        `${CONFIG_SQL} FOR UPDATE`,
        [workspaceId, objectId],
      );
      if ((existing?.revision ?? null) !== expectedRevision) {
        throw new ConflictError(
          'Commercial process changed. Reload before publishing.',
        );
      }

      if (definition) {
        const fields = await manager
          .getRepository(FieldMetadataEntity)
          .createQueryBuilder('field')
          .where(
            'field."workspaceId" = :workspaceId AND field."objectMetadataId" IN (:...objectIds)',
            { workspaceId, objectIds },
          )
          .orderBy('field.id', 'ASC')
          .setLock('pessimistic_write')
          .getMany();
        const fieldRules = await loadCommercialFieldRules(
          manager,
          workspaceId,
          objectId,
        );
        const process = resolveCommercialProcess({
          objectId,
          definition,
          storage: currentStorage,
          fields,
          ...fieldRules,
        });
        const contact = definition.contactRequirements
          ? resolveCommercialContactRequirements(
              definition.contactRequirements,
              process.stage,
              process.phase,
              fields,
            )
          : undefined;
        await assertCommercialNumberUnique(
          manager,
          workspaceId,
          process.folio,
          process.number.name,
        );
        // Match CP-02/03: metadata writers waiting on these rows must recheck visibility.
        await manager.query(
          `UPDATE "core"."fieldMetadata" SET "options" = "options"
           WHERE "workspaceId" = $1 AND "objectMetadataId" = ANY($2::uuid[]) AND id = ANY($3::uuid[])`,
          [
            workspaceId,
            objectIds,
            fields
              .map(({ id }) => id)
              .filter(
                (id) =>
                  Object.values(definition).includes(id) ||
                  id === contact?.source.id ||
                  id === contact?.phone.id,
              ),
          ],
        );
      }

      if (!definition && !existing) return EMPTY_CONFIG;
      if (existing?.definition) {
        await manager.query(
          `DROP TRIGGER ${COMMERCIAL_TRIGGER} ON ${leadTable}`,
        );
      }
      const [result]: CommercialProcessConfiguration[] = await manager.query(
        `INSERT INTO "core"."inconnectCommercialProcess" ("workspaceId", "objectMetadataId", "revision", "definition")
         VALUES ($1, $2, 1, $3::jsonb)
         ON CONFLICT ("workspaceId", "objectMetadataId") DO UPDATE
         SET "revision" = "inconnectCommercialProcess"."revision" + 1, "definition" = EXCLUDED."definition"
         RETURNING "revision"::text, "definition"`,
        [workspaceId, objectId, definition ? JSON.stringify(definition) : null],
      );
      if (!result)
        throw new UserInputError('Commercial process publication failed.');
      if (definition) {
        // IDs are derived from the verified metadata row before embedding trigger arguments.
        const args = [workspaceId, lead.id].map((id) => {
          if (!/^[0-9a-f-]{36}$/i.test(id)) throw invalidCommercialProcess();
          return `'${id}'`;
        });
        await manager.query(`
          CREATE TRIGGER ${COMMERCIAL_TRIGGER}
          AFTER INSERT OR UPDATE ON ${leadTable}
          FOR EACH ROW EXECUTE FUNCTION "core"."inconnectGuardCommercialTransition"(${args.join(', ')})
        `);
      }
      return result;
    });
  }
}
