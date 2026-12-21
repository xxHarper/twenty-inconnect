import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

// This replaces only the installed capture function, preserving the original Fast.
const captureFunction = (includeChangeKind: boolean) => `
  CREATE OR REPLACE FUNCTION "core"."inconnectCaptureFieldHistory"()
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
        "oldValue", "newValue", "oldLabel", "newLabel", "actorKind", "actorId", "actorName", source, "operationId"${includeChangeKind ? ', "changeKind"' : ''}
      ) VALUES (
        ws, obj, (current_row->>'id')::uuid, field.id, field.type, field.label,
        before_value, after_value, before_label, after_label, provenance->>'actorKind',
        (provenance->>'actorId')::uuid, provenance->>'actorName', provenance->>'source', (provenance->>'operationId')::uuid${includeChangeKind ? ', TG_OP' : ''}
      );
    END LOOP;
    RETURN NEW;
  END;
  $body$;
`;

const requireUnactivatedHistory = `
  LOCK TABLE "core"."inconnectFieldHistoryConfiguration" IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE "core"."inconnectFieldHistory" IN ACCESS EXCLUSIVE MODE;
  DO $body$ BEGIN
    IF EXISTS (SELECT FROM "core"."inconnectFieldHistoryConfiguration")
      OR EXISTS (SELECT FROM "core"."inconnectFieldHistory") THEN
      RAISE EXCEPTION 'Field history configuration or retention exists';
    END IF;
  END $body$;
`;

@RegisteredInstanceCommand('2.32.0', 1797872400001)
export class AddInconnectFieldHistoryChangeKindFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(requireUnactivatedHistory);
    await runner.query(`ALTER TABLE "core"."inconnectFieldHistory"
      ADD COLUMN "changeKind" text NOT NULL CHECK ("changeKind" IN ('INSERT', 'UPDATE'))`);
    await runner.query(captureFunction(true));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(requireUnactivatedHistory);
    await runner.query(captureFunction(false));
    await runner.query('ALTER TABLE "core"."inconnectFieldHistory" DROP COLUMN "changeKind"');
  }
}
