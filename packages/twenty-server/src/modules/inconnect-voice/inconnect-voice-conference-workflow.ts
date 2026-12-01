import {
  conferenceParticipant,
  isJoined,
  openVoiceTransfer,
  type VoiceConference,
  type VoiceConferenceParticipant,
  type VoiceTransfer,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';

type Effect =
  | { type: 'dial'; participant: VoiceConferenceParticipant; transfer: boolean }
  | {
      type: 'hold';
      participant: VoiceConferenceParticipant;
      value: boolean;
      owner: boolean;
    }
  | { type: 'disconnect'; participant: VoiceConferenceParticipant }
  | { type: 'finish-transfer'; transfer: VoiceTransfer }
  | { type: 'end-room' }
  | { type: 'finish-call' }
  | { type: 'wait' };

const disconnect = (participant: VoiceConferenceParticipant): Effect => ({
  type: 'disconnect',
  participant,
});

export const nextVoiceConferenceEffect = (state: VoiceConference): Effect => {
  const customer = conferenceParticipant(state, state.customer);
  const owner = conferenceParticipant(state, state.owner);
  const original = conferenceParticipant(state, state.initialAgent);
  const transfer = openVoiceTransfer(state);
  const recipient = transfer && conferenceParticipant(state, transfer.to);
  const finishTransfer = (): Effect => {
    if (!transfer) throw new Error('Missing Voice transfer');
    return { type: 'finish-transfer', transfer };
  };

  const canHandoff =
    transfer?.phase === 'completing' && recipient && isJoined(recipient);
  if (state.roomEndedAt || customer.leftAt || (owner.leftAt && !canHandoff)) {
    if (state.sid && !state.roomEndedAt) return { type: 'end-room' };
    const live = state.participants.find(
      (participant) => !participant.leftAt && participant.sid,
    );
    if (live) return disconnect(live);
    if (transfer) {
      transfer.outcome = 'disconnected';
      return finishTransfer();
    }
    return { type: 'finish-call' };
  }

  if (!state.startedAt) {
    const waiting = customer.dispatch === 'root' ? original : customer;
    const anchor = customer.dispatch === 'root' ? customer : original;
    if (state.sid && isJoined(anchor) && waiting.dispatch === 'pending')
      return { type: 'dial', participant: waiting, transfer: false };
    return { type: 'wait' };
  }

  if (transfer && recipient) {
    if (recipient.leftAt && transfer.phase !== 'restoring') {
      transfer.phase = 'restoring';
      transfer.outcome = recipient.result ?? 'disconnected';
    }

    if (transfer.phase === 'restoring') {
      // Keep the client isolated until the consultation leg has left.
      if (!recipient.leftAt) return disconnect(recipient);
      if (state.ownerHeld)
        return { type: 'hold', participant: owner, value: false, owner: true };
      if (state.hold)
        return {
          type: 'hold',
          participant: customer,
          value: false,
          owner: false,
        };
      return finishTransfer();
    }

    if (transfer.phase === 'holding') {
      if (!state.hold)
        return {
          type: 'hold',
          participant: customer,
          value: true,
          owner: false,
        };
      transfer.phase = 'offering';
    }

    if (transfer.phase === 'offering') {
      if (recipient.dispatch === 'pending')
        return { type: 'dial', participant: recipient, transfer: true };
      if (isJoined(recipient))
        transfer.phase =
          transfer.mode === 'direct' ? 'completing' : 'consulting';
    }

    if (transfer.phase === 'completing') {
      // The old agent stops hearing the conference before the customer is resumed.
      if (!state.ownerHeld && !owner.leftAt)
        return { type: 'hold', participant: owner, value: true, owner: true };
      if (state.hold)
        return {
          type: 'hold',
          participant: customer,
          value: false,
          owner: false,
        };
      if (!owner.leftAt) return disconnect(owner);
      transfer.outcome = 'completed';
      return finishTransfer();
    }
    return { type: 'wait' };
  }

  if (state.pendingHold) {
    if (state.hold !== state.pendingHold.value)
      return {
        type: 'hold',
        participant: customer,
        value: state.pendingHold.value,
        owner: false,
      };
    state.pendingHold = null;
  }
  return { type: 'wait' };
};
