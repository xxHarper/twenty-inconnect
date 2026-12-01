import Twilio from 'twilio';
import { type Request } from 'express';

import {
  conferenceHookUrl,
  getVoiceConferenceConfig,
  type VoiceConferenceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  getConferenceDestination,
  renderVoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-provider';
import {
  conferenceParticipant,
  newConferenceParticipant,
  newVoiceConference,
  projectConferenceIntervals,
  type VoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import { InconnectVoiceConferenceStore } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceConferenceWebhookService } from 'src/modules/inconnect-voice/inconnect-voice-conference-webhook.service';
import { nextVoiceConferenceEffect } from 'src/modules/inconnect-voice/inconnect-voice-conference-workflow';
import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';

const identifier = (ordinal: number) =>
  `edef0000-0000-4000-8000-${String(ordinal).padStart(12, '0')}`;
const sid = (digit: string) => `CA${digit.repeat(32)}`;
const at = (seconds: number) => new Date(seconds * 1_000).toISOString();
const config = {
  voice: {
    workspaceId: identifier(30),
    userWorkspaceId: identifier(30),
    accountSid: `AC${'a'.repeat(32)}`,
    authToken: 'test-signing-token',
    inboundUrl: 'https://voice.example.test/auth/inconnect-voice/inbound',
    callerId: '+525588972140',
    allowedDestination: '+525514552571',
    distribution: { receiveUserWorkspaceIds: [identifier(21), identifier(22)] },
  },
  teamId: identifier(41),
  members: [identifier(21), identifier(22)],
  holdUrl: 'https://voice.example.test/hold.mp3',
} as VoiceConferenceConfig;

const customer = (root?: string) =>
  newConferenceParticipant(
    identifier(1),
    { memberId: null, userWorkspaceId: null, sessionId: null, name: '' },
    root,
  );
const agent = (number: number, root?: string) =>
  newConferenceParticipant(
    identifier(number),
    {
      memberId: identifier(number + 10),
      userWorkspaceId: identifier(number + 19),
      sessionId: identifier(number + 30),
      name: `Agent ${number}`,
    },
    root,
  );

const conference = () => {
  const state = newVoiceConference(
    customer(sid('1')),
    agent(2),
    identifier(50),
  );
  state.sid = `CF${'a'.repeat(32)}`;
  state.participants[0].joinedAt = at(1);
  return state;
};

const connected = () => {
  const state = conference();
  Object.assign(state.participants[1], {
    sid: sid('2'),
    screened: true,
    joinedAt: at(3),
  });
  state.startedAt = at(3);
  projectConferenceIntervals(state, at(3));
  return state;
};

const startTransfer = (
  state: VoiceConference,
  mode: 'direct' | 'assisted',
  recipient = agent(3),
) => {
  state.participants.push(recipient);
  state.transfers.push({
    id: identifier(state.transfers.length + 60),
    from: state.owner,
    to: recipient.id,
    mode,
    phase: 'holding',
    outcome: null,
    createdAt: at(4),
    endedAt: null,
  });
  return recipient;
};

describe('Voice V3 Conference workflow', () => {
  it('uses Conference for a customer inbound root and for an agent outbound root', () => {
    const inbound = conference();
    const outbound = newVoiceConference(customer(), agent(2, sid('2')), null);
    outbound.sid = inbound.sid;
    outbound.participants[1].joinedAt = at(1);
    const inboundXml = renderVoiceConference(
      config,
      identifier(10),
      inbound.participants[0],
    );
    const outboundXml = renderVoiceConference(
      config,
      identifier(10),
      outbound.participants[1],
    );
    expect(inboundXml).toContain(
      'startConferenceOnEnter="false" endConferenceOnExit="true"',
    );
    expect(outboundXml).toContain(
      'startConferenceOnEnter="true" endConferenceOnExit="false"',
    );
    for (const xml of [inboundXml, outboundXml]) {
      expect(xml).toContain('inconnect-' + identifier(10));
      expect(xml).toContain('record="do-not-record"');
      expect(xml).toContain('statusCallbackEvent="start end join leave"');
    }
    expect(nextVoiceConferenceEffect(inbound)).toMatchObject({
      type: 'dial',
      participant: { memberId: identifier(12) },
      transfer: false,
    });
    expect(nextVoiceConferenceEffect(outbound)).toMatchObject({
      type: 'dial',
      participant: { memberId: null },
      transfer: false,
    });
  });

  it('only accepts the exact configured PSTN destination for outbound Conference', () => {
    expect(() =>
      getConferenceDestination(
        config,
        {
          id: identifier(10),
          direction: 'outbound',
          destination: '+525514552572',
        },
        customer(),
        false,
      ),
    ).toThrow();
    expect(getVoiceConferenceConfig(config.voice, {})).toBeNull();
  });

  it('requests provider Hold and Resume for the customer and waits for confirmed state', () => {
    const state = connected();
    state.pendingHold = { value: true, id: identifier(50) };
    expect(nextVoiceConferenceEffect(state)).toMatchObject({
      type: 'hold',
      value: true,
      participant: { id: state.customer },
    });
    state.hold = true;
    expect(nextVoiceConferenceEffect(state).type).toBe('wait');
    expect(state.pendingHold).toBeNull();
    state.pendingHold = { value: false, id: identifier(51) };
    expect(nextVoiceConferenceEffect(state)).toMatchObject({
      type: 'hold',
      value: false,
      participant: { id: state.customer },
    });
  });

  it.each(['direct', 'assisted'] as const)(
    'completes a %s handoff after confirmed Hold and join, without overlapping conversation time',
    (mode) => {
      const state = connected();
      const oldOwner = state.owner;
      const recipient = startTransfer(state, mode);
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'hold',
        value: true,
      });
      state.hold = true;
      projectConferenceIntervals(state, at(5));
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'dial',
        transfer: true,
      });
      recipient.dispatch = 'submitted';
      expect(nextVoiceConferenceEffect(state).type).toBe('wait');
      recipient.sid = sid('3');
      recipient.screened = true;
      recipient.joinedAt = at(7);
      if (mode === 'assisted') {
        expect(nextVoiceConferenceEffect(state).type).toBe('wait');
        expect(state.transfers[0].phase).toBe('consulting');
        projectConferenceIntervals(state, at(7));
        state.transfers[0].phase = 'completing';
      }
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'hold',
        owner: true,
        value: true,
      });
      state.ownerHeld = true;
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'hold',
        owner: false,
        value: false,
      });
      state.hold = false;
      projectConferenceIntervals(state, at(9));
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'disconnect',
        participant: { id: oldOwner },
      });
      conferenceParticipant(state, oldOwner).leftAt = at(10);
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'finish-transfer',
        transfer: { outcome: 'completed' },
      });
      expect(
        state.intervals.filter(({ kind }) => kind === 'conversation'),
      ).toEqual([
        {
          kind: 'conversation',
          participant: oldOwner,
          start: at(3),
          end: at(5),
        },
        {
          kind: 'conversation',
          participant: recipient.id,
          start: at(9),
          end: null,
        },
      ]);
      state.transfers[0].endedAt = at(10);
      state.owner = recipient.id;
      state.ownerHeld = false;
      startTransfer(state, 'direct', agent(4));
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'hold',
        value: true,
      });
    },
  );

  it.each(['declined', 'no-answer', 'failed', 'disconnected'] as const)(
    'restores the original conversation after receiving leg is %s',
    (result) => {
      const state = connected();
      const recipient = startTransfer(state, 'direct');
      state.hold = true;
      expect(nextVoiceConferenceEffect(state).type).toBe('dial');
      recipient.result = result;
      recipient.leftAt = at(10);
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'hold',
        value: false,
        owner: false,
      });
      expect(state.transfers[0].outcome).toBe(result);
      state.hold = false;
      expect(nextVoiceConferenceEffect(state)).toMatchObject({
        type: 'finish-transfer',
      });
      expect(state.owner).toBe(state.participants[1].id);
    },
  );

  it('keeps the customer isolated until the canceled consultation leg has left', () => {
    const state = connected();
    const recipient = startTransfer(state, 'assisted');
    state.hold = true;
    state.transfers[0].phase = 'restoring';
    state.transfers[0].outcome = 'canceled';
    expect(nextVoiceConferenceEffect(state)).toMatchObject({
      type: 'disconnect',
      participant: { id: recipient.id },
    });
    expect(state.hold).toBe(true);
    recipient.leftAt = at(10);
    expect(nextVoiceConferenceEffect(state)).toMatchObject({
      type: 'hold',
      value: false,
    });
  });

  it.each([0, 1])(
    'ends the room if participant %d leaves during Hold before handoff',
    (index) => {
      const state = connected();
      state.hold = true;
      state.participants[index].leftAt = at(10);
      expect(nextVoiceConferenceEffect(state).type).toBe('end-room');
    },
  );
});

describe('Voice V3 signed Conference events', () => {
  const callId = identifier(10);
  const webhook = (body: Record<string, string>, signed = true) => {
    const url = new URL(conferenceHookUrl(config.voice, callId, 'room'));
    const form = {
      AccountSid: config.voice.accountSid,
      FriendlyName: `inconnect-${callId}`,
      ...body,
    };
    return {
      originalUrl: url.pathname + url.search,
      rawBody: Buffer.from(new URLSearchParams(form).toString()),
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-twilio-signature': signed
          ? Twilio.getExpectedTwilioSignature(
              config.voice.authToken,
              url.href,
              form,
            )
          : '',
      },
    } as unknown as Request & { rawBody: Buffer };
  };

  const makeService = (state: VoiceConference) => {
    const call = { id: callId, now: at(12), state };
    const operation = jest.fn(async (_config, _callId, run) => run(call, {}));
    const store = {
      withConference: operation,
      save: jest.fn(),
    } as unknown as InconnectVoiceConferenceStore;
    return {
      operation,
      service: new InconnectVoiceConferenceWebhookService(
        store,
        {} as InconnectVoiceConferenceAgentsService,
      ),
    };
  };

  it('rejects forged signatures before loading a call', async () => {
    const { operation, service } = makeService(conference());
    await expect(service.webhook(config, webhook({}, false))).rejects.toThrow();
    expect(operation).not.toHaveBeenCalled();
  });

  it('cannot resurrect a participant with duplicate or late join events', async () => {
    const state = conference();
    const { service } = makeService(state);
    const customer = state.participants[0];
    const fields = {
      ParticipantLabel: customer.id,
      CallSid: customer.sid ?? '',
      ConferenceSid: state.sid ?? '',
    };
    await service.webhook(
      config,
      webhook({ ...fields, StatusCallbackEvent: 'participant-leave' }),
    );
    await service.webhook(
      config,
      webhook({ ...fields, StatusCallbackEvent: 'participant-join' }),
    );
    await service.webhook(
      config,
      webhook({ ...fields, StatusCallbackEvent: 'participant-leave' }),
    );
    expect(customer.leftAt).toBe(at(12));
    expect(nextVoiceConferenceEffect(state).type).toBe('end-room');
  });

  it('rejects a signed event that correlates to the wrong CallSid or ConferenceSid', async () => {
    const state = conference();
    const { service } = makeService(state);
    await expect(
      service.webhook(
        config,
        webhook({
          ConferenceSid: state.sid ?? '',
          ParticipantLabel: state.customer,
          CallSid: sid('5'),
          StatusCallbackEvent: 'participant-join',
        }),
      ),
    ).rejects.toThrow();
    await expect(
      service.webhook(
        config,
        webhook({
          ConferenceSid: `CF${'5'.repeat(32)}`,
          StatusCallbackEvent: 'conference-end',
        }),
      ),
    ).rejects.toThrow();
    expect(state.roomEndedAt).toBeNull();
  });
});
