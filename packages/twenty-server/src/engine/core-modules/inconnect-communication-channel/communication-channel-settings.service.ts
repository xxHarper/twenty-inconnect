import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { PermissionFlagType } from 'twenty-shared/constants';
import { DataSource, In, IsNull, QueryFailedError } from 'typeorm';

import {
  type CommunicationChannelAuth,
  requireCommunicationChannelActor,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { type CommunicationChannelInput } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-input';
import { CommunicationChannelMemberEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-member.entity';
import { CommunicationChannelTeamEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-team.entity';
import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';
import { InconnectCommercialTeamEntity } from 'src/engine/core-modules/inconnect-record-access/entities/inconnect-commercial-team.entity';
import { InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';

@Injectable()
export class CommunicationChannelSettingsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly permissions: PermissionsService,
    private readonly authorization: CommunicationChannelAuthorizationService,
    private readonly members: InconnectWorkspaceMemberService,
  ) {}

  async list(auth: CommunicationChannelAuth) {
    const actor = await this.requireAdministrator(auth);
    const { workspaceId } = actor;

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await manager.query('SET TRANSACTION READ ONLY');
      await this.authorization.assertCurrentActor(manager, actor);

      const channels = await manager.find(CommunicationChannelEntity, {
        where: { workspaceId },
        order: { name: 'ASC', id: 'ASC' },
      });
      const teamAssignments = await manager.find(
        CommunicationChannelTeamEntity,
        {
          where: { workspaceId },
          order: { teamId: 'ASC' },
        },
      );
      const memberAssignments = await manager.find(
        CommunicationChannelMemberEntity,
        {
          where: { workspaceId },
          order: { workspaceMemberId: 'ASC' },
        },
      );

      const byId = new Map(
        channels.map(
          ({
            id,
            name,
            description,
            isActive,
            revision,
            createdAt,
            updatedAt,
          }) => [
            id,
            {
              id,
              name,
              description,
              isActive,
              revision,
              createdAt,
              updatedAt,
              teamIds: [] as string[],
              workspaceMemberIds: [] as string[],
            },
          ],
        ),
      );
      for (const assignment of teamAssignments) {
        byId.get(assignment.channelId)?.teamIds.push(assignment.teamId);
      }
      for (const assignment of memberAssignments) {
        byId
          .get(assignment.channelId)
          ?.workspaceMemberIds.push(assignment.workspaceMemberId);
      }

      const teams = await manager.find(InconnectCommercialTeamEntity, {
        where: { workspaceId, deletedAt: IsNull() },
        select: { id: true, name: true },
        order: { name: 'ASC', id: 'ASC' },
      });
      const memberProfiles =
        await this.members.getAssignableWorkspaceMemberProfiles({
          manager,
          workspaceId,
        });

      return {
        channels: [...byId.values()],
        teams,
        members: memberProfiles.map((profile) => ({
          id: profile.id,
          name:
            [profile.firstName, profile.lastName].join(' ').trim() ||
            profile.email ||
            profile.id,
          email: profile.email,
        })),
      };
    });
  }

  async save(
    auth: CommunicationChannelAuth,
    input: CommunicationChannelInput,
    existing?: { id: string; revision: string },
  ): Promise<{ id: string }> {
    const actor = await this.requireAdministrator(auth);
    const { workspaceId, workspaceMemberId } = actor;

    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.authorization.assertCurrentActor(manager, actor);

        const repository = manager.getRepository(CommunicationChannelEntity);
        const channel = existing
          ? await repository.findOne({
              where: { id: existing.id, workspaceId },
              lock: { mode: 'pessimistic_write' },
            })
          : null;

        if (existing && !channel) {
          throw new NotFoundException();
        }

        if (existing && channel?.revision !== existing.revision) {
          throw new ConflictException({ code: 'STALE_CHANNEL' });
        }

        const { teamIds, workspaceMemberIds, name, description, isActive } =
          input;

        if (
          teamIds.length > 0 &&
          (await manager.countBy(InconnectCommercialTeamEntity, {
            id: In(teamIds),
            workspaceId,
            deletedAt: IsNull(),
          })) !== teamIds.length
        ) {
          throw new UnprocessableEntityException({
            code: 'INVALID_ASSIGNMENT',
          });
        }

        const states = await this.members.getWorkspaceMemberStates({
          manager,
          workspaceId,
          workspaceMemberIds,
        });
        if (
          workspaceMemberIds.some((id) => states.get(id)?.isAssignable !== true)
        ) {
          throw new UnprocessableEntityException({
            code: 'INVALID_ASSIGNMENT',
          });
        }

        const values = {
          name,
          description: description || null,
          isActive,
          updatedByWorkspaceMemberId: workspaceMemberId,
        };
        const channelId = channel
          ? channel.id
          : (
              await repository.save({
                ...values,
                workspaceId,
                createdByWorkspaceMemberId: workspaceMemberId,
              })
            ).id;

        if (channel) {
          await repository.update(
            { id: channelId, workspaceId },
            {
              ...values,
              revision: (BigInt(channel.revision) + BigInt(1)).toString(),
            },
          );
          await manager.delete(CommunicationChannelTeamEntity, {
            channelId,
            workspaceId,
          });
          await manager.delete(CommunicationChannelMemberEntity, {
            channelId,
            workspaceId,
          });
        }

        if (teamIds.length > 0) {
          await manager.insert(
            CommunicationChannelTeamEntity,
            teamIds.map((teamId) => ({ channelId, workspaceId, teamId })),
          );
        }

        if (workspaceMemberIds.length > 0) {
          await manager.insert(
            CommunicationChannelMemberEntity,
            workspaceMemberIds.map((memberId) => ({
              channelId,
              workspaceId,
              workspaceMemberId: memberId,
            })),
          );
        }

        return { id: channelId };
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'constraint' in error.driverError &&
        error.driverError.constraint === 'UQ_inconnect_cc_workspace_name'
      ) {
        throw new ConflictException({ code: 'DUPLICATE_CHANNEL_NAME' });
      }

      throw error;
    }
  }

  private async requireAdministrator(auth: CommunicationChannelAuth) {
    const actor = requireCommunicationChannelActor(auth);
    const allowed = await this.permissions.userHasWorkspaceSettingPermission({
      workspaceId: actor.workspaceId,
      userWorkspaceId: actor.userWorkspaceId,
      setting: PermissionFlagType.SECURITY,
    });

    if (allowed !== true) {
      throw new ForbiddenException();
    }

    return actor;
  }
}
