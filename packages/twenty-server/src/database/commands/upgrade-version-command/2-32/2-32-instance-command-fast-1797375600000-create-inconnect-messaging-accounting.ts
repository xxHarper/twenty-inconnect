import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';
import {
  MESSAGING_ESTIMATE_TABLE,
  MESSAGING_FINANCIAL_EVIDENCE_TABLE,
  MESSAGING_RATE_TABLE,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting-tables';

const connection = 'core."inconnectMessagingProviderConnection"';
const message = 'core."inconnectMessagingMessage"';
const protectRate = 'core."checkInconnectMessagingCostRateInterval"';
const atomicAmount =
  'scale(amount) <= 12 AND abs(amount) < 100000000000000000000';
const estimates = `'META_DIRECT','META_PASSTHROUGH','TWILIO_HANDLING'`;
const currency = `currency COLLATE "C" ~ '^[A-Z]{3}$'`;

@RegisteredInstanceCommand('2.32.0', 1797375600000)
export class CreateInconnectMessagingAccountingFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE ${MESSAGING_RATE_TABLE} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL,
        "providerConnectionId" uuid NOT NULL,
        component text NOT NULL CHECK (component IN (${estimates})),
        scope jsonb NOT NULL CHECK (jsonb_typeof(scope) = 'object'),
        version text NOT NULL CHECK (btrim(version) <> ''),
        amount numeric NOT NULL CHECK (amount >= 0 AND ${atomicAmount}),
        "effectiveFrom" timestamptz NOT NULL CHECK (isfinite("effectiveFrom")),
        "effectiveUntil" timestamptz CHECK (isfinite("effectiveUntil") AND "effectiveUntil" > "effectiveFrom"),
        source jsonb NOT NULL CHECK (jsonb_typeof(source) = 'object'),
        "supersedesId" uuid UNIQUE CHECK ("supersedesId" <> id),
        fingerprint text NOT NULL CHECK (fingerprint COLLATE "C" ~ '^[a-f0-9]{64}$'),
        "recordedByWorkspaceMemberId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY ("providerConnectionId", "workspaceId") REFERENCES ${connection} (id, "workspaceId"),
        UNIQUE (id, "workspaceId", "providerConnectionId", component),
        UNIQUE ("workspaceId", "providerConnectionId", component, scope, version),
        FOREIGN KEY ("supersedesId", "workspaceId", "providerConnectionId", component)
          REFERENCES ${MESSAGING_RATE_TABLE} (id, "workspaceId", "providerConnectionId", component)
      );
      CREATE INDEX "IDX_IM_COST_RATE_MATCH" ON ${MESSAGING_RATE_TABLE}
        ("workspaceId", "providerConnectionId", component, scope, "effectiveFrom");

      CREATE FUNCTION ${protectRate}() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $$
      BEGIN
        PERFORM 1 FROM ${connection}
          WHERE id = NEW."providerConnectionId" AND "workspaceId" = NEW."workspaceId"
            AND channel = 'WHATSAPP' AND provider = CASE WHEN NEW.component = 'META_DIRECT' THEN 'META' ELSE 'TWILIO' END
          FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Invalid financial connection'; END IF;

        IF NEW."supersedesId" IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM ${MESSAGING_RATE_TABLE} prior
          WHERE prior.id = NEW."supersedesId" AND prior."workspaceId" = NEW."workspaceId"
            AND prior."providerConnectionId" = NEW."providerConnectionId" AND prior.component = NEW.component
            AND prior.scope = NEW.scope AND prior."effectiveFrom" = NEW."effectiveFrom"
            AND (prior."effectiveUntil" IS NULL OR NEW."effectiveUntil" <= prior."effectiveUntil")
        ) THEN RAISE EXCEPTION 'Correction must preserve tariff identity and stay within its original interval'; END IF;

        IF EXISTS (
          SELECT 1 FROM ${MESSAGING_RATE_TABLE} active
          WHERE active."workspaceId" = NEW."workspaceId" AND active."providerConnectionId" = NEW."providerConnectionId"
            AND active.component = NEW.component AND active.scope = NEW.scope
            AND active.id IS DISTINCT FROM NEW."supersedesId"
            AND NOT EXISTS (SELECT 1 FROM ${MESSAGING_RATE_TABLE} successor WHERE successor."supersedesId" = active.id)
            AND tstzrange(active."effectiveFrom", active."effectiveUntil", '[)')
                 && tstzrange(NEW."effectiveFrom", NEW."effectiveUntil", '[)')
        ) THEN RAISE EXCEPTION 'Overlapping active Messaging tariffs'; END IF;

        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER "TRG_IM_COST_RATE_INTERVAL" BEFORE INSERT ON ${MESSAGING_RATE_TABLE}
        FOR EACH ROW EXECUTE FUNCTION ${protectRate}();

      CREATE TABLE ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL,
        "providerConnectionId" uuid NOT NULL,
        "messageId" uuid,
        component text NOT NULL CHECK (component IN (${estimates},'TWILIO_COMBINED')),
        kind text NOT NULL CHECK (kind IN ('QUALIFICATION','OBSERVED','RECONCILED','AGGREGATE')),
        amount numeric CHECK (${atomicAmount}),
        currency text CHECK (${currency}),
        coverage text CHECK (coverage IN ('COMPONENT','TOTAL','UNVERIFIED')),
        payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
        "sourceKey" text NOT NULL CHECK ("sourceKey" COLLATE "C" ~ '^[a-f0-9]{64}$'),
        fingerprint text NOT NULL CHECK (fingerprint COLLATE "C" ~ '^[a-f0-9]{64}$'),
        "supersedesId" uuid UNIQUE CHECK ("supersedesId" <> id),
        "recordedByWorkspaceMemberId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE ("workspaceId", "sourceKey"),
        UNIQUE (id, "workspaceId", "providerConnectionId", component, kind),
        UNIQUE (id, "workspaceId", "providerConnectionId", "messageId", component, kind),
        FOREIGN KEY ("providerConnectionId", "workspaceId") REFERENCES ${connection} (id, "workspaceId"),
        FOREIGN KEY ("messageId", "providerConnectionId", "workspaceId") REFERENCES ${message} (id, "providerConnectionId", "workspaceId"),
        FOREIGN KEY ("supersedesId", "workspaceId", "providerConnectionId", component, kind)
          REFERENCES ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} (id, "workspaceId", "providerConnectionId", component, kind),
        FOREIGN KEY ("supersedesId", "workspaceId", "providerConnectionId", "messageId", component, kind)
          REFERENCES ${MESSAGING_FINANCIAL_EVIDENCE_TABLE} (id, "workspaceId", "providerConnectionId", "messageId", component, kind),
        CHECK ((kind = 'AGGREGATE') = ("messageId" IS NULL)),
        CHECK (CASE kind WHEN 'QUALIFICATION' THEN amount IS NULL AND currency IS NULL AND coverage IS NULL
          WHEN 'AGGREGATE' THEN amount IS NOT NULL AND currency IS NOT NULL AND coverage IS NULL
          ELSE currency IS NOT NULL AND coverage IS NOT NULL AND (amount IS NOT NULL OR kind = 'OBSERVED') END)
      );
      CREATE INDEX "IDX_IM_FINANCIAL_EVIDENCE_MESSAGE" ON ${MESSAGING_FINANCIAL_EVIDENCE_TABLE}
        ("workspaceId", "messageId", component, kind) WHERE "messageId" IS NOT NULL;

      CREATE TABLE ${MESSAGING_ESTIMATE_TABLE} (
        revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "workspaceId" uuid NOT NULL,
        "providerConnectionId" uuid NOT NULL,
        "messageId" uuid NOT NULL,
        component text NOT NULL CHECK (component IN (${estimates})),
        classification text NOT NULL CHECK (classification IN ('FREE','BILLABLE','NO_EVIDENCE','UNKNOWN','CONTRADICTORY')),
        status text NOT NULL CHECK (status IN ('FREE','BILLABLE_UNRATED','ESTIMATED','INSUFFICIENT','CONTRADICTORY')),
        amount numeric CHECK (amount >= 0 AND ${atomicAmount}),
        currency text CHECK (${currency}),
        category text,
        "effectiveAt" timestamptz CHECK (isfinite("effectiveAt")),
        "rateId" uuid,
        "previousRevision" bigint UNIQUE CHECK ("previousRevision" < revision),
        basis jsonb NOT NULL CHECK (jsonb_typeof(basis) = 'object'),
        fingerprint text NOT NULL CHECK (fingerprint COLLATE "C" ~ '^[a-f0-9]{64}$'),
        "recordedByWorkspaceMemberId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE (revision, "workspaceId", "providerConnectionId", "messageId", component),
        FOREIGN KEY ("messageId", "providerConnectionId", "workspaceId") REFERENCES ${message} (id, "providerConnectionId", "workspaceId"),
        FOREIGN KEY ("rateId", "workspaceId", "providerConnectionId", component)
          REFERENCES ${MESSAGING_RATE_TABLE} (id, "workspaceId", "providerConnectionId", component),
        FOREIGN KEY ("previousRevision", "workspaceId", "providerConnectionId", "messageId", component)
          REFERENCES ${MESSAGING_ESTIMATE_TABLE} (revision, "workspaceId", "providerConnectionId", "messageId", component),
        CHECK (CASE status WHEN 'FREE' THEN classification = 'FREE' AND amount IS NOT NULL AND amount = 0 AND "rateId" IS NULL
          WHEN 'ESTIMATED' THEN classification = 'BILLABLE' AND amount IS NOT NULL AND currency IS NOT NULL
            AND "rateId" IS NOT NULL AND "effectiveAt" IS NOT NULL
          ELSE amount IS NULL AND "rateId" IS NULL END)
      );
      CREATE INDEX "IDX_IM_COST_ESTIMATE_LATEST" ON ${MESSAGING_ESTIMATE_TABLE}
        ("workspaceId", "messageId", component, revision DESC);
      CREATE UNIQUE INDEX "IDX_IM_COST_ESTIMATE_ROOT" ON ${MESSAGING_ESTIMATE_TABLE}
        ("workspaceId", "messageId", component) WHERE "previousRevision" IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ${MESSAGING_ESTIMATE_TABLE}, ${MESSAGING_FINANCIAL_EVIDENCE_TABLE}, ${MESSAGING_RATE_TABLE} IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM ${MESSAGING_ESTIMATE_TABLE})
          OR EXISTS (SELECT 1 FROM ${MESSAGING_FINANCIAL_EVIDENCE_TABLE})
          OR EXISTS (SELECT 1 FROM ${MESSAGING_RATE_TABLE}) THEN
          RAISE EXCEPTION 'Preserve the populated Messaging accounting ledger; roll back code only';
        END IF;
      END $$;
      DROP TABLE ${MESSAGING_ESTIMATE_TABLE}, ${MESSAGING_FINANCIAL_EVIDENCE_TABLE}, ${MESSAGING_RATE_TABLE};
      DROP FUNCTION ${protectRate}();
    `);
  }
}
