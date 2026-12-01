import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type SlowInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/slow-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1795791600000, { type: 'slow' })
export class AddInconnectVoiceRecordingSlowInstanceCommand implements SlowInstanceCommand {
  async runDataMigration(): Promise<void> {}

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE core."inconnectVoiceRecordingPolicy" (
      "workspaceId" uuid PRIMARY KEY REFERENCES core.workspace(id) ON DELETE RESTRICT,
      revision bigint NOT NULL CHECK (revision > 0),
      inbound boolean NOT NULL DEFAULT false,
      outbound boolean NOT NULL DEFAULT false,
      notice text NOT NULL CHECK (length(notice) BETWEEN 1 AND 2000),
      "playbackMembers" uuid[] NOT NULL DEFAULT '{}',
      "downloadMembers" uuid[] NOT NULL DEFAULT '{}',
      "changedBy" uuid NOT NULL,
      "changedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      CHECK ("downloadMembers" <@ "playbackMembers")
    )`);
    await queryRunner.query(`CREATE TABLE core."inconnectVoiceRecording" (
      id uuid PRIMARY KEY,
      "workspaceId" uuid NOT NULL,
      "callId" uuid NOT NULL,
      "accountSid" text NOT NULL CHECK ("accountSid" ~ '^AC[0-9a-fA-F]{32}$'),
      "applicationSid" text NOT NULL CHECK ("applicationSid" ~ '^AP[0-9a-fA-F]{32}$'),
      "conferenceSid" text NOT NULL CHECK ("conferenceSid" ~ '^CF[0-9a-fA-F]{32}$'),
      "customerSid" text NOT NULL CHECK ("customerSid" ~ '^CA[0-9a-fA-F]{32}$'),
      "recordingSid" text CHECK ("recordingSid" ~ '^RE[0-9a-fA-F]{32}$'),
      epoch text NOT NULL,
      capture text NOT NULL CHECK (capture IN ('starting','recording','stopping','uncertain','processing','completed','absent')),
      ingestion text NOT NULL DEFAULT 'waiting' CHECK (ingestion IN ('waiting','pending','fetching','available','error')),
      "durationSeconds" integer CHECK ("durationSeconds" >= 0),
      "fileId" uuid,
      size bigint CHECK (size > 0),
      sha256 text CHECK (sha256 ~ '^[a-f0-9]{64}$'),
      "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      "completedAt" timestamptz,
      "stopTransferId" uuid,
      "nextAttemptAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      attempts integer NOT NULL DEFAULT 0,
      lease uuid,
      "leaseUntil" timestamptz,
      error text,
      UNIQUE ("workspaceId", "callId", epoch),
      UNIQUE ("accountSid", "recordingSid"),
      UNIQUE ("fileId"),
      FOREIGN KEY ("callId", "workspaceId") REFERENCES core."inconnectVoiceCall"(id, "workspaceId"),
      FOREIGN KEY ("fileId", "workspaceId") REFERENCES core.file(id, "workspaceId"),
      CHECK (ingestion <> 'available' OR (capture = 'completed' AND "fileId" IS NOT NULL AND size IS NOT NULL AND sha256 IS NOT NULL)),
      CHECK ((lease IS NULL) = ("leaseUntil" IS NULL))
    )`);
    await queryRunner.query(`CREATE INDEX "IDX_inconnectVoiceRecording_due" ON core."inconnectVoiceRecording"
      ("workspaceId", "accountSid", "applicationSid", "nextAttemptAt", id)
      WHERE capture IN ('starting','stopping','uncertain','processing','recording') OR ingestion IN ('pending','fetching')`);
    await queryRunner.query(`CREATE TABLE core."inconnectVoiceRecordingEvent" (
      "segmentId" uuid NOT NULL REFERENCES core."inconnectVoiceRecording"(id),
      status text NOT NULL CHECK (status IN ('in-progress','completed','absent')),
      "recordingSid" text NOT NULL CHECK ("recordingSid" ~ '^RE[0-9a-fA-F]{32}$'),
      "durationSeconds" integer CHECK ("durationSeconds" >= 0),
      "receivedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
      PRIMARY KEY ("segmentId", status)
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $migration$ BEGIN
      IF EXISTS (SELECT FROM core."inconnectVoiceRecording")
        OR EXISTS (SELECT FROM core."inconnectVoiceRecordingPolicy")
      THEN RAISE EXCEPTION 'Voice recording history or policy forbids schema reversal'; END IF;
    END $migration$`);
    await queryRunner.query('DROP TABLE core."inconnectVoiceRecordingEvent"');
    await queryRunner.query('DROP TABLE core."inconnectVoiceRecording"');
    await queryRunner.query('DROP TABLE core."inconnectVoiceRecordingPolicy"');
  }
}
