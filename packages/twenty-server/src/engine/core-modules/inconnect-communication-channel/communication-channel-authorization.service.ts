import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, type EntityManager } from 'typeorm';

import {
  type CommunicationChannelActor,
  type CommunicationChannelAuth,
  requireCommunicationChannelActor,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';

export const communicationChannelMemberEligibility = (member: string) => `(
            EXISTS (
              SELECT 1 FROM "core"."inconnectCommunicationChannelMember" grant_row
              WHERE grant_row."workspaceId" = channel."workspaceId"
                AND grant_row."channelId" = channel."id"
                AND grant_row."workspaceMemberId" = ${member}::uuid
            )
            OR EXISTS (
              SELECT 1 FROM "core"."inconnectCommunicationChannelTeam" grant_row
              JOIN "core"."inconnectCommercialTeam" team
                ON team."workspaceId" = grant_row."workspaceId"
                AND team."id" = grant_row."teamId"
                AND team."deletedAt" IS NULL
              JOIN "core"."inconnectCommercialTeamMembership" membership
                ON membership."workspaceId" = team."workspaceId"
                AND membership."teamId" = team."id"
                AND membership."deletedAt" IS NULL
              WHERE grant_row."workspaceId" = channel."workspaceId"
                AND grant_row."channelId" = channel."id"
                AND membership."workspaceMemberId" = ${member}::uuid
            )
          )`;

@Injectable()
export class CommunicationChannelAuthorizationService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly members: InconnectWorkspaceMemberService,
  ) {}

  async assertCurrentActor(
    manager: EntityManager,
    actor: CommunicationChannelActor,
  ): Promise<void> {
    const current = await this.members.isCurrentWorkspaceMember({
      manager,
      ...actor,
    });

    if (!current) {
      throw new ForbiddenException();
    }
  }

  // This snapshot describes configured eligibility. Future operations must
  // compose it with their own authority at the point of use.
  async resolveConfiguredChannelIds(
    auth: CommunicationChannelAuth,
  ): Promise<string[]> {
    const actor = requireCommunicationChannelActor(auth);

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await manager.query('SET TRANSACTION READ ONLY');
      await this.assertCurrentActor(manager, actor);

      const rows: { id: string }[] = await manager.query(
        `SELECT channel."id"
        FROM "core"."inconnectCommunicationChannel" channel
        WHERE channel."workspaceId" = $1::uuid AND channel."isActive" = true
          AND ${communicationChannelMemberEligibility('$2')}
        ORDER BY channel."id"`,
        [actor.workspaceId, actor.workspaceMemberId],
      );

      return rows.map(({ id }) => id);
    });
  }
}
