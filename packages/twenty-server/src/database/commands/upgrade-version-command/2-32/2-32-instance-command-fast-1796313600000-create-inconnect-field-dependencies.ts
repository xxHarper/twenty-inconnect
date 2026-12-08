import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796313600000)
export class CreateInconnectFieldDependenciesFastInstanceCommand implements FastInstanceCommand {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectFieldDependencySet" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "revision" bigint NOT NULL CHECK ("revision" > 0),
        "dependencies" jsonb NOT NULL CHECK (jsonb_typeof("dependencies") = 'array'),
        PRIMARY KEY ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectFieldDependencyOptionKey"(option_data jsonb)
      RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog
      AS $body$
        SELECT CASE WHEN nullif(option_data->>'id', '') IS NULL
          THEN 'value:' || (option_data->>'value')
          ELSE 'id:' || (option_data->>'id')
        END
      $body$
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectValidateFieldDependencies"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      DECLARE
        workspace_id uuid := TG_ARGV[0]::uuid;
        object_id uuid := TG_ARGV[1]::uuid;
        new_values jsonb := to_jsonb(NEW);
        old_values jsonb;
        dependency_set jsonb;
        dependency jsonb;
        controller "core"."fieldMetadata"%ROWTYPE;
        dependent "core"."fieldMetadata"%ROWTYPE;
        controller_value text;
        dependent_value text;
        controller_key text;
        dependent_key text;
      BEGIN
        SELECT "dependencies" INTO STRICT dependency_set
          FROM "core"."inconnectFieldDependencySet"
          WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
          FOR SHARE;

        IF TG_OP = 'UPDATE' THEN
          old_values := to_jsonb(OLD);
        END IF;

        FOR dependency IN SELECT value FROM jsonb_array_elements(dependency_set) LOOP
          SELECT * INTO STRICT controller FROM "core"."fieldMetadata"
            WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
              AND "id" = (dependency->>'controllerFieldId')::uuid
              AND "type" = 'SELECT' AND "isActive";
          SELECT * INTO STRICT dependent FROM "core"."fieldMetadata"
            WHERE "workspaceId" = workspace_id AND "objectMetadataId" = object_id
              AND "id" = (dependency->>'dependentFieldId')::uuid
              AND "type" = 'SELECT' AND "isActive";

          IF NOT (new_values ? controller.name AND new_values ? dependent.name) THEN
            RAISE EXCEPTION 'Field dependency metadata is unavailable';
          END IF;

          controller_value := new_values->>controller.name;
          dependent_value := new_values->>dependent.name;

          IF dependent_value IS NULL OR (
            TG_OP = 'UPDATE'
            AND controller_value IS NOT DISTINCT FROM (old_values->>controller.name)
            AND dependent_value IS NOT DISTINCT FROM (old_values->>dependent.name)
          ) THEN
            CONTINUE;
          END IF;

          controller_key := (
            SELECT "core"."inconnectFieldDependencyOptionKey"(option_data)
            FROM jsonb_array_elements(controller.options) AS option_data
            WHERE option_data->>'value' = controller_value
          );
          dependent_key := (
            SELECT "core"."inconnectFieldDependencyOptionKey"(option_data)
            FROM jsonb_array_elements(dependent.options) AS option_data
            WHERE option_data->>'value' = dependent_value
          );

          IF controller_key IS NULL OR dependent_key IS NULL OR (
            (dependency->'pairs') @> jsonb_build_array(jsonb_build_object(
              'controllerOptionKey', controller_key, 'dependentOptionKey', dependent_key
            ))
          ) IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'The selected field values are incompatible'
              USING ERRCODE = '23514', CONSTRAINT = 'inconnect_field_dependency';
          END IF;
        END LOOP;
        RETURN NULL;
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectProtectFieldDependencyReferences"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      DECLARE
        dependency_set jsonb;
        dependency jsonb;
        option_property text;
      BEGIN
        IF TG_OP = 'UPDATE' AND
          (OLD."workspaceId", OLD."objectMetadataId", OLD.id, OLD.type, OLD."isActive", OLD.options)
          IS NOT DISTINCT FROM
          (NEW."workspaceId", NEW."objectMetadataId", NEW.id, NEW.type, NEW."isActive", NEW.options)
        THEN
          RETURN NEW;
        END IF;

        IF OLD.type <> 'SELECT' THEN
          IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
          RETURN NEW;
        END IF;

        SELECT "dependencies" INTO dependency_set
          FROM "core"."inconnectFieldDependencySet"
          WHERE "workspaceId" = OLD."workspaceId" AND "objectMetadataId" = OLD."objectMetadataId"
          FOR SHARE;

        FOR dependency IN SELECT value FROM jsonb_array_elements(dependency_set) LOOP
          IF dependency->>'controllerFieldId' = OLD.id::text THEN
            option_property := 'controllerOptionKey';
          ELSIF dependency->>'dependentFieldId' = OLD.id::text THEN
            option_property := 'dependentOptionKey';
          ELSE
            CONTINUE;
          END IF;

          IF TG_OP = 'DELETE' OR NEW.type <> 'SELECT' OR NOT NEW."isActive" OR
            (OLD."workspaceId", OLD."objectMetadataId", OLD.id)
            IS DISTINCT FROM (NEW."workspaceId", NEW."objectMetadataId", NEW.id)
          THEN
            RAISE EXCEPTION 'Deactivate the field dependency before removing or deactivating this field'
              USING ERRCODE = '23514', CONSTRAINT = 'inconnect_field_dependency_metadata';
          END IF;

          IF (
            SELECT jsonb_agg("core"."inconnectFieldDependencyOptionKey"(option_data) ORDER BY position)
            FROM jsonb_array_elements(OLD.options) WITH ORDINALITY AS items(option_data, position)
          ) IS DISTINCT FROM (
            SELECT jsonb_agg("core"."inconnectFieldDependencyOptionKey"(option_data) ORDER BY position)
            FROM jsonb_array_elements(NEW.options) WITH ORDINALITY AS items(option_data, position)
          ) OR EXISTS (
            SELECT FROM jsonb_array_elements(NEW.options) AS new_option
            JOIN jsonb_array_elements(OLD.options) AS old_option
              ON new_option->>'value' = old_option->>'value'
            WHERE "core"."inconnectFieldDependencyOptionKey"(new_option)
              IS DISTINCT FROM "core"."inconnectFieldDependencyOptionKey"(old_option)
          ) THEN
            RAISE EXCEPTION 'Deactivate the field dependency before replacing, reordering or removing options'
              USING ERRCODE = '23514', CONSTRAINT = 'inconnect_field_dependency_metadata';
          END IF;

          IF EXISTS (
            SELECT FROM jsonb_array_elements(dependency->'pairs') AS pair
            WHERE NOT EXISTS (
              SELECT FROM jsonb_array_elements(NEW.options) AS option_data
              WHERE "core"."inconnectFieldDependencyOptionKey"(option_data) = pair->>option_property
            )
          ) THEN
            RAISE EXCEPTION 'Unlink this option from its field dependencies before removing it'
              USING ERRCODE = '23514', CONSTRAINT = 'inconnect_field_dependency_metadata';
          END IF;
        END LOOP;

        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "inconnect_field_dependency_references"
      BEFORE UPDATE OR DELETE ON "core"."fieldMetadata"
      FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectFieldDependencyReferences"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER "inconnect_field_dependency_references" ON "core"."fieldMetadata";
      DROP FUNCTION "core"."inconnectProtectFieldDependencyReferences"();
      DROP FUNCTION "core"."inconnectValidateFieldDependencies"() CASCADE;
      DROP FUNCTION "core"."inconnectFieldDependencyOptionKey"(jsonb);
      DROP TABLE "core"."inconnectFieldDependencySet";
    `);
  }
}
