import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796324400000)
export class AddCommercialActivityWidgetTypeFastInstanceCommand implements FastInstanceCommand {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "core"."pageLayoutWidget_type_enum" ADD VALUE IF NOT EXISTS 'COMMERCIAL_ACTIVITY'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Recreating the enum would rewrite layout rows. Preserve the additive value.
    const [configured] = await queryRunner.query(
      `SELECT 1 FROM "core"."pageLayoutWidget" WHERE "type" = 'COMMERCIAL_ACTIVITY' LIMIT 1`,
    );

    if (configured) {
      throw new Error('Remove Commercial Activity widgets before rolling back CP-05.');
    }
  }
}
