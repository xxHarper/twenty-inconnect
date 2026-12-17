import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1797519600000)
export class AddInconnectMetaBillingEvidenceFastInstanceCommand implements FastInstanceCommand {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE core."inconnectMessagingProviderConnection"
        ADD COLUMN "metaBillingEvidence" jsonb,
        ADD CONSTRAINT "CHK_IM_META_BILLING_EVIDENCE"
          CHECK ("metaBillingEvidence" IS NULL OR (
            provider='META' AND channel='WHATSAPP' AND
            jsonb_typeof("metaBillingEvidence")='object'
          ));
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE core."inconnectMessagingProviderConnection"
        DROP CONSTRAINT "CHK_IM_META_BILLING_EVIDENCE",
        DROP COLUMN "metaBillingEvidence";
    `);
  }
}
