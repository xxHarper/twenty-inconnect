import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1797872400000)
export class CreateInconnectFieldHistoryFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "core"."inconnectFieldHistoryConfiguration" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        enabled boolean NOT NULL,
        revision bigint NOT NULL CHECK (revision > 0),
        PRIMARY KEY ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" (id, "workspaceId") ON DELETE RESTRICT
      );
      CREATE TABLE "core"."inconnectFieldHistorySelection" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "fieldMetadataId" uuid NOT NULL,
        PRIMARY KEY ("workspaceId", "objectMetadataId", "fieldMetadataId"),
        FOREIGN KEY ("workspaceId", "objectMetadataId")
          REFERENCES "core"."inconnectFieldHistoryConfiguration" ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("fieldMetadataId", "objectMetadataId", "workspaceId")
          REFERENCES "core"."fieldMetadata" (id, "objectMetadataId", "workspaceId") ON DELETE CASCADE
      );
      CREATE TABLE "core"."inconnectFieldHistory" (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "recordId" uuid NOT NULL,
        "fieldMetadataId" uuid NOT NULL,
        "fieldType" text NOT NULL,
        "fieldLabel" text NOT NULL,
        "oldValue" text,
        "newValue" text,
        "oldLabel" text,
        "newLabel" text,
        "actorKind" text NOT NULL CHECK ("actorKind" IN ('MEMBER','API_KEY','APPLICATION')),
        "actorId" uuid NOT NULL,
        "actorName" text NOT NULL,
        source text NOT NULL CHECK (source IN ('MANUAL','API','APPLICATION','LEAD_CAPTURE','LEAD_DISTRIBUTOR','COMMERCIAL_RULE','WORKFLOW')),
        "operationId" uuid NOT NULL,
        "occurredAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY ("workspaceId", "objectMetadataId")
          REFERENCES "core"."inconnectFieldHistoryConfiguration" ("workspaceId", "objectMetadataId"),
        CHECK ("oldValue" IS DISTINCT FROM "newValue")
      );
      CREATE INDEX "IDX_inconnectFieldHistory_record" ON "core"."inconnectFieldHistory"
        ("workspaceId", "objectMetadataId", "recordId", id DESC);
      CREATE INDEX "IDX_inconnectFieldHistory_field" ON "core"."inconnectFieldHistory"
        ("workspaceId", "objectMetadataId", "recordId", "fieldMetadataId", id DESC);
      CREATE INDEX "IDX_inconnectFieldHistory_actor" ON "core"."inconnectFieldHistory"
        ("workspaceId", "objectMetadataId", "recordId", "actorId", id DESC);
      CREATE INDEX "IDX_inconnectFieldHistory_date" ON "core"."inconnectFieldHistory"
        ("workspaceId", "objectMetadataId", "recordId", "occurredAt" DESC);
      CREATE FUNCTION "core"."inconnectProtectFieldHistory"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $body$
      BEGIN
        RAISE EXCEPTION 'Field history is immutable';
      END;
      $body$;
      CREATE TRIGGER "inconnect_field_history_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectFieldHistory" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectFieldHistory"();
    `);

    // One eligibility function governs settings, capture and read projections.
    // Only direct scalar columns and member foreign keys are admitted initially.
    // The INSERT belongs to the trigger function body and does not execute during the Fast command.
    // oxlint-disable-next-line twenty/no-data-mutation-in-fast-instance-command
    await runner.query(`
      CREATE FUNCTION "core"."inconnectHistoryColumn"(f "core"."fieldMetadata")
      RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog AS $body$
        SELECT CASE
          WHEN f."isActive" IS DISTINCT FROM true OR f."isSystem" IS DISTINCT FROM false OR f."isSystemSideEffect" IS DISTINCT FROM false
            OR f.name IS NULL OR f.label IS NULL
            OR f.name !~ '^[A-Za-z_][A-Za-z0-9_]{0,59}$'
            OR f.name IN ('id','createdAt','updatedAt','deletedAt','createdBy','updatedBy','position','searchVector')
            OR concat(f.name, ' ', f.label) ~* '(password|passwd|credential|secret|token|api.?key|access.?key|private.?key|authorization|bearer|cookie|session.?id|jwt|contrase|credencial|clave.?privada|clave.?api|llave.?api)'
            THEN NULL
          WHEN f.type::text IN ('TEXT','SELECT','MULTI_SELECT','DATE','DATE_TIME','NUMBER','NUMERIC','BOOLEAN','RATING','UUID')
            THEN f.name
          WHEN f.type::text = 'RELATION' AND f.settings->>'relationType' = 'MANY_TO_ONE'
            AND EXISTS (SELECT FROM "core"."objectMetadata" o
              WHERE o.id = f."relationTargetObjectMetadataId" AND o."workspaceId" = f."workspaceId"
                AND o."nameSingular" = 'workspaceMember' AND o."isActive" AND o."isSystem")
            THEN f.name || 'Id'
          ELSE NULL
        END
      $body$;

      CREATE FUNCTION "core"."inconnectCaptureFieldHistory"()
      RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $body$
      DECLARE
        ws uuid := TG_ARGV[0]::uuid;
        obj uuid := TG_ARGV[1]::uuid;
        provenance jsonb;
        previous jsonb := '{}'::jsonb;
        current_row jsonb := to_jsonb(NEW);
        field record;
        before_value text;
        after_value text;
        before_label text;
        after_label text;
      BEGIN
        IF NOT EXISTS (SELECT FROM "core"."inconnectFieldHistoryConfiguration" c
          WHERE c."workspaceId" = ws AND c."objectMetadataId" = obj AND c.enabled) THEN
          RETURN NEW;
        END IF;
        IF TG_OP = 'UPDATE' THEN previous := to_jsonb(OLD); END IF;

        FOR field IN
          SELECT f.id, f.label, f.type::text AS type, f.options, "core"."inconnectHistoryColumn"(f) AS column_name
          FROM "core"."inconnectFieldHistorySelection" s
          JOIN "core"."fieldMetadata" f ON (f.id, f."objectMetadataId", f."workspaceId") =
            (s."fieldMetadataId", s."objectMetadataId", s."workspaceId")
          WHERE s."workspaceId" = ws AND s."objectMetadataId" = obj
          ORDER BY f.id
        LOOP
          IF field.column_name IS NULL THEN CONTINUE; END IF;
          IF NOT current_row ? field.column_name OR (TG_OP = 'UPDATE' AND NOT previous ? field.column_name) THEN
            RAISE EXCEPTION 'Field history metadata does not match storage';
          END IF;
          IF previous->field.column_name IS NOT DISTINCT FROM current_row->field.column_name
            OR (TG_OP = 'INSERT' AND current_row->>field.column_name IS NULL) THEN CONTINUE; END IF;

          provenance := nullif(current_setting('inconnect.field_history', true), '')::jsonb;
          IF provenance IS NULL OR provenance->>'workspaceId' IS DISTINCT FROM ws::text
            OR provenance->>'objectId' IS DISTINCT FROM obj::text
            OR provenance->>'actorId' IS NULL THEN
            RAISE EXCEPTION 'Field history requires authorized write provenance';
          END IF;
          before_value := previous->>field.column_name;
          after_value := current_row->>field.column_name;
          before_label := NULL;
          after_label := NULL;
          IF field.type = 'SELECT' THEN
            SELECT option->>'label' INTO before_label FROM jsonb_array_elements(field.options) option
              WHERE option->>'value' = before_value;
            SELECT option->>'label' INTO after_label FROM jsonb_array_elements(field.options) option
              WHERE option->>'value' = after_value;
          END IF;
          INSERT INTO "core"."inconnectFieldHistory" (
            "workspaceId", "objectMetadataId", "recordId", "fieldMetadataId", "fieldType", "fieldLabel",
            "oldValue", "newValue", "oldLabel", "newLabel", "actorKind", "actorId", "actorName", source, "operationId"
          ) VALUES (
            ws, obj, (current_row->>'id')::uuid, field.id, field.type, field.label,
            before_value, after_value, before_label, after_label, provenance->>'actorKind',
            (provenance->>'actorId')::uuid, provenance->>'actorName', provenance->>'source', (provenance->>'operationId')::uuid
          );
        END LOOP;
        RETURN NEW;
      END;
      $body$;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DO $body$ BEGIN
        IF EXISTS (SELECT FROM "core"."inconnectFieldHistoryConfiguration") THEN
          RAISE EXCEPTION 'Field history configuration or retention exists';
        END IF;
      END $body$;
      DROP FUNCTION "core"."inconnectCaptureFieldHistory"();
      DROP FUNCTION "core"."inconnectHistoryColumn"("core"."fieldMetadata");
      DROP TABLE "core"."inconnectFieldHistory";
      DROP FUNCTION "core"."inconnectProtectFieldHistory"();
      DROP TABLE "core"."inconnectFieldHistorySelection";
      DROP TABLE "core"."inconnectFieldHistoryConfiguration";
    `);
  }
}
