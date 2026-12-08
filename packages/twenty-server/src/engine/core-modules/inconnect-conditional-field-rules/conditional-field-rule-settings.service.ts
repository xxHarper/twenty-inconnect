import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource } from 'typeorm';

import { assertDependencyAllowsRequiredFieldRules } from 'src/engine/core-modules/inconnect-conditional-field-rules/assert-dependency-allows-required-field-rules';
import {
  type ConditionalFieldRule,
  type ConditionalFieldRuleSet,
  parseConditionalFieldRules,
} from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import {
  ConflictError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { type FieldDependencySet } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const READ_RULE_SET = `
  SELECT "revision"::text AS "revision", "rules"
  FROM "core"."inconnectConditionalFieldRuleSet"
  WHERE "workspaceId" = $1 AND "objectMetadataId" = $2
`;

const READ_STORAGE = `
  SELECT o."nameSingular", o."isActive", o."isRemote",
         a."universalIdentifier" AS "applicationUniversalIdentifier"
  FROM "core"."objectMetadata" o
  JOIN "core"."application" a
    ON a."id" = o."applicationId" AND a."workspaceId" = o."workspaceId"
  WHERE o."workspaceId" = $1 AND o."id" = $2
`;

type Storage = {
  nameSingular: string;
  applicationUniversalIdentifier: string;
  isRemote: boolean;
  isActive: boolean;
};

const EMPTY_RULE_SET: ConditionalFieldRuleSet = { revision: null, rules: [] };
const quote = (name: string) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name)) {
    throw new UserInputError('Conditional field rule storage is unavailable.');
  }

  return `"${name}"`;
};
const uuidLiteral = (id: string) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new UserInputError('Invalid field rule identity.');
  }

  return `'${id}'`;
};
const triggerName = (rule: ConditionalFieldRule) =>
  quote(`inconnect_require_${rule.fieldId.replace(/-/g, '')}`);

@Injectable()
export class ConditionalFieldRuleSettingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(
    workspaceId: string,
    objectId: string,
  ): Promise<ConditionalFieldRuleSet> {
    const [row]: ConditionalFieldRuleSet[] = await this.dataSource.query(
      READ_RULE_SET,
      [workspaceId, objectId],
    );

    return row ?? EMPTY_RULE_SET;
  }

  async replace({
    workspaceId,
    objectId,
    expectedRevision,
    candidate,
  }: {
    workspaceId: string;
    objectId: string;
    expectedRevision: string | null;
    candidate: unknown;
  }) {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const identity = [workspaceId, objectId];
      const [object]: Storage[] = await manager.query(READ_STORAGE, identity);

      if (!object?.isActive || object.isRemote) {
        throw new UserInputError(
          'Object unavailable for conditional field rules.',
        );
      }

      const table = computeObjectTargetTable(object);
      const target = `${quote(getWorkspaceSchemaName(workspaceId))}.${quote(table)}`;
      // The same database lock orders publication, dependency changes and record writes.
      await manager.query(`LOCK TABLE ${target} IN SHARE ROW EXCLUSIVE MODE`);
      const [lockedObject]: Storage[] = await manager.query(
        `${READ_STORAGE} FOR SHARE OF o, a`,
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
          { workspaceId, objectId },
        )
        .andWhere('field.type IN (:...types)', { types: ['TEXT', 'SELECT'] })
        .orderBy('field.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();
      const [stored]: ConditionalFieldRuleSet[] = await manager.query(
        `${READ_RULE_SET} FOR UPDATE`,
        identity,
      );
      const current = stored ?? EMPTY_RULE_SET;

      if (current.revision !== expectedRevision) {
        throw new ConflictError('Field rules changed. Reload before saving.');
      }

      const rules = parseConditionalFieldRules(candidate, fields);
      const [dependencies]: Pick<FieldDependencySet, 'dependencies'>[] =
        await manager.query(
          `SELECT "dependencies" FROM "core"."inconnectFieldDependencySet"
         WHERE "workspaceId" = $1 AND "objectMetadataId" = $2`,
          identity,
        );
      assertDependencyAllowsRequiredFieldRules(
        rules,
        dependencies?.dependencies ?? [],
        fields,
      );

      if (!stored && rules.length === 0) {
        return EMPTY_RULE_SET;
      }

      const referencedIds = [
        ...new Set(
          rules.flatMap(({ fieldId, condition }) =>
            condition ? [fieldId, condition.controllerFieldId] : [fieldId],
          ),
        ),
      ];

      if (referencedIds.length > 0) {
        await manager.query(
          `UPDATE "core"."fieldMetadata" SET "options" = "options"
           WHERE "workspaceId" = $1 AND "objectMetadataId" = $2 AND "id" = ANY($3::uuid[])`,
          [...identity, referencedIds],
        );
      }

      const currentRequired = current.rules.filter(
        (rule) => rule.required !== 'optional',
      );
      for (const rule of currentRequired) {
        await manager.query(`DROP TRIGGER ${triggerName(rule)} ON ${target}`);
      }

      const [updated]: ConditionalFieldRuleSet[] = await manager.query(
        `INSERT INTO "core"."inconnectConditionalFieldRuleSet" ("workspaceId", "objectMetadataId", "revision", "rules")
         VALUES ($1, $2, 1, $3::jsonb)
         ON CONFLICT ("workspaceId", "objectMetadataId") DO UPDATE
         SET "revision" = "inconnectConditionalFieldRuleSet"."revision" + 1, "rules" = EXCLUDED."rules"
         RETURNING "revision"::text AS "revision", "rules"`,
        [...identity, JSON.stringify(rules)],
      );

      const fieldsById = new Map(fields.map((field) => [field.id, field.name]));
      const required = rules.filter((rule) => rule.required !== 'optional');
      for (const rule of required) {
        const ids = rule.condition
          ? [rule.fieldId, rule.condition.controllerFieldId]
          : [rule.fieldId];
        const columns = ids
          .map((id) => quote(fieldsById.get(id) ?? ''))
          .join(', ');
        const args = [...identity, rule.fieldId].map(uuidLiteral).join(', ');

        await manager.query(`
          CREATE TRIGGER ${triggerName(rule)}
          AFTER INSERT OR UPDATE OF ${columns} ON ${target}
          FOR EACH ROW EXECUTE FUNCTION "core"."inconnectRequireConditionalField"(${args})
        `);
      }

      return updated;
    });
  }
}
