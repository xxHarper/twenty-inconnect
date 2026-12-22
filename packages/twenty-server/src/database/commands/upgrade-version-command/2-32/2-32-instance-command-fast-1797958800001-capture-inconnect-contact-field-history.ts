import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

const columnFunction = (contacts: boolean) => `
  CREATE OR REPLACE FUNCTION "core"."inconnectHistoryColumn"(f "core"."fieldMetadata")
  RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $body$
    SELECT CASE WHEN f."isActive" IS DISTINCT FROM true OR f."isSystem" IS DISTINCT FROM false OR f."isSystemSideEffect" IS DISTINCT FROM false
      OR f.name IS NULL OR f.label IS NULL OR f.name !~ '^[A-Za-z_][A-Za-z0-9_]{0,59}$'
      OR f.name IN ('id','createdAt','updatedAt','deletedAt','createdBy','updatedBy','position','searchVector')
      OR concat(f.name, ' ', f.label) ~* '(password|passwd|credential|secret|token|api.?key|access.?key|private.?key|authorization|bearer|cookie|session.?id|jwt|contrase|credencial|clave.?privada|clave.?api|llave.?api)' THEN NULL
      WHEN f.type::text IN ('TEXT','SELECT','MULTI_SELECT','DATE','DATE_TIME','NUMBER','NUMERIC','BOOLEAN','RATING','UUID') THEN f.name
      ${contacts ? "WHEN f.type::text='PHONES' THEN f.name||'PrimaryPhoneNumber' WHEN f.type::text='EMAILS' THEN f.name||'PrimaryEmail'" : ''}
      WHEN f.type::text='RELATION' AND f.settings->>'relationType'='MANY_TO_ONE'
        AND EXISTS (SELECT FROM "core"."objectMetadata" o WHERE o.id=f."relationTargetObjectMetadataId" AND o."workspaceId"=f."workspaceId" AND o."nameSingular"='workspaceMember' AND o."isActive" AND o."isSystem") THEN f.name||'Id'
      ELSE NULL END
  $body$;`;

const captureFunction = (contacts: boolean) => `
  CREATE OR REPLACE FUNCTION "core"."inconnectCaptureFieldHistory"() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
  DECLARE ws uuid:=TG_ARGV[0]::uuid; obj uuid:=TG_ARGV[1]::uuid;
    provenance jsonb; previous jsonb:='{}'; current_row jsonb:=to_jsonb(NEW);
    field record; before_value text; after_value text; before_label text; after_label text;
  BEGIN
    IF NOT EXISTS (SELECT FROM "core"."inconnectFieldHistoryConfiguration" c WHERE c."workspaceId"=ws AND c."objectMetadataId"=obj AND c.enabled) THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' THEN previous:=to_jsonb(OLD); END IF;
    FOR field IN SELECT f.id,f.name,f.label,f.type::text AS type,f.options,"core"."inconnectHistoryColumn"(f) AS column_name
      FROM "core"."inconnectFieldHistorySelection" s JOIN "core"."fieldMetadata" f ON (f.id,f."objectMetadataId",f."workspaceId")=(s."fieldMetadataId",s."objectMetadataId",s."workspaceId")
      WHERE s."workspaceId"=ws AND s."objectMetadataId"=obj ORDER BY f.id LOOP
      IF field.column_name IS NULL THEN CONTINUE; END IF;
      IF NOT current_row ? field.column_name OR (TG_OP='UPDATE' AND NOT previous ? field.column_name) THEN RAISE EXCEPTION 'Field history metadata does not match storage'; END IF;
      before_label:=NULL; after_label:=NULL;
      ${
        contacts
          ? `IF field.type IN ('PHONES','EMAILS') THEN
        before_value:=CASE WHEN TG_OP='UPDATE' THEN "core"."inconnectHistoryContactValue"(previous,field.name,field.type)::text ELSE NULL END;
        after_value:="core"."inconnectHistoryContactValue"(current_row,field.name,field.type)::text;
        IF field.type='PHONES' THEN
          before_label:=CASE WHEN before_value IS NULL THEN NULL ELSE nullif(concat_ws(' ',previous->>(field.name||'PrimaryPhoneCallingCode'),previous->>(field.name||'PrimaryPhoneNumber')),'') END;
          after_label:=CASE WHEN after_value IS NULL THEN NULL ELSE nullif(concat_ws(' ',current_row->>(field.name||'PrimaryPhoneCallingCode'),current_row->>(field.name||'PrimaryPhoneNumber')),'') END;
        ELSE before_label:=previous->>(field.name||'PrimaryEmail'); after_label:=current_row->>(field.name||'PrimaryEmail'); END IF;
      ELSE`
          : ''
      }
        before_value:=previous->>field.column_name; after_value:=current_row->>field.column_name;
        IF field.type='SELECT' THEN
          SELECT option->>'label' INTO before_label FROM jsonb_array_elements(field.options) option WHERE option->>'value'=before_value;
          SELECT option->>'label' INTO after_label FROM jsonb_array_elements(field.options) option WHERE option->>'value'=after_value;
        END IF;
      ${contacts ? 'END IF;' : ''}
      IF before_value IS NOT DISTINCT FROM after_value THEN CONTINUE; END IF;
      provenance:=nullif(current_setting('inconnect.field_history',true),'')::jsonb;
      IF provenance IS NULL OR provenance->>'workspaceId' IS DISTINCT FROM ws::text OR provenance->>'objectId' IS DISTINCT FROM obj::text OR provenance->>'actorId' IS NULL THEN RAISE EXCEPTION 'Field history requires authorized write provenance'; END IF;
      INSERT INTO "core"."inconnectFieldHistory" ("workspaceId","objectMetadataId","recordId","fieldMetadataId","fieldType","fieldLabel","oldValue","newValue","oldLabel","newLabel","actorKind","actorId","actorName",source,"operationId","changeKind")
      VALUES(ws,obj,(current_row->>'id')::uuid,field.id,field.type,field.label,before_value,after_value,before_label,after_label,provenance->>'actorKind',(provenance->>'actorId')::uuid,provenance->>'actorName',provenance->>'source',(provenance->>'operationId')::uuid,TG_OP);
    END LOOP;
    RETURN NEW;
  END;
  $body$;`;

@RegisteredInstanceCommand('2.32.0', 1797958800001)
export class CaptureInconnectContactFieldHistoryFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE FUNCTION "core"."inconnectHistoryContactValue"(r jsonb, f text, kind text) RETURNS jsonb
      LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $body$
      DECLARE suffixes text[]; suffix text; value jsonb:='{}';
      BEGIN
        suffixes:=CASE WHEN kind='PHONES' THEN ARRAY['PrimaryPhoneCountryCode','PrimaryPhoneCallingCode','PrimaryPhoneNumber','AdditionalPhones'] ELSE ARRAY['PrimaryEmail','AdditionalEmails'] END;
        FOREACH suffix IN ARRAY suffixes LOOP
          IF NOT r ? (f||suffix) THEN RAISE EXCEPTION 'Contact history metadata does not match storage'; END IF;
          value:=value||jsonb_build_object(suffix,r->(f||suffix));
        END LOOP;
        IF NOT EXISTS (SELECT FROM jsonb_each(value) item WHERE item.value<>'null'::jsonb) THEN RETURN NULL; END IF;
        RETURN value;
      END; $body$;`);
    await runner.query(columnFunction(true));
    await runner.query(captureFunction(true));
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`LOCK TABLE "core"."inconnectFieldHistoryConfiguration", "core"."inconnectFieldHistorySelection", "core"."inconnectFieldHistory" IN ACCESS EXCLUSIVE MODE;
      DO $body$ BEGIN IF EXISTS(SELECT FROM "core"."inconnectFieldHistory" WHERE "fieldType" IN ('PHONES','EMAILS')) OR EXISTS (SELECT FROM "core"."inconnectFieldHistorySelection" s JOIN "core"."fieldMetadata" f ON f.id=s."fieldMetadataId" AND f."workspaceId"=s."workspaceId" AND f."objectMetadataId"=s."objectMetadataId" WHERE f.type::text IN ('PHONES','EMAILS')) THEN RAISE EXCEPTION 'Contact history or configuration exists'; END IF; END $body$;`);
    await runner.query(captureFunction(false));
    await runner.query(columnFunction(false));
    await runner.query(
      'DROP FUNCTION "core"."inconnectHistoryContactValue"(jsonb,text,text)',
    );
  }
}
