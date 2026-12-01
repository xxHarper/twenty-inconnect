import { Injectable } from '@nestjs/common';

import { type Request } from 'express';
import { type EntityManager } from 'typeorm';

import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { resolveVoiceActor } from 'src/modules/inconnect-voice/inconnect-voice-actor';
import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { forbiddenConference } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';

type Agent = {
  memberId: string;
  userWorkspaceId: string;
  name: string;
  team: string;
  role: 'EXECUTIVE' | 'COORDINATOR';
};

@Injectable()
export class InconnectVoiceConferenceAgentsService {
  constructor(
    private readonly sessions: InconnectVoiceInboundSessionService,
    private readonly directory: InconnectVoiceDirectoryService,
  ) {}

  async authorize(request: Request, config: VoiceConferenceConfig) {
    const actor = resolveVoiceActor(request, {
      ...config.voice,
      dialUserWorkspaceIds: config.members,
    });
    await this.directory.rolePermissions(actor);
    return actor;
  }

  async agents(
    manager: EntityManager,
    config: VoiceConferenceConfig,
    lock = false,
  ) {
    const workspace = await manager.getRepository(WorkspaceEntity).findOne({
      where: { id: config.voice.workspaceId },
      select: { id: true, databaseSchema: true },
    });
    if (!workspace?.databaseSchema) throw forbiddenConference();
    const schema = escapeIdentifier(workspace.databaseSchema);
    const agents: Agent[] = await manager.query(
      `SELECT member.id AS "memberId", seat.id AS "userWorkspaceId",
         trim(concat_ws(' ',member."nameFirstName",member."nameLastName")) AS name,
         team.name AS team, membership."membershipType" AS role
       FROM core."inconnectCommercialTeam" team
       JOIN core."inconnectCommercialTeamMembership" membership
         ON membership."workspaceId"=team."workspaceId" AND membership."teamId"=team.id
       JOIN ${schema}."workspaceMember" member
         ON member.id=membership."workspaceMemberId" AND member."deletedAt" IS NULL
       JOIN core."userWorkspace" seat ON seat."workspaceId"=team."workspaceId"
         AND seat."userId"=member."userId" AND seat."deletedAt" IS NULL
       JOIN core."user" person ON person.id=seat."userId" AND person."deletedAt" IS NULL
       WHERE team.id=$1 AND team."workspaceId"=$2 AND team."deletedAt" IS NULL
         AND membership."deletedAt" IS NULL AND seat.id=ANY($3::uuid[])
         AND membership."membershipType" IN ('EXECUTIVE','COORDINATOR')
       ORDER BY seat.id ${lock ? 'FOR SHARE OF team, membership, member, seat, person' : ''}`,
      [config.teamId, config.voice.workspaceId, config.members],
    );
    if (
      new Set(agents.map(({ userWorkspaceId }) => userWorkspaceId)).size !==
      agents.length
    )
      throw forbiddenConference();
    return agents;
  }

  async available(config: VoiceConferenceConfig, agent: Agent) {
    const availability = await this.sessions.effectiveAvailability(
      config.voice,
      agent.userWorkspaceId,
      agent.memberId,
    );
    return availability.effective;
  }

  async eligible(
    manager: EntityManager,
    config: VoiceConferenceConfig,
    agent: Agent,
  ) {
    // The active membership check locks these same rows through the Core authority.
    const ready = await this.sessions.candidate(
      config.voice,
      agent.userWorkspaceId,
      manager,
    );
    if (!ready || ready.actor.workspaceMemberId !== agent.memberId) return null;
    return ready.sessionId;
  }
}
