import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

const evidence = 'core."inconnectMessagingFinancialEvidence"';
const outbox = 'core."inconnectMessagingOutboxEvent"';
const capture = 'core."captureInconnectMessagingCostIntent"';
const trigger = 'inconnect_cost_after_qualification';

function replaceQualificationTrigger(technicalOriginAvailable: boolean) {
  // Preserve the existing activation gate while excluding evidence committed with its estimate.
  const technicalGuard = technicalOriginAvailable
    ? ' AND NEW."automaticOutboxEventId" IS NULL'
    : '';

  return `
    DO $$
    DECLARE
      previous_mode "char";
    BEGIN
      SELECT tgenabled INTO STRICT previous_mode FROM pg_catalog.pg_trigger
      WHERE tgrelid='${evidence}'::regclass AND tgname='${trigger}'
        AND tgfoid='${capture}()'::regprocedure AND NOT tgisinternal;

      CREATE OR REPLACE TRIGGER ${trigger} AFTER INSERT ON ${evidence}
        FOR EACH ROW WHEN (NEW.kind='QUALIFICATION' AND NEW."messageId" IS NOT NULL${technicalGuard})
        EXECUTE FUNCTION ${capture}('QUALIFICATION');

      CASE previous_mode
        WHEN 'O' THEN ALTER TABLE ${evidence} ENABLE TRIGGER ${trigger};
        WHEN 'D' THEN ALTER TABLE ${evidence} DISABLE TRIGGER ${trigger};
        WHEN 'R' THEN ALTER TABLE ${evidence} ENABLE REPLICA TRIGGER ${trigger};
        WHEN 'A' THEN ALTER TABLE ${evidence} ENABLE ALWAYS TRIGGER ${trigger};
      END CASE;
    END; $$;
  `;
}

@RegisteredInstanceCommand('2.32.0', 1797523200000)
export class AddInconnectAutomaticQualificationOriginFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE ${evidence}
        ALTER COLUMN "recordedByWorkspaceMemberId" DROP NOT NULL,
        ADD COLUMN "automaticOutboxEventId" uuid,
        ADD CONSTRAINT "FK_IM_FIN_EVIDENCE_COST_ORIGIN"
          FOREIGN KEY ("automaticOutboxEventId","workspaceId","messageId")
          REFERENCES ${outbox}(id,"workspaceId","aggregateId"),
        ADD CONSTRAINT "CHK_IM_FIN_EVIDENCE_COST_ORIGIN" CHECK (
          CASE WHEN "automaticOutboxEventId" IS NULL THEN "recordedByWorkspaceMemberId" IS NOT NULL
          ELSE "recordedByWorkspaceMemberId" IS NULL AND "messageId" IS NOT NULL AND "supersedesId" IS NULL
            AND kind='QUALIFICATION' AND component='META_DIRECT'
            AND (payload->>'classification'='BILLABLE'
              AND payload->'scope'->>'direction'='OUTBOUND'
              AND payload->'scope'->>'category' IN ('marketing','service')
              AND payload->'scope'->>'volumeTier'='NOT_APPLICABLE'
              AND payload->'source'->>'kind'='PROVIDER_EXPORT'
              AND payload->'source'->>'item' LIKE 'meta-delivery/%') IS TRUE
          END
        );
      ${replaceQualificationTrigger(true)}
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ${evidence} IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM ${evidence} WHERE "automaticOutboxEventId" IS NOT NULL) THEN
          RAISE EXCEPTION 'Preserve Messaging financial evidence; roll back code only';
        END IF;
      END; $$;
      ${replaceQualificationTrigger(false)}
      ALTER TABLE ${evidence}
        DROP CONSTRAINT "FK_IM_FIN_EVIDENCE_COST_ORIGIN",
        DROP CONSTRAINT "CHK_IM_FIN_EVIDENCE_COST_ORIGIN",
        DROP COLUMN "automaticOutboxEventId",
        ALTER COLUMN "recordedByWorkspaceMemberId" SET NOT NULL;
    `);
  }
}
