import {
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';

@Entity({ name: 'inconnectCommunicationChannelMember', schema: 'core' })
@Index('IDX_inconnect_cc_member_workspace', [
  'workspaceId',
  'workspaceMemberId',
])
export class CommunicationChannelMemberEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_member',
  })
  channelId: string;

  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_member',
  })
  workspaceId: string;

  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_member',
  })
  workspaceMemberId: string;

  @ManyToOne(() => CommunicationChannelEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    {
      name: 'channelId',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'FK_inconnect_cc_member_channel',
    },
    { name: 'workspaceId', referencedColumnName: 'workspaceId' },
  ])
  channel: Relation<CommunicationChannelEntity>;
}
