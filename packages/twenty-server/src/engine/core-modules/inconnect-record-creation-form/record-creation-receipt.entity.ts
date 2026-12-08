import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({
  name: 'inconnectRecordCreationReceipt',
  schema: 'core',
  synchronize: false,
})
export class RecordCreationReceiptEntity {
  @PrimaryColumn('uuid') workspaceId: string;
  @PrimaryColumn('uuid') objectMetadataId: string;
  @PrimaryColumn('uuid') actorId: string;
  @PrimaryColumn('uuid') attemptId: string;
  @Column('char', { length: 64 }) requestHash: string;
  @Column('uuid') recordId: string;
}
