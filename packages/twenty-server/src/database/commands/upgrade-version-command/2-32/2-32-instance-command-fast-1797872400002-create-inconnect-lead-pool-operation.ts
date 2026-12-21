import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1797872400002)
export class CreateInconnectLeadPoolOperationFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    // Install the previously reviewed manual distributor storage contract.
    await runner.query(`
      CREATE TABLE "core"."inconnectLeadPoolOperation" (
        "id" uuid PRIMARY KEY,
        "workspaceId" uuid NOT NULL REFERENCES "core"."workspace" ("id") ON DELETE RESTRICT,
        "actorUserId" uuid NOT NULL REFERENCES "core"."user" ("id") ON DELETE RESTRICT,
        "actorWorkspaceMemberId" uuid NOT NULL,
        "intentionId" uuid NOT NULL,
        "requestHash" text NOT NULL CHECK (length("requestHash") = 64),
        "state" jsonb NOT NULL CHECK (jsonb_typeof("state") = 'object'),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        UNIQUE ("workspaceId", "actorUserId", "intentionId")
      );
      CREATE INDEX "IDX_inconnectLeadPoolOperation_actor"
        ON "core"."inconnectLeadPoolOperation" ("workspaceId", "actorUserId", "createdAt");
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE "core"."inconnectLeadPoolOperation" IN ACCESS EXCLUSIVE MODE;
      DO $body$ BEGIN
        IF EXISTS (SELECT FROM "core"."inconnectLeadPoolOperation") THEN
          RAISE EXCEPTION 'Lead distributor operation history exists';
        END IF;
      END $body$;
      DROP TABLE "core"."inconnectLeadPoolOperation";
    `);
  }
}
