import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.32.0', 1796331600000)
export class CreateInconnectRecordCreationFormsFastInstanceCommand implements FastInstanceCommand {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "core"."inconnectRecordCreationForm" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "revision" bigint NOT NULL CHECK ("revision" > 0),
        "enabled" boolean NOT NULL,
        "fieldIds" uuid[] NOT NULL CHECK (cardinality("fieldIds") <= 100),
        PRIMARY KEY ("workspaceId", "objectMetadataId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "core"."inconnectRecordCreationReceipt" (
        "workspaceId" uuid NOT NULL,
        "objectMetadataId" uuid NOT NULL,
        "actorId" uuid NOT NULL,
        "attemptId" uuid NOT NULL,
        "requestHash" char(64) NOT NULL,
        "recordId" uuid NOT NULL,
        PRIMARY KEY ("workspaceId", "objectMetadataId", "actorId", "attemptId"),
        FOREIGN KEY ("objectMetadataId", "workspaceId")
          REFERENCES "core"."objectMetadata" ("id", "workspaceId") ON DELETE CASCADE
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE "core"."inconnectRecordCreationReceipt"',
    );
    await queryRunner.query('DROP TABLE "core"."inconnectRecordCreationForm"');
  }
}
