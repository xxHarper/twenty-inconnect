import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource } from 'typeorm';

import { assertDependencyAllowsRequiredFieldRules } from 'src/engine/core-modules/inconnect-conditional-field-rules/assert-dependency-allows-required-field-rules';
import { type ConditionalFieldRuleSet } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import {
  ConflictError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  type FieldDependencySet,
  InvalidFieldDependencyError,
  validateFieldDependencies,
} from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const SELECT_SET = `
  SELECT "revision"::text AS "revision", "dependencies"
  FROM "core"."inconnectFieldDependencySet"
  WHERE "workspaceId" = $1 AND "objectMetadataId" = $2
`;

const EMPTY_SET: FieldDependencySet = { revision: null, dependencies: [] };

type ObjectStorageMetadata = {
  nameSingular: string;
  applicationUniversalIdentifier: string;
  isRemote: boolean;
  isActive: boolean;
};

const SELECT_OBJECT_STORAGE = `
  SELECT o."nameSingular", o."isActive", o."isRemote",
         a."universalIdentifier" AS "applicationUniversalIdentifier"
  FROM "core"."objectMetadata" o
  JOIN "core"."application" a
    ON a."id" = o."applicationId" AND a."workspaceId" = o."workspaceId"
  WHERE o."workspaceId" = $1 AND o."id" = $2
`;

const quotedIdentifier = (name: string): string => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || name.length > 63) {
    throw new UserInputError('Object storage is unavailable');
  }

  return `"${name}"`;
};

@Injectable()
export class FieldDependencySettingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(
    workspaceId: string,
    objectId: string,
  ): Promise<FieldDependencySet> {
    const rows: FieldDependencySet[] = await this.dataSource.query(SELECT_SET, [
      workspaceId,
      objectId,
    ]);

    return rows[0] ?? EMPTY_SET;
  }

  async replace({
    workspaceId,
    objectId,
    expectedRevision,
    dependencies: candidate,
  }: {
    workspaceId: string;
    objectId: string;
    expectedRevision: string | null;
    dependencies: unknown;
  }): Promise<FieldDependencySet> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const identity = [workspaceId, objectId];
      const objects: ObjectStorageMetadata[] = await manager.query(
        SELECT_OBJECT_STORAGE,
        identity,
      );
      const object = objects[0];

      if (!object?.isActive || object.isRemote) {
        throw new UserInputError('Object unavailable for field dependencies');
      }

      const schema = getWorkspaceSchemaName(workspaceId);
      const table = computeObjectTargetTable(object);
      const target = `${quotedIdentifier(schema)}.${quotedIdentifier(table)}`;

      // Serialize publication with writes to this object, including first activation.
      await manager.query(`LOCK TABLE ${target} IN SHARE ROW EXCLUSIVE MODE`);

      const [lockedObject]: ObjectStorageMetadata[] = await manager.query(
        `${SELECT_OBJECT_STORAGE} FOR SHARE OF o, a`,
        identity,
      );

      if (
        !lockedObject?.isActive ||
        lockedObject.isRemote ||
        computeObjectTargetTable(lockedObject) !== table
      ) {
        throw new ConflictError(
          'Object storage changed. Reload before saving.',
        );
      }

      const fields = await manager
        .getRepository(FieldMetadataEntity)
        .createQueryBuilder('field')
        .where(
          'field.workspaceId = :workspaceId AND field.objectMetadataId = :objectId',
          {
            workspaceId,
            objectId,
          },
        )
        .andWhere('field.type = :type', { type: 'SELECT' })
        .orderBy('field.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();

      const existing: FieldDependencySet[] = await manager.query(
        `${SELECT_SET} FOR UPDATE`,
        identity,
      );
      const current = existing[0] ?? EMPTY_SET;

      if (current.revision !== expectedRevision) {
        throw new ConflictError(
          'Field dependencies changed. Reload the configuration before saving.',
        );
      }

      let dependencies;

      try {
        dependencies = validateFieldDependencies(candidate, fields);
      } catch (error) {
        if (!(error instanceof InvalidFieldDependencyError)) {
          throw error;
        }

        throw new UserInputError(
          'Use active SELECT fields from this object and valid option pairs. A dependent field can have one controller and cannot control another field.',
        );
      }

      if (current.revision === null && dependencies.length === 0) {
        return EMPTY_SET;
      }

      if (dependencies.length > 0) {
        const [conditionalRules]: Pick<ConditionalFieldRuleSet, 'rules'>[] =
          await manager.query(
            `SELECT "rules" FROM "core"."inconnectConditionalFieldRuleSet"
           WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
            identity,
          );
        assertDependencyAllowsRequiredFieldRules(
          conditionalRules?.rules ?? [],
          dependencies,
          fields,
        );
      }

      const referencedFieldIds = [
        ...new Set(
          dependencies.flatMap((dependency) => [
            dependency.controllerFieldId,
            dependency.dependentFieldId,
          ]),
        ),
      ];

      if (referencedFieldIds.length > 0) {
        // Change the tuple version so an older metadata transaction cannot miss first publication.
        await manager.query(
          `UPDATE "core"."fieldMetadata"
           SET "options" = "options"
           WHERE "workspaceId" = $1 AND "objectMetadataId" = $2 AND "id" = ANY($3::uuid[])`,
          [...identity, referencedFieldIds],
        );
      }

      const updated: FieldDependencySet[] = await manager.query(
        `INSERT INTO "core"."inconnectFieldDependencySet"
           ("workspaceId", "objectMetadataId", "revision", "dependencies")
         VALUES ($1, $2, 1, $3::jsonb)
         ON CONFLICT ("workspaceId", "objectMetadataId") DO UPDATE
         SET "revision" = "inconnectFieldDependencySet"."revision" + 1,
             "dependencies" = EXCLUDED."dependencies"
         RETURNING "revision"::text AS "revision", "dependencies"`,
        [...identity, JSON.stringify(dependencies)],
      );

      if (current.revision === null) {
        // Both arguments are UUIDs from authenticated or schema-validated identities.
        if (!identity.every((id) => /^[0-9a-f-]{36}$/i.test(id))) {
          throw new Error('Invalid field dependency storage identity');
        }

        await manager.query(`
          CREATE TRIGGER "inconnect_field_dependencies"
          AFTER INSERT OR UPDATE ON ${target}
          FOR EACH ROW EXECUTE FUNCTION "core"."inconnectValidateFieldDependencies"(
            '${workspaceId}', '${objectId}'
          )
        `);
      }

      return updated[0];
    });
  }
}
