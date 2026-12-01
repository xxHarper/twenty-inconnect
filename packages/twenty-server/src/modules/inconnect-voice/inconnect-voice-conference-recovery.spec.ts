import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  confirmConferenceHold,
  getConferenceDestination,
  dialConferenceParticipant,
  observeConferenceLeg,
  observeConferenceRoom,
  readConferenceParticipants,
  stopConferenceLeg,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import { InconnectVoiceConferenceRecoveryService } from 'src/modules/inconnect-voice/inconnect-voice-conference-recovery.service';
import {
  newConferenceParticipant,
  newVoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import { InconnectVoiceConferenceStore } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceRoutingService } from 'src/modules/inconnect-voice/inconnect-voice-routing.service';

jest.mock(
  'src/modules/inconnect-voice/inconnect-voice-conference-provider',
  () => ({
    ...jest.requireActual(
      'src/modules/inconnect-voice/inconnect-voice-conference-provider',
    ),
    confirmConferenceHold: jest.fn(),
    findConferenceRoom: jest.fn(),
    stopConferenceLeg: jest.fn(),
    stopConferenceRoom: jest.fn(),
    dialConferenceParticipant: jest.fn(),
    observeConferenceLeg: jest.fn(),
    observeConferenceRoom: jest.fn(),
    readConferenceParticipants: jest.fn(),
  }),
);

const id = (number: number) =>
  `beef0000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const sid = (number: string) => `CA${number.repeat(32)}`;
const now = '2026-11-27T20:10:00.000000Z';
const config = {
  voice: { allowedDestination: '+525514552571' },
} as VoiceConferenceConfig;

const setup = () => {
  const customer = newConferenceParticipant(id(1), {
    memberId: null,
    userWorkspaceId: null,
    sessionId: null,
    name: '',
  });
  const agent = newConferenceParticipant(
    id(2),
    {
      memberId: id(3),
      userWorkspaceId: id(4),
      sessionId: null,
      name: 'Original',
    },
    sid('2'),
  );
  agent.joinedAt = now;
  const state = newVoiceConference(customer, agent, null);
  state.sid = `CF${'1'.repeat(32)}`;
  const call = {
    id: id(5),
    now,
    direction: 'outbound',
    destination: config.voice.allowedDestination,
    state,
  };
  const save = jest.fn();
  const manager = {};
  const takeDispatch = jest.fn();
  const store = {
    withConference: jest.fn(async (_voice, _callId, operation) =>
      operation(call, manager),
    ),
    save,
    takeDispatch,
    now: jest.fn(async () => now),
  } as unknown as InconnectVoiceConferenceStore;
  const agents = {
    agents: jest.fn(async () => [{ memberId: id(7), userWorkspaceId: id(8) }]),
    eligible: jest.fn(),
  } as unknown as InconnectVoiceConferenceAgentsService;
  const service = new InconnectVoiceConferenceRecoveryService(
    store,
    agents,
    {} as InconnectVoiceRoutingService,
  );
  return {
    state,
    call,
    customer,
    service,
    save,
    manager,
    agents,
    takeDispatch,
  };
};

describe('Voice V3 provider recovery', () => {
  beforeEach(() => {
    jest.mocked(observeConferenceLeg).mockResolvedValue('in-progress');
    jest.mocked(observeConferenceRoom).mockResolvedValue('in-progress');
    jest.mocked(readConferenceParticipants).mockResolvedValue([]);
  });

  it('authorizes an incoming Conference offer with the locked manager and dials the exact registered Client', async () => {
    const { state, call, service, manager, agents, save, takeDispatch } =
      setup();
    call.direction = 'inbound';
    const incomingConfig = {
      ...config,
      members: [id(8)],
      voice: { ...config.voice, workspaceId: id(10) },
    };
    const incoming = state.participants[0];
    const receiver = state.participants[1];
    Object.assign(incoming, {
      sid: sid('1'),
      dispatch: 'root',
      screened: true,
      joinedAt: now,
    });
    state.rootSid = sid('1');
    Object.assign(receiver, {
      sid: null,
      dispatch: 'pending',
      screened: false,
      joinedAt: null,
      memberId: id(7),
      userWorkspaceId: id(8),
      sessionId: id(9),
    });
    jest.mocked(agents.eligible).mockImplementation(async (transaction) => {
      expect(transaction).toBe(manager);
      expect(agents.agents).toHaveBeenCalledWith(manager, incomingConfig, true);
      return receiver.sessionId;
    });
    jest
      .mocked(dialConferenceParticipant)
      .mockImplementationOnce(
        async (voiceConfig, logicalCall, participant, transfer) => {
          expect(save).toHaveBeenCalled();
          expect(participant.dispatch).toBe('submitted');
          expect(transfer).toBe(false);
          expect(
            getConferenceDestination(
              voiceConfig,
              logicalCall,
              participant,
              transfer,
            ),
          ).toBe(
            `client:inc_${id(10).replace(/-/g, '')}_${id(8).replace(/-/g, '')}_${id(9).replace(/-/g, '')}?inconnectVoiceCallId=${call.id}`,
          );
          return sid('3');
        },
      );
    await service.advance(incomingConfig, call.id);
    expect(dialConferenceParticipant).toHaveBeenCalledTimes(1);
    expect(takeDispatch).toHaveBeenCalledWith(
      incomingConfig.voice,
      call.id,
      receiver.id,
      sid('3'),
    );
  });

  it('settles an unanswered browser leg and ends the incoming Conference without redialing', async () => {
    const { state, call, service } = setup();
    call.direction = 'inbound';
    const caller = state.participants[0];
    const agent = state.participants[1];
    Object.assign(caller, {
      sid: sid('1'),
      dispatch: 'root',
      screened: true,
      joinedAt: now,
    });
    state.rootSid = sid('1');
    Object.assign(agent, {
      dispatch: 'submitted',
      screened: false,
      joinedAt: null,
    });
    jest
      .mocked(observeConferenceLeg)
      .mockImplementation(async (_config, providerSid) =>
        providerSid === agent.sid ? 'no-answer' : 'in-progress',
      );
    jest.mocked(stopConferenceLeg).mockResolvedValue('completed');
    await service.advance(config, call.id);
    expect(agent.result).toBe('no-answer');
    await service.advance(config, call.id);
    expect(state.roomEndedAt).toBe(now);
    await service.advance(config, call.id);
    expect(stopConferenceLeg).toHaveBeenCalledWith(config, caller.sid);
    await service.advance(config, call.id);
    expect(state.endedAt).toBe(now);
    expect(dialConferenceParticipant).not.toHaveBeenCalled();
  });

  it('never replays a Call create after an ambiguous submission', async () => {
    const { call, customer, save, service } = setup();
    jest.mocked(dialConferenceParticipant).mockImplementationOnce(async () => {
      expect(save).toHaveBeenCalled();
      expect(customer.dispatch).toBe('submitted');
      throw new Error('Twilio transport timed out');
    });
    await service.advance(config, call.id);
    expect(customer.leftAt).toBe(now);
    expect(customer.result).toBe('failed');
    expect(call.state.error).toBe('provider');
    await service.advance(config, call.id);
    expect(dialConferenceParticipant).toHaveBeenCalledTimes(1);
  });

  it('does not resume the customer when the receiving leg has unconfirmed membership', async () => {
    const { state, call, customer, service } = setup();
    customer.sid = sid('1');
    customer.joinedAt = now;
    state.startedAt = now;
    state.ownerHeld = true;
    state.hold = true;
    const recipient = newConferenceParticipant(
      id(6),
      {
        memberId: id(7),
        userWorkspaceId: id(8),
        name: 'Receiver',
        sessionId: id(9),
      },
      sid('3'),
    );
    recipient.dispatch = 'submitted';
    recipient.joinedAt = now;
    state.participants.push(recipient);
    state.transfers.push({
      id: id(20),
      from: state.owner,
      to: recipient.id,
      mode: 'direct',
      phase: 'completing',
      outcome: null,
      createdAt: now,
      endedAt: null,
    });
    await service.advance(config, call.id);
    expect(state.hold).toBe(true);
    expect(state.transfers[0].outcome).toBeNull();
    expect(confirmConferenceHold).not.toHaveBeenCalled();
    expect(stopConferenceLeg).not.toHaveBeenCalled();
  });

  it('keeps the last confirmed audio state until Twilio acknowledges Hold', async () => {
    const { state, call, customer, service } = setup();
    customer.sid = sid('1');
    customer.joinedAt = now;
    state.startedAt = now;
    state.pendingHold = { value: true, id: id(20) };
    jest
      .mocked(confirmConferenceHold)
      .mockRejectedValueOnce(new Error('Twilio transport timed out'));
    await service.advance(config, call.id);
    expect(state.hold).toBe(false);
    expect(state.pendingHold?.value).toBe(true);
    expect(state.error).toBe('provider');
    jest.mocked(confirmConferenceHold).mockResolvedValueOnce(undefined);
    await service.advance(config, call.id);
    expect(state.hold).toBe(true);
    expect(state.pendingHold).toBeNull();
    expect(state.error).toBeNull();
  });
});
