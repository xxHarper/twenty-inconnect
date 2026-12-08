import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796317200000)
export class CreateInconnectConditionalFieldRulesFastInstanceCommand implements FastInstanceCommand {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectConditionalFieldRuleSet" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "revision" bigint NOT NULL CHECK ("revision" > 0),
        "rules" jsonb NOT NULL CHECK (jsonb_typeof("rules") = 'array'),
        PRIMARY KEY ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectRequireConditionalField"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      DECLARE
        workspace_id uuid := TG_ARGV[0]::uuid;
        object_id uuid := TG_ARGV[1]::uuid;
        target_id uuid := TG_ARGV[2]::uuid;
        row_values jsonb := to_jsonb(NEW);
        rule_set jsonb;
        rule jsonb;
        target_name text;
        controller_name text;
        controller_options jsonb;
        controller_key text;
        target_value text;
      BEGIN
        SELECT "rules" INTO STRICT rule_set
        FROM "core"."inconnectConditionalFieldRuleSet"
        WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
        FOR SHARE;

        SELECT value INTO STRICT rule FROM jsonb_array_elements(rule_set)
        WHERE value->>'fieldId' = target_id::text;

        SELECT name INTO STRICT target_name FROM "core"."fieldMetadata"
        WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
          AND id = target_id AND "isActive" AND "type" IN ('TEXT', 'SELECT');

        IF NOT row_values ? target_name THEN
          RAISE EXCEPTION 'Conditional field rule storage is unavailable';
        END IF;

        IF rule->>'required' = 'when' THEN
          SELECT name, options INTO STRICT controller_name, controller_options
          FROM "core"."fieldMetadata"
          WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
            AND id = (rule->'condition'->>'controllerFieldId')::uuid
            AND "type" = 'SELECT' AND "isActive";

          IF NOT row_values ? controller_name OR NOT EXISTS (
            SELECT FROM jsonb_array_elements(controller_options) AS option_data
            WHERE "core"."inconnectFieldDependencyOptionKey"(option_data) = rule->'condition'->>'optionKey'
          ) THEN
            RAISE EXCEPTION 'Conditional field rule controller is unavailable';
          END IF;

          IF row_values->>controller_name IS NULL THEN RETURN NULL; END IF;

          SELECT "core"."inconnectFieldDependencyOptionKey"(option_data) INTO STRICT controller_key
          FROM jsonb_array_elements(controller_options) AS option_data
          WHERE option_data->>'value' = row_values->>controller_name;

          IF controller_key IS DISTINCT FROM rule->'condition'->>'optionKey' THEN
            RETURN NULL;
          END IF;
        ELSIF rule->>'required' IS DISTINCT FROM 'always' THEN
          RAISE EXCEPTION 'Conditional field rule is unavailable';
        END IF;

        target_value := row_values->>target_name;
        IF target_value IS NULL OR (
          target_value !~ ('[^[:space:]' || chr(160) || chr(5760) ||
            chr(8192) || '-' || chr(8202) || chr(8232) || chr(8233) ||
            chr(8239) || chr(8287) || chr(12288) || chr(65279) || ']')
        ) THEN
          RAISE EXCEPTION 'A required field is missing'
            USING ERRCODE = '23514', CONSTRAINT = 'inconnect_conditional_required_field';
        END IF;
        RETURN NULL;
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectProtectConditionalFieldRuleReferences"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      DECLARE
        rule_set jsonb;
      BEGIN
        IF TG_OP = 'UPDATE' AND
          (OLD.id, OLD."workspaceId", OLD."objectMetadataId", OLD.type, OLD."isActive", OLD.options)
          IS NOT DISTINCT FROM
          (NEW.id, NEW."workspaceId", NEW."objectMetadataId", NEW.type, NEW."isActive", NEW.options)
        THEN
          RETURN NEW;
        END IF;

        SELECT "rules" INTO rule_set FROM "core"."inconnectConditionalFieldRuleSet"
        WHERE "workspaceId" = OLD."workspaceId" AND "objectMetadataId" = OLD."objectMetadataId"
        FOR SHARE;

        IF NOT EXISTS (
          SELECT FROM jsonb_array_elements(rule_set) AS rule
          WHERE rule->>'fieldId' = OLD.id::text
            OR rule->'condition'->>'controllerFieldId' = OLD.id::text
        ) THEN
          IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' OR NOT NEW."isActive" OR
          (OLD.id, OLD."workspaceId", OLD."objectMetadataId", OLD.type)
          IS DISTINCT FROM
          (NEW.id, NEW."workspaceId", NEW."objectMetadataId", NEW.type)
        THEN
          RAISE EXCEPTION 'Remove conditional field rules before deactivating or removing the field'
            USING ERRCODE = '23514', CONSTRAINT = 'inconnect_conditional_field_rule_metadata';
        END IF;

        IF OLD.type = 'SELECT' AND (
          (
            SELECT jsonb_agg("core"."inconnectFieldDependencyOptionKey"(opt) ORDER BY position)
            FROM jsonb_array_elements(OLD.options) WITH ORDINALITY AS items(opt, position)
          ) IS DISTINCT FROM (
            SELECT jsonb_agg("core"."inconnectFieldDependencyOptionKey"(opt) ORDER BY position)
            FROM jsonb_array_elements(NEW.options) WITH ORDINALITY AS items(opt, position)
          ) OR EXISTS (
            SELECT FROM jsonb_array_elements(NEW.options) AS new_opt
            JOIN jsonb_array_elements(OLD.options) AS old_opt
              ON new_opt->>'value' = old_opt->>'value'
            WHERE "core"."inconnectFieldDependencyOptionKey"(new_opt)
              IS DISTINCT FROM "core"."inconnectFieldDependencyOptionKey"(old_opt)
          )
        ) THEN
          RAISE EXCEPTION 'Remove conditional field rules before rebuilding SELECT options'
            USING ERRCODE = '23514', CONSTRAINT = 'inconnect_conditional_field_rule_metadata';
        END IF;

        RETURN NEW;
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "inconnect_conditional_field_rule_references"
      BEFORE UPDATE OR DELETE ON "core"."fieldMetadata"
      FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectConditionalFieldRuleReferences"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER "inconnect_conditional_field_rule_references" ON "core"."fieldMetadata";
      DROP FUNCTION "core"."inconnectProtectConditionalFieldRuleReferences"();
      DROP FUNCTION "core"."inconnectRequireConditionalField"() CASCADE;
      DROP TABLE "core"."inconnectConditionalFieldRuleSet";
    `);
  }
}
