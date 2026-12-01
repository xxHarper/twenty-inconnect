import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type SlowInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/slow-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1795784400000, { type: 'slow' })
export class AddInconnectVoiceConferenceSlowInstanceCommand implements SlowInstanceCommand {
  async runDataMigration(): Promise<void> {}

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE core."inconnectVoiceCall"
      ADD COLUMN conference jsonb,
      ADD COLUMN "conferenceDueAt" timestamptz,
      ADD CONSTRAINT "CHK_inconnectVoiceCall_conference"
        CHECK (conference IS NULL OR (jsonb_typeof(conference) = 'object'
          AND conference @> '{"version":1}'::jsonb)),
      ADD CONSTRAINT "UQ_inconnectVoiceCall_workspace" UNIQUE (id, "workspaceId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_inconnectVoiceCall_conferenceSid"
      ON core."inconnectVoiceCall" ("accountSid", (conference->>'sid'))
      WHERE conference->>'sid' IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_inconnectVoiceCall_conferenceDue"
      ON core."inconnectVoiceCall" ("workspaceId", "conferenceDueAt") WHERE "conferenceDueAt" IS NOT NULL`);
    await queryRunner.query(`CREATE TABLE core."inconnectVoiceTransferReservation" (
      "workspaceId" uuid NOT NULL,
      "memberId" uuid NOT NULL,
      "callId" uuid NOT NULL UNIQUE,
      "transferId" uuid NOT NULL UNIQUE,
      PRIMARY KEY ("workspaceId", "memberId"),
      FOREIGN KEY ("callId", "workspaceId") REFERENCES core."inconnectVoiceCall"(id, "workspaceId")
    )`);

    // Older Voice entry points share the exclusion even if V3 admission is disabled.
    await queryRunner.query(`CREATE FUNCTION core."inconnectVoiceCheckTransferReservation"() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $function$
      BEGIN
        IF NEW.status = 'finished' OR NEW."actorMemberId" IS NULL THEN RETURN NEW; END IF;
        IF TG_OP = 'UPDATE' THEN
          IF OLD.status <> 'finished' AND OLD."actorMemberId" IS NOT DISTINCT FROM NEW."actorMemberId"
          THEN RETURN NEW; END IF;
        END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended('inconnectVoice:reservations:' || NEW."workspaceId"::text, 0));
        IF EXISTS (SELECT FROM core."inconnectVoiceTransferReservation" reservation
            WHERE reservation."workspaceId" = NEW."workspaceId" AND reservation."memberId" = NEW."actorMemberId"
              AND reservation."callId" <> NEW.id) THEN RETURN NULL; END IF;
        RETURN NEW;
      END; $function$`);
    await queryRunner.query(`CREATE TRIGGER "TRG_inconnectVoiceCheckTransferReservation"
      BEFORE INSERT OR UPDATE OF "actorMemberId", status ON core."inconnectVoiceCall"
      FOR EACH ROW EXECUTE FUNCTION core."inconnectVoiceCheckTransferReservation"()`);

    await queryRunner.query(
      `DROP INDEX core."IDX_inconnectVoiceLeg_legacyKind"`,
    );
    await queryRunner.query(`ALTER TABLE core."inconnectVoiceCallLeg"
      DROP CONSTRAINT "inconnectVoiceCallLeg_kind_check",
      DROP CONSTRAINT "CHK_inconnectVoiceCallLeg_topology",
      ADD COLUMN "conferenceParticipantId" uuid UNIQUE,
      ADD CONSTRAINT "inconnectVoiceCallLeg_kind_check"
        CHECK (kind IN ('browser', 'destination', 'caller', 'browser-inbound', 'conference')),
      ADD CONSTRAINT "CHK_inconnectVoiceCallLeg_topology"
        CHECK ((kind IN ('browser', 'caller', 'conference')) = ("parentCallSid" IS NULL)),
      ADD CONSTRAINT "CHK_inconnectVoiceLeg_conference"
        CHECK ((kind = 'conference') = ("conferenceParticipantId" IS NOT NULL))`);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_inconnectVoiceLeg_legacyKind"
      ON core."inconnectVoiceCallLeg" ("callId", kind)
      WHERE "inboundOfferId" IS NULL AND kind <> 'conference'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $migration$ BEGIN
      IF EXISTS (SELECT FROM core."inconnectVoiceCall" WHERE conference IS NOT NULL)
        OR EXISTS (SELECT FROM core."inconnectVoiceTransferReservation")
        OR EXISTS (SELECT FROM core."inconnectVoiceCallLeg" WHERE kind = 'conference')
      THEN RAISE EXCEPTION 'Voice conference history forbids schema reversal'; END IF;
    END; $migration$`);
    await queryRunner.query(
      `DROP TRIGGER "TRG_inconnectVoiceCheckTransferReservation" ON core."inconnectVoiceCall"`,
    );
    await queryRunner.query(
      `DROP FUNCTION core."inconnectVoiceCheckTransferReservation"()`,
    );
    await queryRunner.query(
      `DROP TABLE core."inconnectVoiceTransferReservation"`,
    );
    await queryRunner.query(
      `DROP INDEX core."IDX_inconnectVoiceCall_conferenceDue", core."IDX_inconnectVoiceCall_conferenceSid", core."IDX_inconnectVoiceLeg_legacyKind"`,
    );
    await queryRunner.query(`ALTER TABLE core."inconnectVoiceCallLeg"
      DROP CONSTRAINT "CHK_inconnectVoiceLeg_conference", DROP CONSTRAINT "inconnectVoiceCallLeg_kind_check",
      DROP CONSTRAINT "CHK_inconnectVoiceCallLeg_topology", DROP COLUMN "conferenceParticipantId",
      ADD CONSTRAINT "inconnectVoiceCallLeg_kind_check" CHECK (kind IN ('browser', 'destination', 'caller', 'browser-inbound')),
      ADD CONSTRAINT "CHK_inconnectVoiceCallLeg_topology" CHECK ((kind IN ('browser', 'caller')) = ("parentCallSid" IS NULL))`);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_inconnectVoiceLeg_legacyKind"
      ON core."inconnectVoiceCallLeg" ("callId", kind) WHERE "inboundOfferId" IS NULL`);
    await queryRunner.query(`ALTER TABLE core."inconnectVoiceCall"
      DROP CONSTRAINT "CHK_inconnectVoiceCall_conference", DROP CONSTRAINT "UQ_inconnectVoiceCall_workspace",
      DROP COLUMN conference, DROP COLUMN "conferenceDueAt"`);
  }
}
