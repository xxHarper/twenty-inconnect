import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

const connection = 'core."inconnectMessagingProviderConnection"';
const application = 'core."inconnectMessagingMetaApplication"';
const twilioIdentity = `provider = 'TWILIO' AND "externalAccountIdentifier" IS NOT NULL
  AND "externalAccountIdentifier" ~ '^AC[0-9a-fA-F]{32}$'`;

const associatedSenderCheck = (identity: string) => `
  CASE WHEN "communicationChannelId" IS NULL THEN
    NOT ("channelActive" OR "channelInbound" OR "channelOutbound" OR "channelVerified" OR "channelLegacyEligible")
  ELSE channel = 'WHATSAPP' AND (${identity}) AND "normalizedSenderAddress" ~ '^\\+[1-9][0-9]{1,14}$' END
`;

@RegisteredInstanceCommand('2.32.0', 1797274800000)
export class AddInconnectMessagingMetaFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE ${application} (
        "appId" text PRIMARY KEY CHECK ("appId" ~ '^[1-9][0-9]{0,39}$'),
        "workspaceId" uuid NOT NULL REFERENCES core.workspace(id) ON DELETE CASCADE,
        "routingKey" uuid NOT NULL UNIQUE,
        "graphVersion" text NOT NULL CHECK ("graphVersion" IN ('v24.0', 'v25.0')),
        "encryptedCredentials" text NOT NULL CHECK ("encryptedCredentials" LIKE 'enc:v2:%'),
        revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
        UNIQUE ("appId", "workspaceId")
      );

      ALTER TABLE ${connection}
        ADD COLUMN "metaAppId" text,
        ADD CONSTRAINT "FK_IM_META_APP" FOREIGN KEY ("metaAppId", "workspaceId")
          REFERENCES ${application}("appId", "workspaceId"),
        ADD CONSTRAINT "CHK_IM_META_BINDING" CHECK (
          CASE WHEN provider = 'META' AND channel = 'WHATSAPP' THEN
            "metaAppId" IS NOT NULL AND "communicationChannelId" IS NOT NULL AND NOT "channelLegacyEligible"
            AND "encryptedCredentials" IS NULL AND "credentialsVersion" IS NULL
          ELSE "metaAppId" IS NULL END
        ),
        DROP CONSTRAINT "CHK_IM_CC_SENDER",
        ADD CONSTRAINT "CHK_IM_CC_SENDER" CHECK (${associatedSenderCheck(`
          (${twilioIdentity}) OR
          (provider = 'META' AND "externalAccountIdentifier" IS NOT NULL
            AND "externalAccountIdentifier" ~ '^[1-9][0-9]{0,39}$'
            AND "providerSenderOrServiceIdentifier" IS NOT NULL
            AND "providerSenderOrServiceIdentifier" ~ '^[1-9][0-9]{0,39}$')
        `)});

      CREATE UNIQUE INDEX "IDX_IM_META_PHONE"
        ON ${connection} ("providerSenderOrServiceIdentifier")
        WHERE provider = 'META' AND channel = 'WHATSAPP';

      CREATE FUNCTION core."protectInconnectMessagingMetaBinding"() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $$
      BEGIN
        IF NEW."metaAppId" IS DISTINCT FROM OLD."metaAppId" THEN
          RAISE EXCEPTION 'Messaging app binding is immutable';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER "TRG_IM_META_BINDING" BEFORE UPDATE OF "metaAppId"
        ON ${connection} FOR EACH ROW EXECUTE FUNCTION core."protectInconnectMessagingMetaBinding"();
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ${connection}, ${application} IN ACCESS EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM ${connection} WHERE provider = 'META' AND channel = 'WHATSAPP')
          OR EXISTS (SELECT 1 FROM ${application}) THEN
          RAISE EXCEPTION 'Preserve configured Messaging Meta applications and senders';
        END IF;
      END;
      $$;
      DROP TRIGGER "TRG_IM_META_BINDING" ON ${connection};
      DROP FUNCTION core."protectInconnectMessagingMetaBinding"();
      DROP INDEX core."IDX_IM_META_PHONE";
      ALTER TABLE ${connection}
        DROP CONSTRAINT "FK_IM_META_APP",
        DROP CONSTRAINT "CHK_IM_META_BINDING",
        DROP CONSTRAINT "CHK_IM_CC_SENDER",
        DROP COLUMN "metaAppId",
        ADD CONSTRAINT "CHK_IM_CC_SENDER" CHECK (${associatedSenderCheck(twilioIdentity)});
      DROP TABLE ${application};
    `);
  }
}
