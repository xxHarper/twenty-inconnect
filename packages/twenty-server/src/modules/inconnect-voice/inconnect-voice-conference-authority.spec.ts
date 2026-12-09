import { ForbiddenException } from '@nestjs/common';

import { type Request } from 'express';
import { type EntityManager } from 'typeorm';

import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  newConferenceParticipant,
  newVoiceConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import { InconnectVoiceConferenceService } from 'src/modules/inconnect-voice/inconnect-voice-conference.service';
import { InconnectVoiceConferenceStore } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';
import { type VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';

const id = (number: number) =>
  `face0000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const now = '2026-11-27T20:10:00.000000Z';
const pilot = {
  enabled: true,
  recover: true,
  holdEnabled: true,
  transferEnabled: true,
  members: [id(11), id(12)],
  voice: {
    workspaceId: id(5),
    defaultCountry: 'MX',
    inboundUrl: 'https://voice.example.test/auth/inconnect-voice/inbound',
  },
} as VoiceConferenceConfig;
const actor = {
  workspaceMemberId: id(1),
  userWorkspaceId: id(11),
};
const target = {
  memberId: id(2),
  userWorkspaceId: id(12),
  name: 'Voice Test',
  role: 'COORDINATOR',
  team: 'Pilot',
};

describe('CC-02 Conference agent admission', () => {
  it('uses the locked CRM transaction and denies stale or unreadable offers', async () => {
    const whose = { workspaceMemberId: target.memberId };
    const session = id(113);
    const candidate = jest
      .fn()
      .mockResolvedValue({ actor: whose, sessionId: session });
    const manager = {
      queryRunner: { isTransactionActive: true },
    } as EntityManager;
    const getExists = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const andWhere = jest.fn().mockReturnValue({ getExists });
    const query = jest
      .fn()
      .mockImplementation(async (_actor, _config, _phone, _owned, current) => {
        if (current !== manager)
          throw new Error('55P03: separate membership connection');
        return { query: { andWhere }, id: 'lead.id' };
      });
    const agents = new InconnectVoiceConferenceAgentsService(
      { candidate } as unknown as InconnectVoiceInboundSessionService,
      { query } as unknown as InconnectVoiceDirectoryService,
    );
    const voice = {
      ...pilot.voice,
      line: {
        id: id(80),
        channelId: id(81),
        connectionKey: 'legacy',
        number: '+12015550124',
      },
    };
    const config = { ...pilot, voice };
    const call = {
      direction: 'inbound' as const,
      recordId: id(82),
      callerId: '+12015550123',
      destination: voice.line.number,
    };
    const recipient = { ...target, role: 'COORDINATOR' as const };
    await expect(
      agents.eligible(manager, config, recipient, call),
    ).resolves.toBe(session);
    expect(candidate).toHaveBeenCalledWith(
      voice,
      target.userWorkspaceId,
      manager,
    );
    expect(andWhere).toHaveBeenCalledWith(
      'lead.id = :voiceConferenceRecordId',
      { voiceConferenceRecordId: call.recordId },
    );
    await expect(
      agents.eligible(manager, config, recipient, call),
    ).resolves.toBeNull();
    candidate.mockResolvedValueOnce(null);
    await expect(
      agents.eligible(manager, config, recipient, call),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
  });
});

const setup = () => {
  const customer = newConferenceParticipant(
    id(70),
    { memberId: null, userWorkspaceId: null, sessionId: null, name: '' },
    `CA${'1'.repeat(32)}`,
  );
  const agent = newConferenceParticipant(
    id(71),
    {
      memberId: id(1),
      userWorkspaceId: id(11),
      sessionId: id(111),
      name: 'Original',
    },
    `CA${'2'.repeat(32)}`,
  );
  agent.dispatch = 'submitted';
  customer.joinedAt = now;
  agent.joinedAt = now;
  const state = newVoiceConference(customer, agent, id(10));
  state.startedAt = now;
  const call = {
    id: id(20),
    state,
    now,
    direction: 'inbound',
    callerId: '+525514552571',
    recordId: id(30),
  };
  const reserve = jest.fn(async () => true);
  const save = jest.fn();
  const authorize = jest.fn(async () => actor);
  const crmRead = jest.fn(async () => {
    throw new ForbiddenException();
  });
  const store = {
    withConference: jest.fn(async (_voice, callId, operation) => {
      if (callId !== call.id) throw new ForbiddenException();
      return operation(call, {});
    }),
    reserve,
    save,
  } as unknown as InconnectVoiceConferenceStore;
  const agents = {
    authorize,
    agents: jest.fn(async () => [
      { memberId: id(1), userWorkspaceId: id(11), name: 'Original' },
      target,
    ]),
    eligible: jest.fn(async () => id(112)),
  } as unknown as InconnectVoiceConferenceAgentsService;
  const sessions = {
    canReceiveOffer: jest.fn(async () => true),
  } as unknown as InconnectVoiceInboundSessionService;
  const directory = {
    query: crmRead,
  } as unknown as InconnectVoiceDirectoryService;
  const recording = {
    plan: jest.fn(),
    attest: jest.fn(),
    liveView: jest.fn().mockResolvedValue(null),
  };
  return {
    recording,
    call,
    state,
    reserve,
    save,
    authorize,
    crmRead,
    request: {} as Request,
    service: new InconnectVoiceConferenceService(
      store,
      agents,
      sessions,
      directory,
      recording as unknown as VoiceRecordingCaptureService,
    ),
  };
};

describe('Voice V3 conference authorization and commands', () => {
  it.each([
    ['inbound', 'false'],
    ['inbound', 'true'],
    ['outbound', 'false'],
    ['outbound', 'true'],
  ] as const)(
    'establishes an unlinked %s conference before consent with recording %s',
    async (direction, recordingAdmission) => {
      const env = jest.replaceProperty(process, 'env', {
        ...process.env,
        INCONNECT_VOICE_RECORDING_ADMISSION: recordingAdmission,
      });
      try {
        const { service, recording } = setup();
        const query = jest.fn().mockResolvedValue([]);
        const callId = id(95);
        const rootSid = `CA${'9'.repeat(32)}`;
        const admission = service.admission(pilot, callId, direction, rootSid, {
          memberId: actor.workspaceMemberId,
          userWorkspaceId: actor.userWorkspaceId,
          sessionId: id(111),
          name: 'Original',
        });

        if (!admission) throw new Error('Conference admission missing');
        expect(
          await admission.initialize({ query } as unknown as EntityManager),
        ).toBe(true);
        const [storedId, storedState] = query.mock.calls[0][1];
        expect(storedId).toBe(callId);
        expect(JSON.parse(storedState)).toMatchObject({
          rootSid,
          startedAt: null,
        });
        expect(JSON.parse(storedState)).not.toHaveProperty('recording');
        expect(admission.xml).toContain('<Response><Dial ');
        expect(admission.xml).toContain(
          'inconnect-' + callId + '</Conference>',
        );
        expect(admission.xml.match(/record="do-not-record"/g)).toHaveLength(2);
        expect(admission.xml).not.toContain('recording-hook');
        expect(recording.plan).not.toHaveBeenCalled();
        expect(recording.attest).not.toHaveBeenCalled();
        expect(recording.liveView).not.toHaveBeenCalled();
      } finally {
        env.restore();
      }
    },
  );

  it('rejects a valid pilot user who is not a participant', async () => {
    const { service, call, request, authorize } = setup();
    authorize.mockResolvedValue({
      workspaceMemberId: id(9),
      userWorkspaceId: id(12),
    });
    await expect(service.status(request, pilot, call.id)).rejects.toThrow();
    await expect(
      service.command(request, pilot, call.id, {
        action: 'hold',
        commandId: id(80),
      }),
    ).rejects.toThrow();
  });

  it('uses the reservation result and records only one transfer for retries of the same command', async () => {
    const { service, state, call, request, reserve, save } = setup();
    const command = {
      action: 'transfer',
      commandId: id(80),
      target: target.userWorkspaceId,
      mode: 'direct',
    } as const;
    reserve.mockResolvedValueOnce(false);
    await expect(
      service.command(request, pilot, call.id, command),
    ).rejects.toThrow();
    expect(state.transfers).toHaveLength(0);
    expect(save).not.toHaveBeenCalled();
    await service.command(request, pilot, call.id, command);
    await service.command(request, pilot, call.id, command);
    await expect(
      service.command(request, pilot, call.id, {
        ...command,
        commandId: id(81),
      }),
    ).rejects.toThrow();
    expect(state.transfers).toHaveLength(1);
    expect(reserve).toHaveBeenCalledTimes(2);
  });

  it('serializes Hold and Resume intent and ignores replay of completed Hold', async () => {
    const { service, state, call, request } = setup();
    const hold = { action: 'hold', commandId: id(80) } as const;
    await service.command(request, pilot, call.id, hold);
    await expect(
      service.command(request, pilot, call.id, {
        action: 'resume',
        commandId: id(81),
      }),
    ).rejects.toThrow();
    state.hold = true;
    state.pendingHold = null;
    await service.command(request, pilot, call.id, {
      action: 'resume',
      commandId: id(81),
    });
    state.hold = false;
    state.pendingHold = null;
    await service.command(request, pilot, call.id, hold);
    expect(state.pendingHold).toBeNull();
  });

  it('redacts CRM for the authorized recipient and rejects the wrong registered session', async () => {
    const { service, state, call, request, authorize, crmRead } = setup();
    await service.command(request, pilot, call.id, {
      action: 'transfer',
      target: id(12),
      commandId: id(80),
      mode: 'assisted',
    });
    const recipient = state.participants[2];
    state.hold = true;
    state.transfers[0].phase = 'offering';
    authorize.mockResolvedValue({
      workspaceMemberId: id(2),
      userWorkspaceId: id(12),
    });
    await expect(
      service.offer(request, pilot, call.id, recipient.id, id(112)),
    ).resolves.toMatchObject({
      status: 'ringing',
      recordId: null,
      name: null,
      mode: 'assisted',
      number: '+525514552571',
    });
    expect(crmRead).toHaveBeenCalledTimes(1);
    await expect(
      service.offer(request, pilot, call.id, recipient.id, id(113), 'accept'),
    ).rejects.toThrow();
    expect(recipient.decision).toBeNull();
  });
});
