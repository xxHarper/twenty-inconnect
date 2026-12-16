import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796842800000)
export class AddInconnectMessagingChannelsFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE core."inconnectMessagingChannelActivation" (
        "workspaceId" uuid PRIMARY KEY REFERENCES core.workspace(id) ON DELETE CASCADE,
        "activatedAt" timestamptz NOT NULL DEFAULT now(),
        "activatedByWorkspaceMemberId" uuid NOT NULL
      );
      ALTER TABLE core."inconnectMessagingProviderConnection"
        ADD COLUMN "communicationChannelId" uuid,
        ADD COLUMN "channelLegacyEligible" boolean NOT NULL DEFAULT false,
        ADD COLUMN "channelActive" boolean NOT NULL DEFAULT false,
        ADD COLUMN "channelInbound" boolean NOT NULL DEFAULT false,
        ADD COLUMN "channelOutbound" boolean NOT NULL DEFAULT false,
        ADD COLUMN "channelVerified" boolean NOT NULL DEFAULT false,
        ADD COLUMN "channelRevision" bigint NOT NULL DEFAULT 1 CHECK ("channelRevision" > 0),
        ADD CONSTRAINT "FK_IM_CC_CHANNEL" FOREIGN KEY ("communicationChannelId", "workspaceId")
          REFERENCES core."inconnectCommunicationChannel"(id, "workspaceId"),
        ADD CONSTRAINT "CHK_IM_CC_SENDER" CHECK (
          CASE WHEN "communicationChannelId" IS NULL THEN
            NOT ("channelActive" OR "channelInbound" OR "channelOutbound" OR "channelVerified" OR "channelLegacyEligible")
          ELSE
            provider = 'TWILIO' AND channel = 'WHATSAPP'
            AND "externalAccountIdentifier" IS NOT NULL AND "externalAccountIdentifier" ~ '^AC[0-9a-fA-F]{32}$'
            AND "normalizedSenderAddress" ~ '^\\+[1-9][0-9]{1,14}$'
          END
        );
      CREATE UNIQUE INDEX "IDX_IM_CC_ACCOUNT_NUMBER"
        ON core."inconnectMessagingProviderConnection" (lower("externalAccountIdentifier"), "normalizedSenderAddress")
        WHERE "communicationChannelId" IS NOT NULL;
      CREATE INDEX "IDX_IM_CC_WORKSPACE_CHANNEL"
        ON core."inconnectMessagingProviderConnection" ("workspaceId", "communicationChannelId")
        WHERE "communicationChannelId" IS NOT NULL;
      ALTER TABLE core."inconnectMessagingMessage"
        ADD COLUMN "senderWorkspaceMemberId" uuid,
        ADD CONSTRAINT "CHK_IM_CC_OUTBOUND_ACTOR" CHECK (
          "senderWorkspaceMemberId" IS NULL OR direction = 'OUTBOUND'
        );
      ALTER TABLE core."inconnectMessagingOutboundUpload"
        ADD COLUMN "conversationId" uuid,
        ADD CONSTRAINT "FK_IM_CC_UPLOAD_CONVERSATION" FOREIGN KEY ("conversationId", "workspaceId")
          REFERENCES core."inconnectMessagingConversation"(id, "workspaceId");
      CREATE INDEX "IDX_IM_CC_UPLOAD_CONVERSATION"
        ON core."inconnectMessagingOutboundUpload" ("conversationId", "workspaceId")
        WHERE "conversationId" IS NOT NULL;
    `);
    await runner.query(`
      CREATE FUNCTION core."protectInconnectMessagingSenderIdentity"() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $$
      BEGIN
        IF OLD."communicationChannelId" IS NOT NULL AND
          ROW(NEW."communicationChannelId", NEW."channelLegacyEligible", NEW."workspaceId",
              NEW.provider, NEW.channel, NEW."externalAccountIdentifier",
              NEW."normalizedSenderAddress", NEW."providerSenderOrServiceIdentifier", NEW."inboundRoutingKey")
          IS DISTINCT FROM
          ROW(OLD."communicationChannelId", OLD."channelLegacyEligible", OLD."workspaceId",
              OLD.provider, OLD.channel, OLD."externalAccountIdentifier",
              OLD."normalizedSenderAddress", OLD."providerSenderOrServiceIdentifier", OLD."inboundRoutingKey")
        THEN
          RAISE EXCEPTION 'Messaging sender identity is immutable' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END
      $$;
      CREATE TRIGGER "TRG_IM_CC_SENDER_IDENTITY"
        BEFORE UPDATE ON core."inconnectMessagingProviderConnection"
        FOR EACH ROW EXECUTE FUNCTION core."protectInconnectMessagingSenderIdentity"();
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE core."inconnectMessagingProviderConnection", core."inconnectMessagingChannelActivation",
        core."inconnectMessagingOutboundUpload", core."inconnectMessagingMessage" IN ACCESS EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM core."inconnectMessagingProviderConnection" WHERE "communicationChannelId" IS NOT NULL)
          OR EXISTS (SELECT 1 FROM core."inconnectMessagingChannelActivation")
          OR EXISTS (SELECT 1 FROM core."inconnectMessagingOutboundUpload" WHERE "conversationId" IS NOT NULL)
          OR EXISTS (SELECT 1 FROM core."inconnectMessagingMessage" WHERE "senderWorkspaceMemberId" IS NOT NULL)
        THEN
          RAISE EXCEPTION 'Cannot revert populated CC-03 configuration or upload attribution';
        END IF;
      END
      $$;
      DROP TRIGGER "TRG_IM_CC_SENDER_IDENTITY" ON core."inconnectMessagingProviderConnection";
      DROP FUNCTION core."protectInconnectMessagingSenderIdentity"();
      ALTER TABLE core."inconnectMessagingOutboundUpload" DROP COLUMN "conversationId";
      ALTER TABLE core."inconnectMessagingMessage" DROP COLUMN "senderWorkspaceMemberId";
      ALTER TABLE core."inconnectMessagingProviderConnection"
        DROP COLUMN "communicationChannelId", DROP COLUMN "channelLegacyEligible",
        DROP COLUMN "channelActive", DROP COLUMN "channelInbound", DROP COLUMN "channelOutbound",
        DROP COLUMN "channelVerified", DROP COLUMN "channelRevision";
      DROP TABLE core."inconnectMessagingChannelActivation";
    `);
  }
}
