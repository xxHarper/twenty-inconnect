import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796752800000)
export class CreateInconnectCommunicationChannelsFastInstanceCommand
  implements FastInstanceCommand
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectCommunicationChannel" (
        "id" uuid CONSTRAINT "PK_inconnect_cc" PRIMARY KEY DEFAULT uuid_generate_v4(),
        "workspaceId" uuid NOT NULL CONSTRAINT "FK_inconnect_cc_workspace"
          REFERENCES "core"."workspace" ("id") ON DELETE CASCADE,
        "name" text NOT NULL,
        "normalizedName" text GENERATED ALWAYS AS (lower(btrim("name"))) STORED,
        "description" text,
        "isActive" boolean NOT NULL DEFAULT false,
        "revision" bigint NOT NULL DEFAULT 1,
        "createdByWorkspaceMemberId" uuid NOT NULL,
        "updatedByWorkspaceMemberId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_inconnect_cc_id_workspace" UNIQUE ("id", "workspaceId"),
        CONSTRAINT "UQ_inconnect_cc_workspace_name" UNIQUE ("workspaceId", "normalizedName"),
        CONSTRAINT "CHK_inconnect_cc_name" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
        CONSTRAINT "CHK_inconnect_cc_description" CHECK (char_length("description") <= 1000),
        CONSTRAINT "CHK_inconnect_cc_revision" CHECK ("revision" > 0)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectCommunicationChannelTeam" (
        "channelId" uuid NOT NULL,
        "workspaceId" uuid NOT NULL,
        "teamId" uuid NOT NULL,
        CONSTRAINT "PK_inconnect_cc_team" PRIMARY KEY ("channelId", "workspaceId", "teamId"),
        CONSTRAINT "FK_inconnect_cc_team_channel" FOREIGN KEY ("channelId", "workspaceId")
          REFERENCES "core"."inconnectCommunicationChannel" ("id", "workspaceId") ON DELETE CASCADE,
        CONSTRAINT "FK_inconnect_cc_team_team" FOREIGN KEY ("teamId", "workspaceId")
          REFERENCES "core"."inconnectCommercialTeam" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectCommunicationChannelMember" (
        "channelId" uuid NOT NULL,
        "workspaceId" uuid NOT NULL,
        "workspaceMemberId" uuid NOT NULL,
        CONSTRAINT "PK_inconnect_cc_member" PRIMARY KEY ("channelId", "workspaceId", "workspaceMemberId"),
        CONSTRAINT "FK_inconnect_cc_member_channel" FOREIGN KEY ("channelId", "workspaceId")
          REFERENCES "core"."inconnectCommunicationChannel" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_inconnect_cc_team_workspace"
      ON "core"."inconnectCommunicationChannelTeam" ("workspaceId", "teamId")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_inconnect_cc_member_workspace"
      ON "core"."inconnectCommunicationChannelMember" ("workspaceId", "workspaceMemberId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Reverting populated configuration requires a separate preservation decision.
    await queryRunner.query(`
      LOCK TABLE "core"."inconnectCommunicationChannel",
        "core"."inconnectCommunicationChannelTeam",
        "core"."inconnectCommunicationChannelMember" IN ACCESS EXCLUSIVE MODE
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "core"."inconnectCommunicationChannel") THEN
          RAISE EXCEPTION 'Cannot revert populated Communication Channels configuration';
        END IF;
      END $$;
    `);
    await queryRunner.query('DROP TABLE "core"."inconnectCommunicationChannelMember"');
    await queryRunner.query('DROP TABLE "core"."inconnectCommunicationChannelTeam"');
    await queryRunner.query('DROP TABLE "core"."inconnectCommunicationChannel"');
  }
}
