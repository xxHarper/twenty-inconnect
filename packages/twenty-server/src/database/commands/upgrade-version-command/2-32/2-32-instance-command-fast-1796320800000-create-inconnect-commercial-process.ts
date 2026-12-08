import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796320800000)
export class CreateInconnectCommercialProcessFastInstanceCommand implements FastInstanceCommand {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectCommercialProcess" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "revision" bigint NOT NULL CHECK ("revision" > 0),
        "definition" jsonb CHECK ("definition" IS NULL OR jsonb_typeof("definition") = 'object'),
        PRIMARY KEY ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" ("id", "workspaceId") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "core"."inconnectCommercialTransition" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "attemptId" uuid NOT NULL,
        "recordId" uuid NOT NULL,
        "actorId" uuid NOT NULL,
        "requestHash" text NOT NULL,
        "transactionId" text NOT NULL DEFAULT pg_current_xact_id()::text,
        "snapshot" jsonb NOT NULL CHECK (jsonb_typeof("snapshot") = 'object'),
        "folioId" uuid,
        "folioObjectId" uuid,
        "appliedAt" timestamptz,
        PRIMARY KEY ("workspaceId", "objectMetadataId", "attemptId"),
        FOREIGN KEY ("workspaceId", "objectMetadataId")
          REFERENCES "core"."inconnectCommercialProcess" ("workspaceId", "objectMetadataId"),
        CHECK (("folioId" IS NULL) = ("folioObjectId" IS NULL))
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_inconnectCommercialTransition_record"
      ON "core"."inconnectCommercialTransition"
        ("workspaceId", "objectMetadataId", "recordId", "appliedAt" DESC, "attemptId")
      WHERE "appliedAt" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectGuardCommercialTransition"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      DECLARE
        ws uuid := TG_ARGV[0]::uuid;
        obj uuid := TG_ARGV[1]::uuid;
        config jsonb;
        stage_name text;
        phase_name text;
        stage_options jsonb;
        new_row jsonb := to_jsonb(NEW);
        old_row jsonb;
        stage_value text;
        phase_value text;
        stage_key text;
        covered integer;
      BEGIN
        SELECT "definition" INTO STRICT config FROM "core"."inconnectCommercialProcess"
        WHERE "workspaceId" = ws AND "objectMetadataId" = obj FOR SHARE;
        IF config IS NULL THEN RETURN NEW; END IF;

        SELECT name, options INTO STRICT stage_name, stage_options
        FROM "core"."fieldMetadata"
        WHERE "workspaceId" = ws AND "objectMetadataId" = obj
          AND id = (config->>'stageFieldId')::uuid AND type = 'SELECT' AND "isActive";
        SELECT name INTO STRICT phase_name FROM "core"."fieldMetadata"
        WHERE "workspaceId" = ws AND "objectMetadataId" = obj
          AND id = (config->>'phaseFieldId')::uuid AND type = 'SELECT' AND "isActive";
        IF NOT (new_row ? stage_name AND new_row ? phase_name) THEN
          RAISE EXCEPTION 'Commercial process metadata is unavailable';
        END IF;
        stage_value := new_row->>stage_name;
        phase_value := new_row->>phase_name;
        IF TG_OP = 'UPDATE' THEN
          old_row := to_jsonb(OLD);
          IF stage_value IS NOT DISTINCT FROM old_row->>stage_name
            AND phase_value IS NOT DISTINCT FROM old_row->>phase_name
          THEN RETURN NEW; END IF;
        END IF;

        IF stage_value IS NOT NULL THEN
          SELECT "core"."inconnectFieldDependencyOptionKey"(opt)
          INTO STRICT stage_key FROM jsonb_array_elements(stage_options) AS opt
          WHERE opt->>'value' = stage_value;
        END IF;
        IF TG_OP = 'INSERT' AND stage_value IS NOT NULL AND phase_value IS NOT NULL
          AND stage_key IS DISTINCT FROM config->>'discardedOptionKey'
          AND stage_key IS DISTINCT FROM config->>'completedOptionKey'
        THEN RETURN NEW; END IF;

        IF TG_OP = 'UPDATE' AND stage_value IS NOT NULL AND phase_value IS NOT NULL THEN
          UPDATE "core"."inconnectCommercialTransition"
          SET "appliedAt" = clock_timestamp()
          WHERE "workspaceId" = ws AND "objectMetadataId" = obj
            AND "recordId" = (new_row->>'id')::uuid
            AND "transactionId" = pg_current_xact_id()::text AND "appliedAt" IS NULL
            AND "snapshot"->>'previousStage' IS NOT DISTINCT FROM old_row->>stage_name
            AND "snapshot"->>'previousPhase' IS NOT DISTINCT FROM old_row->>phase_name
            AND "snapshot"->>'stage' = stage_value AND "snapshot"->>'phase' = phase_value
            AND (stage_key IS DISTINCT FROM config->>'completedOptionKey'
              OR stage_value IS NOT DISTINCT FROM old_row->>stage_name
              OR ("folioId" IS NOT NULL AND "folioObjectId" = (config->>'folioObjectId')::uuid));
          GET DIAGNOSTICS covered = ROW_COUNT;
          IF covered = 1 THEN RETURN NEW; END IF;
        END IF;

        RAISE EXCEPTION 'Use the commercial transition to change stage and phase'
          USING ERRCODE = '23514', CONSTRAINT = 'inconnect_commercial_transition_required';
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE FUNCTION "core"."inconnectProtectCommercialProcessFields"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
      AS $body$
      BEGIN
        IF TG_OP = 'UPDATE' AND
          (OLD.id, OLD."workspaceId", OLD."objectMetadataId", OLD.name, OLD.type, OLD."isActive",
           OLD."relationTargetObjectMetadataId", OLD."relationTargetFieldMetadataId", OLD.settings)
          IS NOT DISTINCT FROM
          (NEW.id, NEW."workspaceId", NEW."objectMetadataId", NEW.name, NEW.type, NEW."isActive",
           NEW."relationTargetObjectMetadataId", NEW."relationTargetFieldMetadataId", NEW.settings)
        THEN RETURN NEW; END IF;

        IF EXISTS (
          SELECT FROM "core"."inconnectCommercialProcess" p
          WHERE p."workspaceId" = OLD."workspaceId" AND p."definition" IS NOT NULL
            AND OLD.id::text IN (
              p."definition"->>'stageFieldId', p."definition"->>'phaseFieldId',
              p."definition"->>'folioNumberFieldId', p."definition"->>'folioDateFieldId',
              p."definition"->>'folioLeadFieldId', p."definition"->>'leadFoliosFieldId',
              p."definition"->>'discardDescriptionFieldId', p."definition"->>'discardBusinessFieldId'
            )
        ) THEN
          RAISE EXCEPTION 'Deactivate the commercial process before changing a referenced field'
            USING ERRCODE = '23514', CONSTRAINT = 'inconnect_commercial_process_field';
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END;
      $body$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "inconnect_commercial_process_fields"
      BEFORE UPDATE OR DELETE ON "core"."fieldMetadata"
      FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectCommercialProcessFields"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $body$
      BEGIN
        IF EXISTS (SELECT FROM "core"."inconnectCommercialProcess") THEN
          RAISE EXCEPTION 'Commercial process configuration or history exists';
        END IF;
      END;
      $body$
    `);
    await queryRunner.query('DROP TRIGGER "inconnect_commercial_process_fields" ON "core"."fieldMetadata"');
    await queryRunner.query('DROP FUNCTION "core"."inconnectProtectCommercialProcessFields"()');
    await queryRunner.query('DROP FUNCTION "core"."inconnectGuardCommercialTransition"()');
    await queryRunner.query('DROP TABLE "core"."inconnectCommercialTransition"');
    await queryRunner.query('DROP TABLE "core"."inconnectCommercialProcess"');
  }
}
