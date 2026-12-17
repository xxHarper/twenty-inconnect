import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

const outbox = 'core."inconnectMessagingOutboxEvent"';
const estimate = 'core."inconnectMessagingCostEstimate"';
const message = 'core."inconnectMessagingMessage"';
const receipt = 'core."inconnectMessagingWebhookReceipt"';
const evidence = 'core."inconnectMessagingFinancialEvidence"';
const capture = 'core."captureInconnectMessagingCostIntent"';

@RegisteredInstanceCommand('2.32.0', 1797462000000)
export class AddInconnectMessagingAutomaticCostsFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE ${outbox}
        DROP CONSTRAINT "CHK_INCONNECT_MSG_OUTBOX_STATE",
        ADD CONSTRAINT "UQ_IM_COST_OUTBOX_MESSAGE" UNIQUE (id,"workspaceId","aggregateId"),
        ADD CONSTRAINT "CHK_INCONNECT_MSG_OUTBOX_STATE" CHECK (
          CASE WHEN "eventType"='MESSAGE_COST_ESTIMATION_REQUESTED' THEN
            "aggregateType"='MESSAGE' AND "processingState" IN ('COST_PENDING','COST_PROCESSING','COST_PROCESSED','COST_FAILED')
          ELSE "processingState" IN ('PENDING','PROCESSING','PUBLISHED','FAILED') END
        );
      ALTER TABLE ${estimate}
        ALTER COLUMN "recordedByWorkspaceMemberId" DROP NOT NULL,
        ADD COLUMN "automaticOutboxEventId" uuid,
        ADD CONSTRAINT "FK_IM_COST_ESTIMATE_ORIGIN"
          FOREIGN KEY ("automaticOutboxEventId","workspaceId","messageId")
          REFERENCES ${outbox}(id,"workspaceId","aggregateId"),
        ADD CONSTRAINT "CHK_IM_COST_ESTIMATE_ORIGIN" CHECK (
          ("recordedByWorkspaceMemberId" IS NULL) <> ("automaticOutboxEventId" IS NULL)
        );
      CREATE INDEX "IDX_IM_COST_OUTBOX_DUE" ON ${outbox} ("availableAt",id)
        WHERE "eventType"='MESSAGE_COST_ESTIMATION_REQUESTED' AND "processingState" IN ('COST_PENDING','COST_PROCESSING');

      CREATE FUNCTION ${capture}() RETURNS trigger
        LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
      DECLARE
        source text := TG_ARGV[0];
        target_message uuid;
        target_connection uuid;
      BEGIN
        CASE source
          WHEN 'MESSAGE' THEN
            SELECT NEW.id, connection.id INTO target_message, target_connection
            FROM core."inconnectMessagingProviderConnection" connection
            WHERE connection.id=NEW."providerConnectionId" AND connection."workspaceId"=NEW."workspaceId"
              AND connection.channel='WHATSAPP' AND connection.provider IN ('META','TWILIO');
          WHEN 'META_RECEIPT' THEN
            SELECT message.id, connection.id INTO target_message, target_connection
            FROM core."inconnectMessagingProviderStatusEvent" event
            JOIN ${message} message ON message.id=event."messageId" AND message."workspaceId"=event."workspaceId"
            JOIN core."inconnectMessagingProviderConnection" connection
              ON connection.id=message."providerConnectionId" AND connection."workspaceId"=message."workspaceId"
              AND connection.channel='WHATSAPP' AND connection.provider='META'
            WHERE event."webhookReceiptId"=NEW.id AND message."workspaceId"=NEW."workspaceId"
              AND message."providerConnectionId"=NEW."providerConnectionId" AND message.direction='OUTBOUND'
              AND message."providerMessageId"=NEW."normalizedMetadata"->>'providerMessageId'
              AND NEW."normalizedMetadata"->'providerMetadata'->>'provider'='META'
              AND NEW."normalizedMetadata"->>'idempotencyKey'=NEW."idempotencyKey"
              AND event."providerEventKey"=split_part(NEW."idempotencyKey", ':pricing:', 1);
          WHEN 'QUALIFICATION' THEN
            target_message := NEW."messageId";
            target_connection := NEW."providerConnectionId";
        END CASE;

        IF target_message IS NOT NULL AND target_connection IS NOT NULL THEN
          INSERT INTO ${outbox} ("workspaceId","aggregateType","aggregateId","eventType",
            "immutablePayload","deduplicationKey","availableAt","processingState")
          VALUES (NEW."workspaceId",'MESSAGE',target_message,'MESSAGE_COST_ESTIMATION_REQUESTED',
            jsonb_build_object('connectionId',target_connection,'source',source,'sourceId',NEW.id),
            concat('inconnect-messaging:cost:',NEW."workspaceId",':',source,':',NEW.id),
            statement_timestamp(),'COST_PENDING')
          ON CONFLICT ("deduplicationKey") DO NOTHING;
        END IF;
        RETURN NULL;
      END;
      $$;

      CREATE TRIGGER inconnect_cost_after_message AFTER INSERT ON ${message}
        FOR EACH ROW EXECUTE FUNCTION ${capture}('MESSAGE');
      CREATE TRIGGER inconnect_cost_after_priced_receipt AFTER UPDATE OF "processingState" ON ${receipt}
        FOR EACH ROW WHEN (OLD."processingState" IS DISTINCT FROM NEW."processingState"
          AND NEW."processingState"='PROCESSED' AND NEW."eventKind"='STATUS_CALLBACK'
          AND NEW."normalizedMetadata" ? 'pricing')
        EXECUTE FUNCTION ${capture}('META_RECEIPT');
      CREATE TRIGGER inconnect_cost_after_qualification AFTER INSERT ON ${evidence}
        FOR EACH ROW WHEN (NEW.kind='QUALIFICATION' AND NEW."messageId" IS NOT NULL)
        EXECUTE FUNCTION ${capture}('QUALIFICATION');

      ALTER TABLE ${message} DISABLE TRIGGER inconnect_cost_after_message;
      ALTER TABLE ${receipt} DISABLE TRIGGER inconnect_cost_after_priced_receipt;
      ALTER TABLE ${evidence} DISABLE TRIGGER inconnect_cost_after_qualification;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TRIGGER inconnect_cost_after_qualification ON ${evidence};
      DROP TRIGGER inconnect_cost_after_priced_receipt ON ${receipt};
      DROP TRIGGER inconnect_cost_after_message ON ${message};
      LOCK TABLE ${outbox}, ${estimate} IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM ${outbox} WHERE "eventType"='MESSAGE_COST_ESTIMATION_REQUESTED')
          OR EXISTS (SELECT 1 FROM ${estimate} WHERE "automaticOutboxEventId" IS NOT NULL) THEN
          RAISE EXCEPTION 'Preserve Messaging cost intents and estimates; roll back code only';
        END IF;
      END; $$;
      ALTER TABLE ${estimate}
        DROP CONSTRAINT "FK_IM_COST_ESTIMATE_ORIGIN",
        DROP CONSTRAINT "CHK_IM_COST_ESTIMATE_ORIGIN",
        DROP COLUMN "automaticOutboxEventId",
        ALTER COLUMN "recordedByWorkspaceMemberId" SET NOT NULL;
      ALTER TABLE ${outbox}
        DROP CONSTRAINT "UQ_IM_COST_OUTBOX_MESSAGE",
        DROP CONSTRAINT "CHK_INCONNECT_MSG_OUTBOX_STATE",
        ADD CONSTRAINT "CHK_INCONNECT_MSG_OUTBOX_STATE"
          CHECK ("processingState" IN ('PENDING','PROCESSING','PUBLISHED','FAILED'));
      DROP INDEX core."IDX_IM_COST_OUTBOX_DUE";
      DROP FUNCTION ${capture}();
    `);
  }
}
