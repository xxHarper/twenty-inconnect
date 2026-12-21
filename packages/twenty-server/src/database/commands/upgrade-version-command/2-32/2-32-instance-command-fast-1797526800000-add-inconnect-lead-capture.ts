import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';
import {
  leadCaptureAccountTable as account,
  leadCaptureAuditTable as audit,
  leadCaptureCursorTable as cursor,
  leadCaptureFormTable as form,
  leadCaptureHistoricalTable as historical,
  leadCaptureOutboxTable as outbox,
  leadCapturePageTable as page,
  leadCaptureReceiptTable as receipt,
  leadCaptureRevisionTable as revision,
} from 'src/modules/inconnect-lead-capture/lead-capture-schema';

@RegisteredInstanceCommand('2.32.0', 1797526800000)
export class AddInconnectLeadCaptureFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE ${account} (
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id),
        "accountId" text NOT NULL CHECK ("accountId" ~ '^[0-9]{1,32}$'),
        name text NOT NULL,
        credential text NOT NULL,
        PRIMARY KEY ("workspaceId", "accountId")
      );
      CREATE TABLE ${page} (
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id),
        "pageId" text PRIMARY KEY CHECK ("pageId" ~ '^[0-9]{1,32}$'),
        "accountId" text NOT NULL CHECK ("accountId" ~ '^[0-9]{1,32}$'),
        name text NOT NULL,
        credential text NOT NULL,
        status text NOT NULL DEFAULT 'CONNECTED'
          CHECK (status IN ('CONNECTED','SUBSCRIBED','RECONNECT_REQUIRED')),
        generation uuid NOT NULL,
        UNIQUE ("workspaceId", "pageId"),
        FOREIGN KEY ("workspaceId", "accountId") REFERENCES ${account}("workspaceId", "accountId")
      );
      CREATE TABLE ${form} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL,
        "pageId" text NOT NULL,
        "formId" text NOT NULL CHECK ("formId" ~ '^[0-9]{1,32}$'),
        name text NOT NULL,
        revision bigint NOT NULL CHECK (revision > 0),
        active boolean NOT NULL DEFAULT false,
        "activeSince" timestamptz,
        "scanThrough" timestamptz,
        "nextScanAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "scanLease" uuid,
        "scanLeaseUntil" timestamptz,
        "scanAfter" text,
        "scanUpper" timestamptz,
        "scanError" text,
        UNIQUE ("workspaceId", id),
        UNIQUE ("workspaceId", "pageId", "formId"),
        FOREIGN KEY ("workspaceId", "pageId") REFERENCES ${page}("workspaceId", "pageId"),
        CHECK (("scanLease" IS NULL) = ("scanLeaseUntil" IS NULL)),
        CHECK (NOT active OR "activeSince" IS NOT NULL)
      );
      CREATE TABLE ${revision} (
        "workspaceId" uuid NOT NULL,
        "formConfigId" uuid NOT NULL,
        revision bigint NOT NULL CHECK (revision > 0),
        configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY ("workspaceId", "formConfigId", revision),
        FOREIGN KEY ("workspaceId", "formConfigId") REFERENCES ${form}("workspaceId", id)
      );
      ALTER TABLE ${form} ADD FOREIGN KEY ("workspaceId", id, revision)
        REFERENCES ${revision}("workspaceId", "formConfigId", revision) DEFERRABLE INITIALLY DEFERRED;
      CREATE TABLE ${receipt} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL,
        "formConfigId" uuid NOT NULL,
        revision bigint NOT NULL,
        "leadgenId" text NOT NULL CHECK ("leadgenId" ~ '^[0-9]{1,32}$'),
        source text NOT NULL CHECK (source IN ('WEBHOOK','RECOVERY','HISTORICAL')),
        "originalAttribution" jsonb NOT NULL CHECK (jsonb_typeof("originalAttribution")='object'),
        "graphAttribution" jsonb CHECK (jsonb_typeof("graphAttribution")='object'),
        "submittedAt" timestamptz NOT NULL,
        "receivedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "nextAttemptAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        lease uuid,
        "leaseUntil" timestamptz,
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        duplicates bigint NOT NULL DEFAULT 0 CHECK (duplicates >= 0),
        status text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN
          ('RECEIVED','PROCESSING','RETRY','REVIEW','CREATED','REENTRY','ERROR')),
        reason text,
        "recordId" uuid,
        "objectMetadataId" uuid,
        UNIQUE ("workspaceId", id),
        UNIQUE ("workspaceId", "leadgenId"),
        FOREIGN KEY ("workspaceId", "formConfigId", revision)
          REFERENCES ${revision}("workspaceId", "formConfigId", revision),
        CHECK ((lease IS NOT NULL) = (status = 'PROCESSING')),
        CHECK ((lease IS NULL) = ("leaseUntil" IS NULL)),
        CHECK (("recordId" IS NOT NULL) = (status IN ('CREATED', 'REENTRY'))),
        CHECK (("objectMetadataId" IS NULL) = ("recordId" IS NULL))
      );
      CREATE INDEX "IDX_INCONNECT_LC_WORK" ON ${receipt}("nextAttemptAt", "receivedAt")
        WHERE status IN ('RECEIVED','PROCESSING','RETRY');
      CREATE INDEX "IDX_INCONNECT_LC_HISTORY" ON ${receipt}("workspaceId", "receivedAt" DESC, id DESC);
      CREATE TABLE ${audit} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id),
        "receiptId" uuid,
        "actorId" uuid,
        event text NOT NULL,
        detail jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY ("workspaceId", "receiptId") REFERENCES ${receipt}("workspaceId", id)
      );
      CREATE INDEX "IDX_INCONNECT_LC_AUDIT" ON ${audit}("workspaceId", "receiptId", "createdAt", id);
      CREATE TABLE ${outbox} (
        "workspaceId" uuid NOT NULL,
        "receiptId" uuid NOT NULL,
        outcome text NOT NULL CHECK (outcome IN ('CREATED','REENTRY')),
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY ("workspaceId", "receiptId"),
        FOREIGN KEY ("workspaceId", "receiptId") REFERENCES ${receipt}("workspaceId", id)
      );
      CREATE TABLE ${cursor} (
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id),
        "teamId" uuid NOT NULL,
        "lastMemberId" uuid,
        PRIMARY KEY ("workspaceId", "teamId")
      );
      CREATE TABLE ${historical} (
        "workspaceId" uuid NOT NULL,
        "formConfigId" uuid NOT NULL,
        revision bigint NOT NULL,
        "startAt" timestamptz NOT NULL,
        "endAt" timestamptz NOT NULL CHECK ("endAt" > "startAt"),
        "scanAfter" text,
        "lease" uuid,
        "leaseUntil" timestamptz,
        "nextScanAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "completedAt" timestamptz,
        reason text,
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        FOREIGN KEY ("workspaceId", "formConfigId", revision)
          REFERENCES ${revision}("workspaceId", "formConfigId", revision),
        CHECK (("lease" IS NULL) = ("leaseUntil" IS NULL))
      );
      CREATE UNIQUE INDEX "IDX_INCONNECT_LC_HISTORICAL_ACTIVE" ON ${historical}("workspaceId","formConfigId") WHERE "completedAt" IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ${account}, ${page}, ${form}, ${revision}, ${receipt}, ${audit}, ${outbox}, ${cursor}, ${historical} IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM ${account}) OR EXISTS (SELECT 1 FROM ${audit}) THEN
          RAISE EXCEPTION 'Preserve Lead Capture history; roll back application code only';
        END IF;
      END $$;
      DROP TABLE ${historical}, ${cursor}, ${outbox}, ${audit}, ${receipt}, ${form}, ${revision}, ${page}, ${account};
    `);
  }
}
