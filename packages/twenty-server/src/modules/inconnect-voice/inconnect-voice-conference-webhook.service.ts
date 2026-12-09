import { Injectable } from '@nestjs/common';

import { type Request } from 'express';
import Twilio from 'twilio';
import { z } from 'zod';

import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import {
  conferenceHookUrl,
  VOICE_CONFERENCE_PATH,
  type VoiceConferenceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  getConferenceDestination,
  readConferenceParticipants,
  renderVoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import { conferenceLegResult } from 'src/modules/inconnect-voice/inconnect-voice-conference-recovery.service';
import {
  conferenceParticipant,
  openVoiceTransfer,
  type VoiceConferenceParticipant,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  forbiddenConference,
  InconnectVoiceConferenceStore,
  type LockedConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { isTwilioCallSid } from 'src/modules/inconnect-voice/inconnect-voice-lifecycle';
import { readSignedVoiceWebhook } from 'src/modules/inconnect-voice/inconnect-voice-provider.service';

type VoiceWebhookRequest = Request & { rawBody?: Buffer };
const pathInput = z.object({
  id: z.string().uuid(),
  kind: z.enum(['room', 'root', 'join', 'progress']),
  participant: z.string().uuid().optional(),
});
const roomSid = /^CF[0-9a-f]{32}$/i;

@Injectable()
export class InconnectVoiceConferenceWebhookService {
  constructor(
    private readonly store: InconnectVoiceConferenceStore,
    private readonly agents: InconnectVoiceConferenceAgentsService,
  ) {}

  async webhook(config: VoiceConferenceConfig, request: VoiceWebhookRequest) {
    const actual = new URL(request.originalUrl, config.voice.inboundUrl);
    const input = pathInput.safeParse(Object.fromEntries(actual.searchParams));
    if (!input.success || actual.pathname !== VOICE_CONFERENCE_PATH)
      throw forbiddenConference();
    const { id, kind, participant } = input.data;
    if ((kind === 'room') === Boolean(participant)) throw forbiddenConference();
    const params = readSignedVoiceWebhook(
      request,
      config.voice,
      conferenceHookUrl(config.voice, id, kind, participant),
    );
    const response = new Twilio.twiml.VoiceResponse();

    return this.store.withConference(
      config.voice,
      id,
      async (call, manager) => {
        if (kind === 'room') {
          this.roomEvent(call, params);
        } else if (participant) {
          const leg = conferenceParticipant(call.state, participant);
          if (!isTwilioCallSid(params.CallSid)) throw forbiddenConference();
          if (kind === 'root') {
            if (leg.sid !== params.CallSid) throw forbiddenConference();
            leg.leftAt ??= call.now;
            leg.result ??= 'disconnected';
            response.hangup();
          } else {
            const target = this.checkDialCallback(config, call, leg, params);
            await this.store.bind(
              manager,
              config.voice,
              call,
              leg,
              params.CallSid,
            );
            if (kind === 'join') {
              const transfer = openVoiceTransfer(call.state);
              const original = conferenceParticipant(
                call.state,
                call.state.initialAgent,
              );
              const mayJoin =
                !call.state.endedAt &&
                !call.state.roomEndedAt &&
                !leg.leftAt &&
                !conferenceParticipant(call.state, call.state.customer).leftAt;
              const isFirstAgent = Boolean(
                leg.memberId &&
                leg.id === original.id &&
                call.direction === 'inbound',
              );
              let admitted =
                mayJoin &&
                (target === 'customer' ||
                  (isFirstAgent &&
                    call.inboundDecision === 'accept' &&
                    !call.offerExpired) ||
                  (transfer?.to === leg.id &&
                    transfer.phase === 'offering' &&
                    (transfer.mode !== 'assisted' ||
                      !call.state.recording?.active) &&
                    call.state.hold &&
                    leg.decision === 'accept'));

              if (admitted && leg.memberId && !leg.screened) {
                const candidates = await this.agents.agents(
                  manager,
                  config,
                  true,
                );
                const owner = conferenceParticipant(
                  call.state,
                  call.state.owner,
                );
                const candidate = candidates.find(
                  (entry) =>
                    entry.memberId === leg.memberId &&
                    entry.userWorkspaceId === leg.userWorkspaceId,
                );
                admitted = Boolean(
                  candidate &&
                  candidates.some(
                    (entry) => entry.memberId === owner.memberId,
                  ) &&
                  (await this.agents.eligible(
                    manager,
                    config,
                    candidate,
                    call,
                  )) === leg.sessionId,
                );
              }
              if (admitted && transfer?.to === leg.id) {
                const customer = conferenceParticipant(
                  call.state,
                  call.state.customer,
                );
                const room =
                  call.state.sid &&
                  (await readConferenceParticipants(config, call.state.sid));
                admitted = Boolean(
                  room &&
                  room.some(
                    (entry) =>
                      entry.callSid === customer.sid &&
                      entry.label === customer.id &&
                      entry.hold,
                  ),
                );
              }
              if (admitted) {
                leg.screened = true;
                await this.store.save(manager, call);
                return renderVoiceConference(config, id, leg);
              }
              response.hangup();
            } else {
              if (params.CallbackSource !== 'call-progress-events')
                throw forbiddenConference();
              if (
                call.state.inboundOfferId &&
                leg.id === call.state.initialAgent &&
                call.inboundDecision === 'decline'
              )
                leg.decision = 'decline';
              const result = conferenceLegResult(params.CallStatus, leg);
              if (result) {
                leg.leftAt ??= call.now;
                leg.result ??= result;
              }
            }
          }
        }
        await this.store.save(manager, call);
        return response.toString();
      },
      { reservation: kind === 'join' },
    );
  }

  private checkDialCallback(
    config: VoiceConferenceConfig,
    call: LockedConference,
    participant: VoiceConferenceParticipant,
    params: Record<string, string>,
  ) {
    const destination = getConferenceDestination(
      config,
      call,
      participant,
      participant.id !== call.state.initialAgent && !!participant.memberId,
    );
    if (
      participant.dispatch !== 'submitted' ||
      params.Direction !== 'outbound-api' ||
      params.From !== config.voice.callerId ||
      params.To?.split('?')[0] !== destination.split('?')[0]
    )
      throw forbiddenConference();
    return participant.memberId ? 'agent' : 'customer';
  }

  private roomEvent(call: LockedConference, params: Record<string, string>) {
    const { state } = call;
    if (
      !roomSid.test(params.ConferenceSid ?? '') ||
      params.FriendlyName !== `inconnect-${call.id}` ||
      (state.sid && params.ConferenceSid !== state.sid)
    )
      throw forbiddenConference();
    const event = params.StatusCallbackEvent;
    if (event === 'participant-join' || event === 'participant-leave') {
      const participant = state.participants.find(
        (leg) =>
          leg.id === params.ParticipantLabel &&
          leg.sid === params.CallSid &&
          leg.screened,
      );
      if (!participant) throw forbiddenConference();
      // Only a participant that was already bound can establish the initial ConferenceSid.
      state.sid ??= params.ConferenceSid;
      if (event === 'participant-join') {
        if (!participant.leftAt && !state.roomEndedAt)
          participant.joinedAt ??= call.now;
      } else {
        participant.leftAt ??= call.now;
        participant.result ??=
          conferenceLegResult(params.ParticipantCallStatus, participant) ??
          'disconnected';
      }
      return;
    }
    if (event === 'conference-start' || event === 'conference-end') {
      if (!state.sid) {
        // A room callback racing the first join can be recovered from the exact room name.
        return;
      }
      if (event === 'conference-end') state.roomEndedAt ??= call.now;
      return;
    }
    throw forbiddenConference();
  }
}
