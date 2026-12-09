import { ConflictException, Injectable, Optional } from '@nestjs/common';

import { randomUUID } from 'crypto';
import { type Request } from 'express';
import { type EntityManager } from 'typeorm';

import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { renderVoiceConference } from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import {
  conferenceParticipant,
  isJoined,
  newConferenceParticipant,
  newVoiceConference,
  openVoiceTransfer,
  type VoiceConferenceParticipant,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  forbiddenConference,
  InconnectVoiceConferenceStore,
  initializeVoiceConference,
  type LockedConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { normalizeVoiceDialNumber } from 'src/modules/inconnect-voice/inconnect-voice-dial-number';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';

import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';

type VoiceConferenceAgent = Pick<
  VoiceConferenceParticipant,
  'memberId' | 'userWorkspaceId' | 'sessionId' | 'name'
>;
export type VoiceConferenceCommand =
  | { action: 'hold' | 'resume'; commandId: string }
  | {
      action: 'transfer';
      commandId: string;
      target: string;
      mode: 'direct' | 'assisted';
    }
  | { action: 'complete' | 'cancel'; transferId: string };

const conflict = () =>
  new ConflictException('Voice conference operation is unavailable');

@Injectable()
export class InconnectVoiceConferenceService {
  constructor(
    private readonly store: InconnectVoiceConferenceStore,
    private readonly agents: InconnectVoiceConferenceAgentsService,
    private readonly sessions: InconnectVoiceInboundSessionService,
    private readonly directory: InconnectVoiceDirectoryService,
    @Optional() private readonly recording?: VoiceRecordingCaptureService,
  ) {}

  admission(
    config: VoiceConferenceConfig | null,
    id: string,
    direction: 'outbound' | 'inbound',
    rootSid: string,
    agent: VoiceConferenceAgent,
    inboundOfferId: string | null = null,
  ) {
    if (
      !config?.enabled ||
      !config.recover ||
      !agent.memberId ||
      !agent.userWorkspaceId ||
      !config.members.includes(agent.userWorkspaceId)
    )
      return null;
    const inbound = direction === 'inbound';
    const customer = newConferenceParticipant(
      randomUUID(),
      { memberId: null, userWorkspaceId: null, sessionId: null, name: '' },
      inbound ? rootSid : null,
    );
    const owner = newConferenceParticipant(
      randomUUID(),
      agent,
      inbound ? null : rootSid,
    );
    return {
      initialize: async (manager: EntityManager) => {
        const candidates = await this.agents.agents(manager, config, true);
        if (
          !candidates.some(
            (candidate) =>
              candidate.memberId === agent.memberId &&
              candidate.userWorkspaceId === agent.userWorkspaceId,
          )
        )
          return false;
        await initializeVoiceConference(
          manager,
          id,
          newVoiceConference(customer, owner, inboundOfferId),
        );
        return true;
      },
      xml: renderVoiceConference(config, id, inbound ? customer : owner),
    };
  }

  async replayRoot(
    config: VoiceConferenceConfig,
    sid: string,
    userWorkspaceId: string | null,
  ) {
    const id = await this.store.isConferenceRoot(config.voice, sid);
    if (!id) return null;
    return this.store.withConference(config.voice, id, async (call) => {
      const participant = call.state.participants.find(
        (entry) => entry.sid === sid,
      );
      if (
        !participant ||
        participant.userWorkspaceId !== userWorkspaceId ||
        participant.leftAt ||
        call.state.roomEndedAt ||
        call.state.endedAt
      )
        throw forbiddenConference();
      return renderVoiceConference(config, id, participant);
    });
  }

  async terminateInboundRoot(
    config: VoiceConferenceConfig['voice'],
    sid: string,
  ) {
    const id = await this.store.isConferenceRoot(config, sid);
    if (!id) return false;
    await this.store.withConference(config, id, async (call, manager) => {
      const customer = conferenceParticipant(call.state, call.state.customer);
      if (call.direction !== 'inbound' || customer.sid !== sid)
        throw forbiddenConference();
      customer.leftAt ??= call.now;
      customer.result ??= 'disconnected';
      await this.store.save(manager, call);
    });
    return true;
  }

  async status(request: Request, config: VoiceConferenceConfig, id: string) {
    const actor = await this.agents.authorize(request, config);
    return this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        const participant = this.visibleParticipant(
          call,
          actor.workspaceMemberId,
          actor.userWorkspaceId,
        );
        const inPilot = (await this.agents.agents(manager, config)).some(
          (agent) => agent.memberId === participant.memberId,
        );
        return this.view(config, call, participant, inPilot, manager);
      },
      { optional: true, authority: actor },
    );
  }

  async recipients(
    request: Request,
    config: VoiceConferenceConfig,
    id: string,
  ) {
    const actor = await this.agents.authorize(request, config);
    return this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        const participant = this.visibleParticipant(
          call,
          actor.workspaceMemberId,
          actor.userWorkspaceId,
        );
        if (
          !config.enabled ||
          !config.transferEnabled ||
          participant.id !== call.state.owner ||
          !call.state.startedAt ||
          call.state.endedAt ||
          !isJoined(participant)
        )
          throw forbiddenConference();
        const candidates = await this.agents.agents(manager, config);
        if (
          !candidates.some((entry) => entry.memberId === participant.memberId)
        )
          throw forbiddenConference();
        return Promise.all(
          candidates
            .filter((entry) => entry.memberId !== participant.memberId)
            .map(async (agent) => ({
              id: agent.userWorkspaceId,
              name: agent.name,
              team: agent.team,
              role: agent.role,
              availability: await this.agents.available(config, agent),
            })),
        );
      },
      { authority: actor },
    );
  }

  async command(
    request: Request,
    config: VoiceConferenceConfig,
    id: string,
    input: VoiceConferenceCommand,
  ) {
    const actor = await this.agents.authorize(request, config);
    return this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        const participant = this.visibleParticipant(
          call,
          actor.workspaceMemberId,
          actor.userWorkspaceId,
        );
        const candidates = await this.agents.agents(manager, config, true);
        const inPilot = candidates.some(
          (entry) => entry.memberId === participant.memberId,
        );
        const { state } = call;
        if (
          !inPilot ||
          state.endedAt ||
          state.roomEndedAt ||
          !state.startedAt ||
          !isJoined(conferenceParticipant(state, state.customer))
        )
          throw forbiddenConference();
        const active = openVoiceTransfer(state);
        if (input.action === 'transfer') {
          const prior = state.transfers.find(
            (transfer) => transfer.id === input.commandId,
          );
          if (prior) {
            const recipient = conferenceParticipant(state, prior.to);
            if (
              prior.from !== participant.id ||
              prior.mode !== input.mode ||
              recipient.userWorkspaceId !== input.target
            )
              throw conflict();
            return this.view(config, call, participant, inPilot, manager);
          }
          if (
            !config.enabled ||
            !config.transferEnabled ||
            participant.id !== state.owner ||
            !isJoined(participant) ||
            active ||
            state.pendingHold ||
            state.transfers.length >= 32
          )
            throw conflict();
          const candidate = candidates.find(
            (entry) =>
              entry.userWorkspaceId === input.target &&
              entry.memberId !== participant.memberId,
          );
          const sessionId =
            candidate &&
            (await this.agents.eligible(manager, config, candidate, call));
          if (
            !candidate ||
            !sessionId ||
            !(await this.store.reserve(
              manager,
              config.voice,
              id,
              candidate.memberId,
              input.commandId,
            ))
          )
            throw conflict();
          const recipient = newConferenceParticipant(randomUUID(), {
            name: candidate.name,
            memberId: candidate.memberId,
            userWorkspaceId: candidate.userWorkspaceId,
            sessionId,
          });
          state.participants.push(recipient);
          state.transfers.push({
            id: input.commandId,
            from: participant.id,
            to: recipient.id,
            mode: input.mode,
            phase: 'holding',
            outcome: null,
            createdAt: call.now,
            endedAt: null,
          });
        } else if (input.action === 'hold' || input.action === 'resume') {
          const value = input.action === 'hold';
          const prior = state.holdCommands.find(
            (entry) => entry.id === input.commandId,
          );
          if (prior) {
            if (prior.participant !== participant.id || prior.value !== value)
              throw conflict();
            return this.view(config, call, participant, inPilot, manager);
          }
          if (
            !config.holdEnabled ||
            !config.enabled ||
            participant.id !== state.owner ||
            !isJoined(participant) ||
            active ||
            state.pendingHold ||
            state.holdCommands.length >= 128
          )
            throw conflict();
          state.holdCommands.push({
            id: input.commandId,
            participant: participant.id,
            value,
          });
          state.pendingHold = { id: input.commandId, value };
        } else if ('transferId' in input) {
          const transfer = state.transfers.find(
            (entry) =>
              entry.id === input.transferId && entry.from === participant.id,
          );
          if (!transfer || transfer.mode !== 'assisted') throw conflict();
          if (input.action === 'complete') {
            if (
              transfer.outcome === 'completed' ||
              transfer.phase === 'completing'
            )
              return this.view(config, call, participant, inPilot, manager);
            if (
              transfer.phase !== 'consulting' ||
              !isJoined(conferenceParticipant(state, transfer.to))
            )
              throw conflict();
            transfer.phase = 'completing';
          } else {
            if (transfer.outcome === 'canceled')
              return this.view(config, call, participant, inPilot, manager);
            if (!['holding', 'offering', 'consulting'].includes(transfer.phase))
              throw conflict();
            transfer.outcome = 'canceled';
            transfer.phase = 'restoring';
          }
        }
        state.error = null;
        await this.store.save(manager, call);
        return this.view(config, call, participant, inPilot, manager);
      },
      {
        reservation: true,
        authority: actor,
      },
    );
  }

  async offer(
    request: Request,
    config: VoiceConferenceConfig,
    id: string,
    participantId: string,
    sessionId: string,
    decision?: 'accept' | 'decline',
  ) {
    const actor = await this.agents.authorize(request, config);
    const offer = await this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        const { state } = call;
        const transfer = state.transfers.find(
          (entry) => entry.to === participantId,
        );
        const participant = conferenceParticipant(state, participantId);
        if (
          !transfer ||
          participant.memberId !== actor.workspaceMemberId ||
          participant.userWorkspaceId !== actor.userWorkspaceId ||
          participant.sessionId !== sessionId
        )
          throw forbiddenConference();
        const ringing =
          transfer.phase === 'offering' &&
          !state.roomEndedAt &&
          !participant.leftAt &&
          !participant.screened;
        if (decision) {
          const candidates = await this.agents.agents(manager, config, true);
          const candidate = candidates.find(
            (entry) => entry.memberId === participant.memberId,
          );
          if (
            !ringing ||
            !candidate ||
            (await this.agents.eligible(manager, config, candidate, call)) !==
              sessionId ||
            (participant.decision && participant.decision !== decision)
          )
            throw forbiddenConference();
          participant.decision = decision;
          if (decision === 'decline') {
            transfer.phase = 'restoring';
            transfer.outcome = 'declined';
          }
          await this.store.save(manager, call);
        } else if (
          ringing &&
          !(await this.sessions.canReceiveOffer(config.voice, actor, sessionId))
        ) {
          throw forbiddenConference();
        }
        const number =
          call.direction === 'inbound' ? call.callerId : call.destination;
        return {
          id,
          number,
          recordId: call.recordId,
          mode: transfer.mode,
          from: conferenceParticipant(state, transfer.from).name,
          status:
            state.endedAt ||
            participant.leftAt ||
            transfer.phase === 'restoring'
              ? 'finished'
              : isJoined(participant)
                ? 'answered'
                : ringing
                  ? 'ringing'
                  : 'connecting',
          result:
            state.endedAt ||
            participant.leftAt ||
            transfer.phase === 'restoring'
              ? state.startedAt && participant.joinedAt
                ? 'answered'
                : 'canceled'
              : null,
          answeredAt: participant.joinedAt,
          endedAt: participant.leftAt ?? state.endedAt,
          durationSeconds: null,
          observedAt: Date.now(),
        };
      },
      {
        reservation: Boolean(decision),
        authority: { ...actor, sessionId, participantId },
      },
    );
    if (!offer) throw forbiddenConference();

    const { recordId, ...progress } = offer;
    let context: { name: string; recordId: string } | undefined;
    if (recordId) {
      try {
        // The CRM authorization runs after the offer transaction releases its membership locks.
        const lead = await this.directory.query(
          actor,
          config.voice,
          normalizeVoiceDialNumber(offer.number, config.voice),
        );
        context = await lead.query
          .select(lead.id, 'recordId')
          .addSelect(lead.name, 'name')
          .andWhere(`${lead.id} = :voiceTransferRecord`, {
            voiceTransferRecord: recordId,
          })
          .getRawOne<{ name: string; recordId: string }>();
      } catch {
        // A Voice reservation grants no authority over the CRM record.
      }
    }
    return {
      ...progress,
      name: context?.name ?? null,
      recordId: context?.recordId ?? null,
    };
  }

  private visibleParticipant(
    call: LockedConference,
    memberId: string,
    userWorkspaceId: string,
  ) {
    const participant = [...call.state.participants]
      .reverse()
      .find(
        (entry) =>
          entry.memberId === memberId &&
          entry.userWorkspaceId === userWorkspaceId,
      );
    if (!participant) throw forbiddenConference();
    return participant;
  }

  private async view(
    config: VoiceConferenceConfig,
    call: LockedConference,
    participant: VoiceConferenceParticipant,
    inPilot: boolean,
    manager: EntityManager,
  ) {
    const { state } = call;
    const owner = state.owner === participant.id;
    const connected = Boolean(
      state.startedAt &&
      !state.endedAt &&
      !state.roomEndedAt &&
      isJoined(participant),
    );
    const transfer = openVoiceTransfer(state);
    const previous = [...state.transfers]
      .reverse()
      .find(
        (entry) => entry.from === participant.id || entry.to === participant.id,
      );
    return {
      id: call.id,
      connected,
      ended: Boolean(participant.leftAt || state.endedAt || state.roomEndedAt),
      answeredAt: state.startedAt,
      observedAt: Date.now(),
      hold: state.hold,
      pendingHold: state.pendingHold?.value ?? null,
      canHold:
        owner && connected && inPilot && config.enabled && config.holdEnabled,
      canTransfer:
        owner &&
        connected &&
        inPilot &&
        config.enabled &&
        config.transferEnabled,
      transfer:
        transfer && (owner || transfer.to === participant.id)
          ? {
              id: transfer.id,
              mode: transfer.mode,
              phase: transfer.phase,
              target: conferenceParticipant(
                state,
                participant.id === transfer.to ? transfer.from : transfer.to,
              ).name,
              initiatedBySelf: transfer.from === participant.id,
            }
          : null,
      recording: this.recording
        ? await this.recording.liveView(call, manager).catch(() => null)
        : null,
      lastOutcome: previous?.outcome ?? null,
      lastOutcomeAt: previous?.endedAt ?? null,
      error: state.error,
    };
  }
}
