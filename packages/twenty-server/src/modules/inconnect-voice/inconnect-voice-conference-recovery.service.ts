import { randomUUID } from 'crypto';
import {
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { type EntityManager } from 'typeorm';

import {
  getVoiceConferenceConfig,
  type VoiceConferenceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import {
  confirmConferenceHold,
  dialConferenceParticipant,
  findConferenceRoom,
  observeConferenceLeg,
  observeConferenceRoom,
  readConferenceParticipants,
  stopConferenceLeg,
  stopConferenceRoom,
  VoiceConferenceHoldRejected,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import {
  InconnectVoiceConferenceStore,
  type LockedConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import {
  conferenceParticipant,
  newConferenceParticipant,
  openVoiceTransfer,
  type VoiceConferenceParticipant,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import { nextVoiceConferenceEffect } from 'src/modules/inconnect-voice/inconnect-voice-conference-workflow';
import { getVoiceInboundConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';

import { InconnectVoiceRoutingService } from 'src/modules/inconnect-voice/inconnect-voice-routing.service';

import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';

export const conferenceLegResult = (
  status: string | null,
  participant: VoiceConferenceParticipant,
) => {
  if (status === 'completed' || status === 'canceled')
    return participant.decision === 'decline' ? 'declined' : 'disconnected';
  if (status === 'no-answer' || status === 'busy')
    return participant.decision === 'decline' ? 'declined' : 'no-answer';
  if (status === 'failed') return 'failed';
  return null;
};

import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';

@Injectable()
export class InconnectVoiceConferenceRecoveryService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(
    InconnectVoiceConferenceRecoveryService.name,
  );
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly store: InconnectVoiceConferenceStore,
    private readonly agents: InconnectVoiceConferenceAgentsService,
    private readonly routing: InconnectVoiceRoutingService,
    @Optional() private readonly recording?: VoiceRecordingCaptureService,
    @Optional() private readonly lines?: InconnectVoiceLinesService,
  ) {}

  onApplicationBootstrap() {
    const voice = getVoiceInboundConfig();
    const config = voice && getVoiceConferenceConfig(voice);
    if (config?.recover) this.schedule(config);
  }

  onApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(config: VoiceConferenceConfig) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.recoverAll(config)
        .catch(() =>
          this.logger.warn(
            'Voice Conference recovery could not resolve connections',
          ),
        )
        .finally(() => this.schedule(config));
    }, 2_000);
    this.timer.unref();
  }

  private async recoverAll(config: VoiceConferenceConfig) {
    const configs = this.lines ? await this.lines.recoveryConfigs() : [config];
    for (const candidate of configs) {
      if (candidate.recover) await this.recover(candidate);
    }
  }

  private async recover(config: VoiceConferenceConfig) {
    try {
      for (const id of await this.store.due(config.voice)) {
        if (this.stopped) return;
        try {
          const original =
            config.voice.line && this.lines
              ? await this.lines.existing(id)
              : null;
          if (config.voice.line && !original?.conference) continue;
          await this.advance(original?.conference ?? config, id);
        } catch {
          this.logger.warn('Voice Conference recovery deferred');
        }
      }
    } catch {
      this.logger.warn(
        'Voice Conference recovery could not read pending calls',
      );
    }
  }

  async advance(config: VoiceConferenceConfig, id: string) {
    const launch = await this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        if (call.state.endedAt) return null;
        try {
          if (await this.retryInbound(config, call, manager)) {
            await this.store.save(manager, call);
            return null;
          }
          const recording = await this.recording?.plan(
            config,
            call,
            manager,
            async () => {
              if (!config.enabled || !config.recover) return false;
              const owner = conferenceParticipant(call.state, call.state.owner);
              return (await this.agents.agents(manager, config, true)).some(
                (agent) =>
                  agent.memberId === owner.memberId &&
                  agent.userWorkspaceId === owner.userWorkspaceId,
              );
            },
          );
          const transfer = openVoiceTransfer(call.state);
          if (recording?.type === 'blocked') {
            if (transfer?.mode !== 'assisted' || transfer.phase !== 'holding')
              throw new Error('Invalid Voice recording barrier');
            transfer.outcome = 'failed';
            transfer.phase = 'restoring';
            call.state.error = 'provider';
            await this.store.save(manager, call);
            return null;
          }
          if (recording) {
            await this.store.save(manager, call, 2);
            if (recording.type === 'start' || recording.type === 'stop')
              return { recording };
            return null;
          }
          if (
            transfer?.mode === 'assisted' &&
            transfer.phase === 'holding' &&
            call.state.recording?.active &&
            !call.state.roomEndedAt &&
            !conferenceParticipant(call.state, call.state.customer).leftAt &&
            !conferenceParticipant(call.state, call.state.owner).leftAt
          )
            throw new Error('Voice consultation barrier cannot be confirmed');
          const effect = nextVoiceConferenceEffect(call.state);
          if (effect.type === 'dial') {
            if (
              !(await this.allowDial(config, call, manager, effect.participant))
            ) {
              effect.participant.leftAt = call.now;
              effect.participant.result = 'failed';
              await this.store.save(manager, call);
              return null;
            }
            effect.participant.dispatch = 'submitted';
            effect.participant.dispatchedAt = call.now;
            await this.store.save(manager, call, 3);
            return { call, ...effect };
          }
          await this.apply(config, call, manager, effect);
        } catch (error) {
          const { state } = call;
          state.error = 'provider';
          if (error instanceof VoiceConferenceHoldRejected) {
            const transfer = openVoiceTransfer(state);
            if (
              transfer &&
              ['holding', 'completing'].includes(transfer.phase)
            ) {
              transfer.phase = 'restoring';
              transfer.outcome = 'failed';
            }
            state.pendingHold = null;
          }
          try {
            // A pending control must not conceal a customer hangup when callbacks are delayed.
            await this.observe(config, call);
          } catch {
            // A failed read keeps the last confirmed evidence and the reservation.
          }
          await this.store.save(manager, call, 5);
        }
        return null;
      },
      { reservation: true },
    );

    if (!launch) return;
    if ('recording' in launch && launch.recording) {
      await this.recording?.control(config, launch.recording);
      return;
    }
    if (!('participant' in launch) || !launch.participant) return;
    try {
      // Calls.create is not replayed after the durable dispatch marker, even after a process loss.
      const sid = await dialConferenceParticipant(
        config,
        launch.call,
        launch.participant,
        launch.transfer,
      );
      await this.store.takeDispatch(
        config.voice,
        id,
        launch.participant.id,
        sid,
      );
    } catch {
      await this.store.withConference(
        config.voice,
        id,
        async (call, manager) => {
          const participant = conferenceParticipant(
            call.state,
            launch.participant.id,
          );
          if (!participant.sid && !participant.leftAt) {
            call.state.error = 'provider';
            // A signed late answer is fenced by the restoring state. Never submit again.
            const transfer = openVoiceTransfer(call.state);
            if (transfer?.to === participant.id) {
              transfer.phase = 'restoring';
              transfer.outcome = 'failed';
            } else {
              participant.leftAt = call.now;
              participant.result = 'failed';
            }
            await this.store.save(manager, call);
          }
        },
      );
    }
  }

  private async retryInbound(
    config: VoiceConferenceConfig,
    call: LockedConference,
    manager: EntityManager,
  ) {
    const { state } = call;
    const current = conferenceParticipant(state, state.initialAgent);
    if (
      call.direction !== 'inbound' ||
      !config.voice.distribution?.retryUnanswered ||
      state.startedAt ||
      state.roomEndedAt ||
      conferenceParticipant(state, state.customer).leftAt ||
      current.screened ||
      !current.leftAt ||
      call.inboundDecision === 'accept' ||
      !['no-answer', 'declined'].includes(current.result ?? '')
    )
      return false;
    const plan = await this.routing.plan(config.voice, true);
    const agents = await this.agents.agents(manager, config, true);
    const selected = await this.store.nextInboundOffer(
      manager,
      config.voice,
      call,
      plan,
      async (candidate) => {
        const agent = agents.find(
          (entry) =>
            entry.userWorkspaceId === candidate.userWorkspaceId &&
            entry.memberId === candidate.actorMemberId,
        );
        return Boolean(
          agent &&
          (await this.agents.eligible(manager, config, agent, call)) ===
            candidate.sessionId,
        );
      },
    );
    if (!selected) return false;
    const next = newConferenceParticipant(randomUUID(), {
      memberId: selected.actorMemberId,
      userWorkspaceId: selected.userWorkspaceId,
      sessionId: selected.sessionId,
      name: selected.actorLabel,
    });
    next.inboundOfferId = selected.offerId;
    next.ringSeconds = selected.ringSeconds ?? null;
    state.participants.push(next);
    state.owner = next.id;
    state.initialAgent = next.id;
    state.inboundOfferId = selected.offerId;
    return true;
  }

  private async allowDial(
    config: VoiceConferenceConfig,
    call: LockedConference,
    manager: EntityManager,
    participant: VoiceConferenceParticipant,
  ) {
    if (!participant.memberId)
      return (
        call.direction === 'outbound' &&
        call.destination === config.voice.allowedDestination
      );
    const agents = await this.agents.agents(manager, config, true);
    const original = conferenceParticipant(call.state, call.state.owner);
    const agent = agents.find(
      (entry) =>
        entry.memberId === participant.memberId &&
        entry.userWorkspaceId === participant.userWorkspaceId,
    );
    return Boolean(
      agent &&
      agents.some((entry) => entry.memberId === original.memberId) &&
      (await this.agents.eligible(manager, config, agent, call)) ===
        participant.sessionId,
    );
  }

  private async apply(
    config: VoiceConferenceConfig,
    call: LockedConference,
    manager: EntityManager,
    effect: Exclude<
      ReturnType<typeof nextVoiceConferenceEffect>,
      { type: 'dial' }
    >,
  ) {
    const { state } = call;
    const transfer = openVoiceTransfer(state);
    if (
      transfer?.phase === 'completing' &&
      (effect.type === 'disconnect' ||
        (effect.type === 'hold' && !effect.owner && !effect.value))
    ) {
      const recipient = conferenceParticipant(state, transfer.to);
      if (effect.type === 'hold') {
        const candidates = await this.agents.agents(manager, config, true);
        if (
          !candidates.some(
            (agent) =>
              agent.memberId === recipient.memberId &&
              agent.userWorkspaceId === recipient.userWorkspaceId,
          )
        ) {
          transfer.phase = 'restoring';
          transfer.outcome = 'failed';
          await this.store.save(manager, call);
          return;
        }
      }
      const roster =
        state.sid && (await readConferenceParticipants(config, state.sid));
      if (
        !roster ||
        !roster.some(
          (entry) =>
            entry.callSid === recipient.sid &&
            entry.label === recipient.id &&
            !entry.hold,
        )
      ) {
        const status =
          recipient.sid && (await observeConferenceLeg(config, recipient.sid));
        const result = conferenceLegResult(status, recipient);
        if (!result)
          throw new Error('Voice receiving leg membership is unconfirmed');
        recipient.leftAt ??= call.now;
        recipient.result ??= result;
        await this.store.save(manager, call);
        return;
      }
    }
    switch (effect.type) {
      case 'hold': {
        if (!state.sid || !effect.participant.sid)
          throw new Error('Voice participant is missing');
        await confirmConferenceHold(
          config,
          state.sid,
          effect.participant.sid,
          effect.value,
        );
        call.now = await this.store.now(manager);
        if (effect.owner) state.ownerHeld = effect.value;
        else state.hold = effect.value;
        if (!effect.owner && state.pendingHold?.value === effect.value)
          state.pendingHold = null;
        state.error = null;
        break;
      }
      case 'disconnect': {
        const { participant } = effect;
        const status = participant.sid
          ? await stopConferenceLeg(config, participant.sid)
          : null;
        if (participant.sid && status === null)
          throw new Error('Voice leg termination is unknown');
        participant.result ??=
          conferenceLegResult(status, participant) ?? 'disconnected';
        participant.leftAt = call.now;
        break;
      }
      case 'finish-transfer':
        await this.store.finishTransfer(manager, call, effect.transfer);
        state.ownerHeld = false;
        break;
      case 'end-room':
        if (!state.sid) throw new Error('Voice Conference is missing');
        await stopConferenceRoom(config, state.sid);
        state.roomEndedAt = call.now;
        break;
      case 'finish-call':
        state.endedAt = call.now;
        break;
      case 'wait':
        await this.observe(config, call);
        break;
    }
    await this.store.save(manager, call, effect.type === 'wait' ? 5 : 0);
  }

  private async observe(
    config: VoiceConferenceConfig,
    { id, state, now }: LockedConference,
  ) {
    if (!state.sid) {
      const room = await findConferenceRoom(config, id);
      if (room) state.sid = room.sid;
    }
    if (state.sid) {
      if ((await observeConferenceRoom(config, state.sid)) === 'completed') {
        state.roomEndedAt ??= now;
        return;
      }
      const entries = await readConferenceParticipants(config, state.sid);
      for (const participant of state.participants) {
        if (
          participant.screened &&
          !participant.leftAt &&
          entries.some(
            (entry) =>
              entry.callSid === participant.sid &&
              entry.label === participant.id,
          )
        )
          participant.joinedAt ??= now;
      }
    }
    const candidates = state.participants.filter(
      (participant) => !participant.leftAt && participant.sid,
    );
    await Promise.all(
      candidates.map(async (participant) => {
        if (!participant.sid) return;
        const status = await observeConferenceLeg(config, participant.sid);
        const result = conferenceLegResult(status, participant);
        if (result && !participant.leftAt) {
          participant.leftAt = now;
          participant.result = result;
        }
      }),
    );

    for (const id of [state.customer, state.initialAgent]) {
      const participant = conferenceParticipant(state, id);
      if (
        !participant.sid &&
        !participant.leftAt &&
        participant.dispatchedAt &&
        Date.parse(now) - Date.parse(participant.dispatchedAt) > 60_000
      ) {
        participant.leftAt = now;
        participant.result = 'failed';
      }
    }

    // After process loss, a submitted operation with no CallSid stays uncertain.
    // Fence its eligibility before restoring an established call.
    const transfer = openVoiceTransfer(state);
    if (transfer?.phase === 'offering') {
      const recipient = conferenceParticipant(state, transfer.to);
      if (
        !recipient.sid &&
        recipient.dispatchedAt &&
        Date.parse(now) - Date.parse(recipient.dispatchedAt) > 60_000
      ) {
        transfer.phase = 'restoring';
        transfer.outcome = 'failed';
      }
    }
  }
}
