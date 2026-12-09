import {
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';
import { InconnectCommercialTeamEntity } from 'src/engine/core-modules/inconnect-record-access/entities/inconnect-commercial-team.entity';

@Entity({ name: 'inconnectCommunicationChannelTeam', schema: 'core' })
@Index('IDX_inconnect_cc_team_workspace', ['workspaceId', 'teamId'])
export class CommunicationChannelTeamEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_team',
  })
  channelId: string;

  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_team',
  })
  workspaceId: string;

  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_inconnect_cc_team',
  })
  teamId: string;

  @ManyToOne(() => CommunicationChannelEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    {
      name: 'channelId',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'FK_inconnect_cc_team_channel',
    },
    { name: 'workspaceId', referencedColumnName: 'workspaceId' },
  ])
  channel: Relation<CommunicationChannelEntity>;

  @ManyToOne(() => InconnectCommercialTeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    {
      name: 'teamId',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'FK_inconnect_cc_team_team',
    },
    { name: 'workspaceId', referencedColumnName: 'workspaceId' },
  ])
  team: Relation<InconnectCommercialTeamEntity>;
}
