import { Injectable } from '@nestjs/common';

import { type Request } from 'express';
import { type EntityManager } from 'typeorm';

import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { resolveVoiceActor } from 'src/modules/inconnect-voice/inconnect-voice-actor';
import { normalizeVoiceDialNumber } from 'src/modules/inconnect-voice/inconnect-voice-dial-number';
import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  forbiddenConference,
  type LockedConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';

import { voiceLineAllows } from 'src/modules/inconnect-voice/inconnect-voice-lines.sql';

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
       WHERE ($1::uuid IS NULL OR team.id=$1) AND team."workspaceId"=$2 AND team."deletedAt" IS NULL
         AND membership."deletedAt" IS NULL AND seat.id=ANY($3::uuid[])
         AND membership."membershipType" IN ('EXECUTIVE','COORDINATOR')
         ${
           config.voice.line
             ? `AND (
           ${voiceLineAllows('$4', '$2', 'member.id', config.voice.lineDirection ?? 'inbound')}
         )`
             : ''
         }
       ORDER BY seat.id ${lock ? 'FOR SHARE OF team, membership, member, seat, person' : ''}`,
      [
        config.voice.line ? null : config.teamId,
        config.voice.workspaceId,
        config.members,
        ...(config.voice.line ? [config.voice.line.id] : []),
      ],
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
    call?: Pick<
      LockedConference,
      'recordId' | 'callerId' | 'destination' | 'direction'
    >,
  ) {
    // The active membership check locks these same rows through the Core authority.
    const ready = await this.sessions.candidate(
      config.voice,
      agent.userWorkspaceId,
      manager,
    );
    if (!ready || ready.actor.workspaceMemberId !== agent.memberId) return null;
    if (config.voice.line && call?.recordId) {
      if (!manager.queryRunner?.isTransactionActive) return null;
      // The agent rows are already locked by Conference. Every membership
      // recheck and the final CRM query must use that same transaction.
      try {
        const phone = normalizeVoiceDialNumber(
          call.direction === 'inbound' ? call.callerId : call.destination,
          config.voice,
        );
        const { query, id } = await this.directory.query(
          ready.actor,
          config.voice,
          phone,
          false,
          manager,
        );
        const allowed = await query
          .andWhere(`${id} = :voiceConferenceRecordId`, {
            voiceConferenceRecordId: call.recordId,
          })
          .getExists();
        if (!allowed) return null;
      } catch {
        return null;
      }
    }
    return ready.sessionId;
  }
}
