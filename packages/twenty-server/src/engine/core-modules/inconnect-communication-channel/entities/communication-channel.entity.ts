import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  type Relation,
  Unique,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';

@Entity({ name: 'inconnectCommunicationChannel', schema: 'core' })
@Unique('UQ_inconnect_cc_id_workspace', ['id', 'workspaceId'])
@Unique('UQ_inconnect_cc_workspace_name', ['workspaceId', 'normalizedName'])
@Check('CHK_inconnect_cc_name', 'char_length(btrim("name")) BETWEEN 1 AND 100')
@Check('CHK_inconnect_cc_description', 'char_length("description") <= 1000')
@Check('CHK_inconnect_cc_revision', '"revision" > 0')
export class CommunicationChannelEntity {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_inconnect_cc',
  })
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'workspaceId',
    foreignKeyConstraintName: 'FK_inconnect_cc_workspace',
  })
  workspace: Relation<WorkspaceEntity>;

  @Column({ type: 'text' })
  name: string;

  @Column({
    type: 'text',
    asExpression: 'lower(btrim("name"))',
    generatedType: 'STORED',
    select: false,
    insert: false,
    update: false,
  })
  normalizedName: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: false })
  isActive: boolean;

  @Column({ type: 'bigint', default: 1 })
  revision: string;

  @Column({ type: 'uuid' })
  createdByWorkspaceMemberId: string;

  @Column({ type: 'uuid' })
  updatedByWorkspaceMemberId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
