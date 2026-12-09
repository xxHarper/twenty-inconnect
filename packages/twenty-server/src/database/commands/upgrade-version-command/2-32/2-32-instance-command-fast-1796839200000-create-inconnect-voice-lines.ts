import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796839200000)
export class CreateInconnectVoiceLinesFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE core."inconnectVoiceConnection" (
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id),
        "connectionKey" text NOT NULL CHECK ("connectionKey" ~ '^[a-z][a-z0-9-]{0,39}$'),
        "provider" text NOT NULL DEFAULT 'twilio' CHECK ("provider" = 'twilio'),
        "accountSid" text NOT NULL CHECK ("accountSid" ~ '^AC[0-9a-f]{32}$'),
        "applicationSid" text NOT NULL CHECK ("applicationSid" ~ '^AP[0-9a-f]{32}$'),
        PRIMARY KEY ("workspaceId", "connectionKey"),
        UNIQUE ("accountSid", "applicationSid"),
        UNIQUE ("workspaceId", "connectionKey", "accountSid", "applicationSid")
      )
    `);
    await runner.query(`
      CREATE TABLE core."inconnectVoiceLine" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL,
        "channelId" uuid NOT NULL,
        "connectionKey" text NOT NULL,
        "accountSid" text NOT NULL,
        "applicationSid" text NOT NULL,
        name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
        number text NOT NULL CHECK (number ~ '^\\+[1-9][0-9]{1,14}$'),
        "isActive" boolean NOT NULL DEFAULT false,
        inbound boolean NOT NULL DEFAULT false,
        outbound boolean NOT NULL DEFAULT false,
        revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "updatedByWorkspaceMemberId" uuid NOT NULL,
        UNIQUE ("accountSid", number),
        UNIQUE (id, "workspaceId", "channelId", "connectionKey", "accountSid", "applicationSid", number),
        FOREIGN KEY ("channelId", "workspaceId")
          REFERENCES core."inconnectCommunicationChannel"(id, "workspaceId"),
        FOREIGN KEY ("workspaceId", "connectionKey", "accountSid", "applicationSid")
          REFERENCES core."inconnectVoiceConnection"("workspaceId", "connectionKey", "accountSid", "applicationSid")
      )
    `);
    await runner.query(`
      CREATE INDEX "IDX_inconnect_voice_line_channel" ON core."inconnectVoiceLine" ("workspaceId", "channelId");
      ALTER TABLE core."inconnectVoiceCall"
        ADD COLUMN "lineId" uuid,
        ADD COLUMN "channelId" uuid,
        ADD COLUMN "connectionKey" text,
        ADD COLUMN "lineNumber" text,
        ADD CONSTRAINT "CHK_inconnect_voice_line_attribution" CHECK (
          ("lineId" IS NULL AND "channelId" IS NULL AND "connectionKey" IS NULL AND "lineNumber" IS NULL)
          OR
          ("lineId" IS NOT NULL AND "channelId" IS NOT NULL AND "connectionKey" IS NOT NULL AND "lineNumber" IS NOT NULL
            AND "lineNumber" = CASE WHEN direction = 'inbound' THEN destination ELSE "callerId" END)
        ) NOT VALID,
        ADD CONSTRAINT "FK_inconnect_voice_call_line" FOREIGN KEY
          ("lineId", "workspaceId", "channelId", "connectionKey", "accountSid", "applicationSid", "lineNumber")
          REFERENCES core."inconnectVoiceLine"
          (id, "workspaceId", "channelId", "connectionKey", "accountSid", "applicationSid", number) NOT VALID
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE core."inconnectVoiceCall", core."inconnectVoiceLine", core."inconnectVoiceConnection" IN ACCESS EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM core."inconnectVoiceLine")
          OR EXISTS (SELECT 1 FROM core."inconnectVoiceConnection")
          OR EXISTS (SELECT 1 FROM core."inconnectVoiceCall" WHERE "lineId" IS NOT NULL) THEN
          RAISE EXCEPTION 'Cannot revert populated CC-02 configuration or call attribution';
        END IF;
      END $$;
      ALTER TABLE core."inconnectVoiceCall"
        DROP CONSTRAINT "FK_inconnect_voice_call_line", DROP CONSTRAINT "CHK_inconnect_voice_line_attribution",
        DROP COLUMN "lineNumber", DROP COLUMN "connectionKey", DROP COLUMN "channelId", DROP COLUMN "lineId";
      DROP TABLE core."inconnectVoiceLine";
      DROP TABLE core."inconnectVoiceConnection"
    `);
  }
}
