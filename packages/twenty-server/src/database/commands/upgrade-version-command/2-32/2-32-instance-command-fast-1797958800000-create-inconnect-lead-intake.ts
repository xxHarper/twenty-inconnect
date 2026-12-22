import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1797958800000)
export class CreateInconnectLeadIntakeFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    // The data mutations are definitions of runtime trigger functions. This
    // upgrade installs empty storage and never executes those trigger bodies.
    // oxlint-disable-next-line twenty/no-data-mutation-in-fast-instance-command
    await runner.query(`
      CREATE TABLE "core"."inconnectLeadIdentityConfiguration" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "phoneFieldId" uuid NOT NULL,
        "emailFieldId" uuid NOT NULL,
        "schemaName" text NOT NULL,
        "tableName" text NOT NULL,
        "phoneName" text NOT NULL,
        "emailName" text NOT NULL,
        "dateFieldId" uuid NOT NULL,
        "typeFieldId" uuid NOT NULL,
        "countFieldId" uuid NOT NULL,
        "newOptionKey" text NOT NULL,
        "sourceFieldId" uuid,
        "unitFieldId" uuid,
        "whatsappSource" jsonb,
        "whatsappUnit" jsonb,
        PRIMARY KEY ("workspaceId","objectMetadataId"),
        FOREIGN KEY ("objectMetadataId","workspaceId") REFERENCES "core"."objectMetadata" (id,"workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("phoneFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("emailFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("dateFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("typeFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("countFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("sourceFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("unitFieldId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        UNIQUE ("schemaName","tableName"), CHECK ("phoneFieldId"<>"emailFieldId")
      );
      CREATE TABLE "core"."inconnectLeadIdentityMatchOnlyField" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "fieldMetadataId" uuid NOT NULL,
        name text NOT NULL,
        PRIMARY KEY ("workspaceId","objectMetadataId","fieldMetadataId"),
        FOREIGN KEY ("workspaceId","objectMetadataId") REFERENCES "core"."inconnectLeadIdentityConfiguration" ("workspaceId","objectMetadataId") ON DELETE RESTRICT,
        FOREIGN KEY ("fieldMetadataId","objectMetadataId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT
      );
      CREATE TABLE "core"."inconnectLeadIdentity" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        kind text NOT NULL CHECK (kind IN ('PHONE','EMAIL')),
        identity text NOT NULL CHECK (identity<>''),
        "recordId" uuid NOT NULL,
        active boolean NOT NULL,
        "lastRetiredAt" timestamptz,
        "lastRetiredSource" text,
        PRIMARY KEY ("workspaceId","objectMetadataId",kind,identity),
        FOREIGN KEY ("workspaceId","objectMetadataId") REFERENCES "core"."inconnectLeadIdentityConfiguration" ("workspaceId","objectMetadataId") ON DELETE RESTRICT
      );
      CREATE INDEX "IDX_inconnectLeadIdentity_record" ON "core"."inconnectLeadIdentity" ("workspaceId","objectMetadataId","recordId");
      CREATE FUNCTION "core"."inconnectLeadIdentityKey"(r jsonb, field_name text, kind text) RETURNS text
        LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $body$
      DECLARE number text; calling text; country text; address text;
      BEGIN
        IF kind='EMAIL' THEN
          address := lower(btrim(r->>(field_name||'PrimaryEmail'), chr(9)||chr(10)||chr(11)||chr(12)||chr(13)||' '||chr(160)||chr(5760)||chr(8192)||chr(8193)||chr(8194)||chr(8195)||chr(8196)||chr(8197)||chr(8198)||chr(8199)||chr(8200)||chr(8201)||chr(8202)||chr(8232)||chr(8233)||chr(8239)||chr(8287)||chr(12288)||chr(65279)) COLLATE "C");
          IF address IS NULL OR address !~ '^(?![.])(?!.*[.][.])[A-Za-z0-9_''+.-]*[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*[.])+[A-Za-z]{2,}$' THEN RETURN NULL; END IF;
          RETURN address;
        END IF;
        number := NULLIF(r->>(field_name||'PrimaryPhoneNumber'),'');
        calling := NULLIF(r->>(field_name||'PrimaryPhoneCallingCode'),'');
        country := NULLIF(r->>(field_name||'PrimaryPhoneCountryCode'),'');
        IF number IS NULL THEN RETURN NULL; END IF;
        IF number !~ '^[0-9]+$' OR calling IS NULL OR calling !~ '^[+][1-9][0-9]{0,2}$' OR country IS NULL OR country !~ '^[A-Z]{2}$' THEN
          RAISE EXCEPTION 'Noncanonical Lead phone storage';
        END IF;
        IF calling='+52' THEN
          IF country<>'MX' THEN RAISE EXCEPTION 'Inconsistent Mexican phone metadata'; END IF;
          IF length(number)=11 AND left(number,1)='1' THEN number:=substr(number,2); END IF;
          IF length(number)<>10 THEN RETURN NULL; END IF;
        END IF;
        IF length(calling||number)>16 OR length(number)<7 THEN RETURN NULL; END IF;
        RETURN calling||number;
      END;
      $body$;
      CREATE FUNCTION "core"."inconnectCaptureLeadIdentity"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
      DECLARE c "core"."inconnectLeadIdentityConfiguration"%ROWTYPE;
        ws uuid:=TG_ARGV[0]::uuid; obj uuid:=TG_ARGV[1]::uuid;
        before_row jsonb; after_row jsonb; k text; old_key text; new_key text; rid uuid; changed integer; provenance jsonb;
        phone_names text[]; field_names text[]; old_keys text[]; new_keys text[];
      BEGIN
        SELECT * INTO STRICT c FROM "core"."inconnectLeadIdentityConfiguration" WHERE "workspaceId"=ws AND "objectMetadataId"=obj;
        IF c."schemaName"<>TG_TABLE_SCHEMA OR c."tableName"<>TG_TABLE_NAME OR NOT EXISTS (
          SELECT FROM "core"."workspace" w JOIN "core"."objectMetadata" o ON o."workspaceId"=w.id
          JOIN "core"."fieldMetadata" p ON p."workspaceId"=w.id AND p."objectMetadataId"=o.id AND p.id=c."phoneFieldId"
          JOIN "core"."fieldMetadata" e ON e."workspaceId"=w.id AND e."objectMetadataId"=o.id AND e.id=c."emailFieldId"
          WHERE w.id=ws AND w."databaseSchema"=TG_TABLE_SCHEMA AND o.id=obj AND o."isActive" AND NOT o."isSystem" AND NOT o."isRemote"
            AND TG_TABLE_NAME IN (o."nameSingular", '_'||o."nameSingular") AND p."isActive" AND e."isActive" AND p.type::text='PHONES' AND e.type::text='EMAILS'
            AND p.name=c."phoneName" AND e.name=c."emailName"
        ) THEN RAISE EXCEPTION 'Lead identity authority changed'; END IF;
        IF TG_OP<>'INSERT' THEN before_row:=to_jsonb(OLD); END IF;
        IF TG_OP<>'DELETE' THEN after_row:=to_jsonb(NEW); END IF;
        rid:=COALESCE((after_row->>'id')::uuid,(before_row->>'id')::uuid);
        provenance:=nullif(current_setting('inconnect.field_history',true),'')::jsonb;
        IF provenance->>'workspaceId' IS DISTINCT FROM ws::text OR provenance->>'objectId' IS DISTINCT FROM obj::text THEN provenance:=NULL; END IF;
        IF TG_OP='UPDATE' AND before_row->>'id' IS DISTINCT FROM after_row->>'id' THEN RAISE EXCEPTION 'Lead identity record cannot change'; END IF;
        IF EXISTS (SELECT FROM "core"."inconnectLeadIdentityMatchOnlyField" s LEFT JOIN "core"."fieldMetadata" f
          ON (f.id,f."objectMetadataId",f."workspaceId")=(s."fieldMetadataId",s."objectMetadataId",s."workspaceId")
          WHERE s."workspaceId"=ws AND s."objectMetadataId"=obj AND (f.id IS NULL OR NOT f."isActive" OR f.type::text<>'PHONES' OR f.name IS DISTINCT FROM s.name OR f.id=c."phoneFieldId")) THEN
          RAISE EXCEPTION 'Lead MATCH_ONLY authority changed'; END IF;
        SELECT ARRAY[c."phoneName"] || COALESCE(array_agg(s.name ORDER BY s."fieldMetadataId"),ARRAY[]::text[]) INTO phone_names
          FROM "core"."inconnectLeadIdentityMatchOnlyField" s WHERE s."workspaceId"=ws AND s."objectMetadataId"=obj;
        FOREACH k IN ARRAY ARRAY['PHONE','EMAIL'] LOOP
          field_names:=CASE WHEN k='PHONE' THEN phone_names ELSE ARRAY[c."emailName"] END;
          SELECT COALESCE(array_agg(DISTINCT key ORDER BY key) FILTER(WHERE key IS NOT NULL),ARRAY[]::text[]) INTO old_keys
            FROM (SELECT "core"."inconnectLeadIdentityKey"(before_row,f,k) AS key FROM unnest(field_names) f) keys;
          SELECT COALESCE(array_agg(DISTINCT key ORDER BY key) FILTER(WHERE key IS NOT NULL),ARRAY[]::text[]) INTO new_keys
            FROM (SELECT "core"."inconnectLeadIdentityKey"(after_row,f,k) AS key FROM unnest(field_names) f) keys;
          FOREACH old_key IN ARRAY old_keys LOOP
            IF old_key=ANY(new_keys) THEN
              IF NOT EXISTS(SELECT FROM "core"."inconnectLeadIdentity" WHERE "workspaceId"=ws AND "objectMetadataId"=obj AND kind=k AND identity=old_key AND "recordId"=rid AND active) THEN RAISE EXCEPTION 'Lead identity history unavailable'; END IF;
            ELSE
              UPDATE "core"."inconnectLeadIdentity" SET active=false,"lastRetiredAt"=clock_timestamp(),"lastRetiredSource"=provenance->>'source'
              WHERE "workspaceId"=ws AND "objectMetadataId"=obj AND kind=k AND identity=old_key AND "recordId"=rid AND active;
              GET DIAGNOSTICS changed=ROW_COUNT;
              IF changed<>1 THEN RAISE EXCEPTION 'Lead identity history unavailable'; END IF;
            END IF;
          END LOOP;
          FOREACH new_key IN ARRAY new_keys LOOP
            IF new_key=ANY(old_keys) THEN CONTINUE; END IF;
            INSERT INTO "core"."inconnectLeadIdentity" AS existing ("workspaceId","objectMetadataId",kind,identity,"recordId",active)
              VALUES(ws,obj,k,new_key,rid,true)
            ON CONFLICT ("workspaceId","objectMetadataId",kind,identity) DO UPDATE SET active=true WHERE existing."recordId"=excluded."recordId";
            GET DIAGNOSTICS changed=ROW_COUNT;
            IF changed<>1 THEN RAISE unique_violation USING MESSAGE='Lead identity already reserved'; END IF;
          END LOOP;
        END LOOP;
        IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
      END;
      $body$;
      CREATE TABLE "core"."inconnectLeadIntakeEvent" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "recordId" uuid NOT NULL,
        source text NOT NULL CHECK (source IN ('META','WHATSAPP')),
        "eventId" uuid NOT NULL,
        "occurredAt" timestamptz NOT NULL,
        "receivedAt" timestamptz NOT NULL,
        "timestampSource" text NOT NULL CHECK ("timestampSource" IN ('SUBMITTED_AT','RECEIVED_AT')),
        classification text NOT NULL CHECK (classification IN ('NEW','REENTRY')),
        "profileApplied" boolean NOT NULL,
        "completedAtIntake" boolean NOT NULL,
        "attributionApplied" boolean NOT NULL DEFAULT false,
        "attributionStatus" text NOT NULL DEFAULT 'NOT_APPLICABLE' CHECK ("attributionStatus" IN ('AVAILABLE','INCOMPLETE','NOT_APPLICABLE')),
        attribution jsonb CHECK (attribution IS NULL OR jsonb_typeof(attribution)='object'),
        PRIMARY KEY ("workspaceId", source, "eventId"),
        UNIQUE ("workspaceId","objectMetadataId","recordId",source,"eventId"),
        FOREIGN KEY ("objectMetadataId","workspaceId") REFERENCES "core"."objectMetadata" (id,"workspaceId") ON DELETE RESTRICT,
        CHECK (classification <> 'NEW' OR "profileApplied"),
        CHECK (NOT "attributionApplied" OR ("profileApplied" AND attribution IS NOT NULL))
      );
      CREATE INDEX "IDX_inconnectLeadIntakeEvent_record"
        ON "core"."inconnectLeadIntakeEvent" ("workspaceId","objectMetadataId","recordId","occurredAt" DESC,"receivedAt" DESC,source DESC,"eventId" DESC);
      CREATE UNIQUE INDEX "IDX_inconnectLeadIntakeEvent_new"
        ON "core"."inconnectLeadIntakeEvent" ("workspaceId","objectMetadataId","recordId") WHERE classification='NEW';
      CREATE TABLE "core"."inconnectLeadIntakeReview" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "eventId" uuid NOT NULL,
        reason text NOT NULL CHECK (reason IN ('HISTORICAL_IDENTITY_REVIEW','AMBIGUOUS_IDENTITY','IDENTITY_AUTHORITY_INCONSISTENT','LINKED_IDENTITY_REVIEW')),
        "occurredAt" timestamptz NOT NULL,
        "receivedAt" timestamptz NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "resolvedAt" timestamptz,
        PRIMARY KEY ("workspaceId","eventId"),
        FOREIGN KEY ("objectMetadataId","workspaceId") REFERENCES "core"."objectMetadata"(id,"workspaceId") ON DELETE RESTRICT
      );
      CREATE INDEX "IDX_inconnectLeadIntakeReview_pending" ON "core"."inconnectLeadIntakeReview" ("workspaceId","receivedAt" DESC) WHERE "resolvedAt" IS NULL;
      CREATE FUNCTION "core"."inconnectProtectLeadIntakeEvent"() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog AS $body$
      BEGIN RAISE EXCEPTION 'Lead intake history is immutable'; END;
      $body$;
      CREATE TRIGGER "inconnect_lead_intake_event_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectLeadIntakeEvent" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE TABLE "core"."inconnectFolioAttributionConfiguration" (
        "workspaceId" uuid NOT NULL,
        "folioObjectId" uuid NOT NULL,
        "leadObjectId" uuid NOT NULL,
        "relationFieldId" uuid NOT NULL,
        "schemaName" text NOT NULL,
        "folioTableName" text NOT NULL,
        "leadTableName" text NOT NULL,
        "relationColumn" text NOT NULL,
        PRIMARY KEY ("workspaceId","folioObjectId"),
        UNIQUE ("workspaceId","folioObjectId","leadObjectId"),
        FOREIGN KEY ("workspaceId","leadObjectId") REFERENCES "core"."inconnectLeadIdentityConfiguration" ("workspaceId","objectMetadataId") ON DELETE RESTRICT,
        FOREIGN KEY ("folioObjectId","workspaceId") REFERENCES "core"."objectMetadata" (id,"workspaceId") ON DELETE RESTRICT,
        FOREIGN KEY ("relationFieldId","folioObjectId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT,
        CHECK ("leadObjectId"<>"folioObjectId")
      );
      CREATE TABLE "core"."inconnectFolioAttributionSelection" (
        "workspaceId" uuid NOT NULL,
        "folioObjectId" uuid NOT NULL,
        "leadObjectId" uuid NOT NULL,
        "fieldMetadataId" uuid NOT NULL,
        PRIMARY KEY ("workspaceId","folioObjectId","fieldMetadataId"),
        FOREIGN KEY ("workspaceId","folioObjectId","leadObjectId") REFERENCES "core"."inconnectFolioAttributionConfiguration" ("workspaceId","folioObjectId","leadObjectId") ON DELETE RESTRICT,
        FOREIGN KEY ("fieldMetadataId","leadObjectId","workspaceId") REFERENCES "core"."fieldMetadata" (id,"objectMetadataId","workspaceId") ON DELETE RESTRICT
      );
      CREATE TRIGGER "inconnect_lead_identity_configuration_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectLeadIdentityConfiguration" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE TRIGGER "inconnect_lead_identity_match_only_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectLeadIdentityMatchOnlyField" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE TRIGGER "inconnect_folio_configuration_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectFolioAttributionConfiguration" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE TRIGGER "inconnect_folio_selection_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectFolioAttributionSelection" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE TABLE "core"."inconnectFolioAttribution" (
        "workspaceId" uuid NOT NULL,
        "folioObjectId" uuid NOT NULL,
        "folioRecordId" uuid NOT NULL,
        "leadObjectId" uuid NOT NULL,
        "leadRecordId" uuid,
        attribution jsonb NOT NULL CHECK (jsonb_typeof(attribution)='object'),
        "attributedSource" text,
        "attributedEventId" uuid,
        "attributedAt" timestamptz,
        "observedIntakeAt" timestamptz,
        "capturedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY ("workspaceId","folioObjectId","folioRecordId"),
        FOREIGN KEY ("workspaceId","folioObjectId","leadObjectId") REFERENCES "core"."inconnectFolioAttributionConfiguration" ("workspaceId","folioObjectId","leadObjectId") ON DELETE RESTRICT,
        FOREIGN KEY ("workspaceId","leadObjectId","leadRecordId","attributedSource","attributedEventId") REFERENCES "core"."inconnectLeadIntakeEvent" ("workspaceId","objectMetadataId","recordId",source,"eventId") ON DELETE RESTRICT,
        CHECK ("leadRecordId" IS NOT NULL OR (attribution='{}'::jsonb AND "observedIntakeAt" IS NULL AND "attributedAt" IS NULL)),
        CHECK (("attributedSource" IS NULL AND "attributedEventId" IS NULL AND "attributedAt" IS NULL) OR ("attributedSource" IS NOT NULL AND "attributedEventId" IS NOT NULL AND "attributedAt" IS NOT NULL))
      );
      CREATE TRIGGER "inconnect_folio_attribution_immutable" BEFORE UPDATE OR DELETE
        ON "core"."inconnectFolioAttribution" FOR EACH ROW EXECUTE FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
      CREATE FUNCTION "core"."inconnectCaptureFolioAttribution"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
      DECLARE c "core"."inconnectFolioAttributionConfiguration"%ROWTYPE;
        ws uuid:=TG_ARGV[0]::uuid; obj uuid:=TG_ARGV[1]::uuid;
        lead_id uuid; lead_row jsonb; snapshot jsonb:='{}'; field record; selected_count integer:=0;
        attributed_source text; attributed_id uuid; attributed_at timestamptz; intake_date_name text; observed_intake_at timestamptz;
      BEGIN
        SELECT * INTO STRICT c FROM "core"."inconnectFolioAttributionConfiguration" WHERE "workspaceId"=ws AND "folioObjectId"=obj;
        IF c."schemaName"<>TG_TABLE_SCHEMA OR c."folioTableName"<>TG_TABLE_NAME OR NOT EXISTS (
          SELECT FROM "core"."inconnectCommercialProcess" p
          JOIN "core"."fieldMetadata" f ON f.id=c."relationFieldId" AND f."workspaceId"=ws AND f."objectMetadataId"=obj
          JOIN "core"."objectMetadata" lead ON lead.id=c."leadObjectId" AND lead."workspaceId"=ws
          JOIN "core"."objectMetadata" folio ON folio.id=obj AND folio."workspaceId"=ws
          WHERE p."workspaceId"=ws AND p."objectMetadataId"=lead.id AND p.definition->>'folioObjectId'=obj::text
            AND p.definition->>'folioLeadFieldId'=f.id::text AND f."isActive" AND f.type::text='RELATION' AND f.settings->>'relationType'='MANY_TO_ONE'
            AND f."relationTargetObjectMetadataId"=lead.id AND f.name||'Id'=c."relationColumn"
            AND lead."isActive" AND folio."isActive" AND c."leadTableName" IN (lead."nameSingular", '_'||lead."nameSingular")
            AND TG_TABLE_NAME IN (folio."nameSingular", '_'||folio."nameSingular")
        ) THEN RAISE EXCEPTION 'Folio attribution authority changed'; END IF;
        IF NOT (to_jsonb(NEW) ? c."relationColumn") THEN RAISE EXCEPTION 'Folio attribution relation column unavailable'; END IF;
        lead_id := (to_jsonb(NEW)->>c."relationColumn")::uuid;
        IF lead_id IS NOT NULL THEN
          EXECUTE format('SELECT to_jsonb(r) FROM %I.%I r WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',c."schemaName",c."leadTableName") INTO lead_row USING lead_id;
          IF lead_row IS NULL THEN RAISE EXCEPTION 'Folio attribution Lead unavailable'; END IF;
          SELECT f.name INTO STRICT intake_date_name FROM "core"."inconnectLeadIdentityConfiguration" ic
            JOIN "core"."fieldMetadata" f ON (f.id,f."objectMetadataId",f."workspaceId")=(ic."dateFieldId",ic."objectMetadataId",ic."workspaceId")
            WHERE ic."workspaceId"=ws AND ic."objectMetadataId"=c."leadObjectId" AND f."isActive" AND f.type::text='DATE_TIME';
          IF NOT (lead_row ? intake_date_name) THEN RAISE EXCEPTION 'Lead intake date unavailable'; END IF;
          observed_intake_at:=(lead_row->>intake_date_name)::timestamptz;
          FOR field IN SELECT f.id, f.name, f.type::text AS type FROM "core"."inconnectFolioAttributionSelection" s
            JOIN "core"."fieldMetadata" f ON f.id=s."fieldMetadataId" AND f."workspaceId"=s."workspaceId" AND f."objectMetadataId"=s."leadObjectId"
            WHERE s."workspaceId"=ws AND s."folioObjectId"=obj AND s."leadObjectId"=c."leadObjectId" AND f."isActive" AND NOT f."isSystem" AND NOT f."isSystemSideEffect"
              AND f.type::text IN ('TEXT','SELECT','DATE_TIME','DATE','BOOLEAN') ORDER BY f.id LOOP
            IF NOT (lead_row ? field.name) THEN RAISE EXCEPTION 'Folio attribution field unavailable'; END IF;
            snapshot:=snapshot||jsonb_build_object(field.id::text,CASE WHEN field.type='DATE_TIME' AND lead_row->>field.name IS NOT NULL
              THEN to_jsonb(to_char((lead_row->>field.name)::timestamptz AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ELSE lead_row->field.name END); selected_count:=selected_count+1;
          END LOOP;
          IF selected_count<>(SELECT count(*) FROM "core"."inconnectFolioAttributionSelection" s WHERE s."workspaceId"=ws AND s."folioObjectId"=obj) THEN RAISE EXCEPTION 'Folio attribution metadata unavailable'; END IF;
          SELECT source,"eventId","occurredAt" INTO attributed_source,attributed_id,attributed_at FROM "core"."inconnectLeadIntakeEvent"
            WHERE "workspaceId"=ws AND "objectMetadataId"=c."leadObjectId" AND "recordId"=lead_id AND "attributionApplied" AND attribution IS NOT NULL
            ORDER BY "occurredAt" DESC,"receivedAt" DESC,source DESC,"eventId" DESC LIMIT 1;
          IF attributed_id IS NOT NULL AND NOT EXISTS (SELECT FROM "core"."inconnectLeadIntakeEvent" WHERE "workspaceId"=ws AND source=attributed_source AND "eventId"=attributed_id AND attribution=snapshot) THEN
            attributed_source:=NULL; attributed_id:=NULL; attributed_at:=NULL;
          END IF;
        END IF;
        INSERT INTO "core"."inconnectFolioAttribution" ("workspaceId","folioObjectId","folioRecordId","leadObjectId","leadRecordId",attribution,"attributedSource","attributedEventId","attributedAt","observedIntakeAt")
          VALUES(ws,obj,NEW.id,c."leadObjectId",lead_id,snapshot,attributed_source,attributed_id,attributed_at,observed_intake_at);
        RETURN NEW;
      END;
      $body$;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE "core"."inconnectFolioAttribution", "core"."inconnectFolioAttributionConfiguration", "core"."inconnectLeadIntakeEvent", "core"."inconnectLeadIntakeReview", "core"."inconnectLeadIdentityConfiguration", "core"."inconnectLeadIdentity" IN ACCESS EXCLUSIVE MODE;
      DO $body$ BEGIN
        IF EXISTS (SELECT FROM "core"."inconnectLeadIntakeEvent") OR EXISTS (SELECT FROM "core"."inconnectLeadIntakeReview") OR EXISTS (SELECT FROM "core"."inconnectLeadIdentityConfiguration") OR EXISTS (SELECT FROM "core"."inconnectLeadIdentity") OR EXISTS (SELECT FROM "core"."inconnectFolioAttributionConfiguration") OR EXISTS (SELECT FROM "core"."inconnectFolioAttribution") THEN
          RAISE EXCEPTION 'Lead intake history exists';
        END IF;
      END $body$;
      DROP FUNCTION "core"."inconnectCaptureFolioAttribution"();
      DROP TABLE "core"."inconnectFolioAttribution";
      DROP TABLE "core"."inconnectFolioAttributionSelection";
      DROP TABLE "core"."inconnectFolioAttributionConfiguration";
      DROP TABLE "core"."inconnectLeadIntakeEvent";
      DROP TABLE "core"."inconnectLeadIntakeReview";
      DROP FUNCTION "core"."inconnectCaptureLeadIdentity"();
      DROP FUNCTION "core"."inconnectLeadIdentityKey"(jsonb,text,text);
      DROP TABLE "core"."inconnectLeadIdentity";
      DROP TABLE "core"."inconnectLeadIdentityMatchOnlyField";
      DROP TABLE "core"."inconnectLeadIdentityConfiguration";
      DROP FUNCTION "core"."inconnectProtectLeadIntakeEvent"();
    `);
  }
}
