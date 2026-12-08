import { Column, Entity, PrimaryColumn } from 'typeorm';

import { type CommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';

@Entity({
  name: 'inconnectCommercialProcess',
  schema: 'core',
  synchronize: false,
})
export class CommercialProcessEntity {
  @PrimaryColumn('uuid') workspaceId: string;
  @PrimaryColumn('uuid') objectMetadataId: string;
  @Column('bigint') revision: string;
  @Column('jsonb', { nullable: true })
  definition: CommercialProcessDefinition | null;
}
