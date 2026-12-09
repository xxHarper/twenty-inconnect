import { ForbiddenException } from '@nestjs/common';

import { type Request } from 'express';
import Twilio from 'twilio';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';

import { CreateInconnectVoiceLinesFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796839200000-create-inconnect-voice-lines';
import { type AccessTokenService } from 'src/engine/core-modules/auth/token/services/access-token.service';
import { type RedisClientService } from 'src/engine/core-modules/redis-client/redis-client.service';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { type InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';
import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { type CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { type CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import { InconnectVoiceCallStore } from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import { reserveVoiceInboundOffer } from 'src/modules/inconnect-voice/inconnect-voice-distribution.store';
import {
  getVoiceConnections,
  voiceChannelMode,
} from 'src/modules/inconnect-voice/inconnect-voice-lines.config';
import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';
import { readSignedVoiceWebhook } from 'src/modules/inconnect-voice/inconnect-voice-provider.service';

const id = (suffix: number) =>
  `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
const workspace = id(1);
const member = id(2);
const userWorkspaceId = id(3);
const user = id(4);
const otherAgent = id(5);
const account = `AC${'a'.repeat(32)}`;
const secondAccount = `AC${'b'.repeat(32)}`;
const firstNumber = '+12015550124';
const secondNumber = '+12015550125';
const thirdNumber = '+12015550126';
const inboundPath = '/auth/inconnect-voice/inbound';
const origin = 'https://voice.example.test';
const existingLine = {
  id: id(10),
  workspaceId: workspace,
  channelId: id(11),
  accountSid: account,
  applicationSid: `AP${'a'.repeat(32)}`,
  connectionKey: 'legacy',
  name: 'Digital',
  channelName: 'Sales',
  number: firstNumber,
  isActive: true,
  channelActive: true,
  inbound: true,
  outbound: true,
  revision: '1',
};
const alternateLine = {
  ...existingLine,
  id: id(12),
  channelId: id(13),
  accountSid: secondAccount,
  applicationSid: `AP${'b'.repeat(32)}`,
  connectionKey: 'secondary',
  number: secondNumber,
};
const sameAccountLine = {
  ...existingLine,
  id: id(14),
  applicationSid: `AP${'c'.repeat(32)}`,
  connectionKey: 'second-app',
  number: thirdNumber,
};

const verified = (number: string) => [
  { number, inbound: true, outbound: true },
];
const profiles = [
  { key: 'legacy', name: 'Legacy', verifiedNumbers: verified(firstNumber) },
  {
    key: 'secondary',
    name: 'Secondary',
    credentialsPrefix: 'INCONNECT_VOICE_CC02_B',
    verifiedNumbers: verified(secondNumber),
  },
  {
    key: 'second-app',
    name: 'Second App',
    credentialsPrefix: 'INCONNECT_VOICE_CC02_C',
    accountCredentialsPrefix: 'legacy',
    verifiedNumbers: verified(thirdNumber),
  },
];
const env = {
  INCONNECT_VOICE_LINE_MODE: 'channels',
  INCONNECT_VOICE_ACCOUNT_SID: account,
  INCONNECT_VOICE_API_KEY_SID: `SK${'a'.repeat(32)}`,
  INCONNECT_VOICE_API_KEY_SECRET: 'synthetic-token-secret-a',
  INCONNECT_VOICE_AUTH_TOKEN: 'synthetic-webhook-a',
  INCONNECT_VOICE_TWIML_APP_SID: existingLine.applicationSid,
  INCONNECT_VOICE_URL: `${origin}/auth/inconnect-voice/twiml`,
  INCONNECT_VOICE_CALLER_ID: firstNumber,
  INCONNECT_VOICE_ALLOWED_DESTINATION: '+12015550123',
  INCONNECT_VOICE_WORKSPACE_ID: workspace,
  INCONNECT_VOICE_USER_WORKSPACE_ID: userWorkspaceId,
  INCONNECT_VOICE_LEAD_OBJECT_ID: id(6),
  INCONNECT_VOICE_PHONE_FIELD_ID: id(7),
  INCONNECT_VOICE_ENABLE_OUTBOUND: 'true',
  INCONNECT_VOICE_ENABLE_INBOUND: 'true',
  INCONNECT_VOICE_INBOUND_NUMBER: firstNumber,
  INCONNECT_VOICE_INBOUND_TEST_SOURCE: '+12015550123',
  INCONNECT_VOICE_INBOUND_URL: origin + inboundPath,
  INCONNECT_VOICE_RECEIVE_USER_WORKSPACE_IDS: `${userWorkspaceId},${otherAgent}`,
  INCONNECT_VOICE_ROUND_ROBIN_USER_WORKSPACE_IDS: `${userWorkspaceId},${otherAgent}`,
  INCONNECT_VOICE_ENABLE_V3: 'true',
  INCONNECT_VOICE_V3_ENABLE_RECOVERY: 'true',
  INCONNECT_VOICE_V3_TEAM_ID: id(8),
  INCONNECT_VOICE_V3_USER_WORKSPACE_IDS: `${userWorkspaceId},${otherAgent}`,
  INCONNECT_VOICE_V3_HOLD_URL: `${origin}/hold`,
  INCONNECT_VOICE_CC02_CONNECTIONS: JSON.stringify(profiles),
  INCONNECT_VOICE_CC02_B_ACCOUNT_SID: secondAccount,
  INCONNECT_VOICE_CC02_B_API_KEY_SID: `SK${'b'.repeat(32)}`,
  INCONNECT_VOICE_CC02_B_API_KEY_SECRET: 'synthetic-token-secret-b',
  INCONNECT_VOICE_CC02_B_AUTH_TOKEN: 'synthetic-webhook-b',
  INCONNECT_VOICE_CC02_B_TWIML_APP_SID: alternateLine.applicationSid,
  INCONNECT_VOICE_CC02_C_TWIML_APP_SID: sameAccountLine.applicationSid,
};

const auth = {
  tokenType: JwtTokenTypeEnum.ACCESS,
  workspace: { id: workspace },
  user: { id: user },
  userWorkspaceId,
  workspaceMemberId: member,
  workspaceMember: { id: member, userId: user },
} as Request;

const webhook = (accountSid: string, number: string, secret: string) => {
  const params = {
    AccountSid: accountSid,
    To: number,
    CallSid: `CA${'a'.repeat(32)}`,
  };
  return {
    originalUrl: inboundPath,
    rawBody: Buffer.from(new URLSearchParams(params).toString()),
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature': Twilio.getExpectedTwilioSignature(
        secret,
        origin + inboundPath,
        params,
      ),
    },
  } as unknown as Request & { rawBody: Buffer };
};

describe('CC-02 Voice lines', () => {
  const previous = process.env;
  const dataSource = new DataSource({ type: 'postgres' });
  const query = jest.fn();
  const assertCurrentActor = jest.fn();
  const manager = { query } as unknown as EntityManager;
  const lines = new InconnectVoiceLinesService(
    dataSource,
    {
      assertCurrentActor,
    } as unknown as CommunicationChannelAuthorizationService,
    {
      requireAdministrator: async () => ({ workspaceId: workspace }),
    } as unknown as CommunicationChannelSettingsService,
  );

  beforeEach(() => {
    process.env = { ...env };
    query.mockReset();
    assertCurrentActor.mockReset().mockResolvedValue(undefined);
    jest.spyOn(dataSource, 'query').mockImplementation(query);
    jest
      .spyOn(dataSource, 'transaction')
      .mockImplementation(async (...args: unknown[]) =>
        (args[args.length - 1] as (manager: EntityManager) => Promise<unknown>)(
          manager,
        ),
      );
  });

  afterEach(() => {
    process.env = previous;
    jest.restoreAllMocks();
  });

  it('keeps opt-in explicit and resolves distinct applications and accounts', () => {
    expect(voiceChannelMode({})).toBe('legacy');
    const connections = getVoiceConnections();
    expect(
      connections.map(({ key, voice }) => [
        key,
        voice.accountSid,
        voice.applicationSid,
      ]),
    ).toEqual([
      ['legacy', account, existingLine.applicationSid],
      ['secondary', secondAccount, alternateLine.applicationSid],
      ['second-app', account, sameAccountLine.applicationSid],
    ]);
    expect(connections[1].voice.voiceUrl).toContain('?connection=secondary');
    expect(
      getVoiceConnections({
        ...env,
        INCONNECT_VOICE_CC02_C_TWIML_APP_SID: existingLine.applicationSid,
      }),
    ).toEqual([]);
    expect(
      getVoiceConnections({ ...env, INCONNECT_VOICE_LINE_MODE: 'typo' }),
    ).toEqual([]);
  });

  it('selects a single eligible line automatically and requires an explicit choice across channels', async () => {
    query.mockResolvedValue([existingLine]);
    await expect(lines.outbound(auth)).resolves.toMatchObject({
      voice: {
        callerId: firstNumber,
        accountSid: account,
        line: { id: existingLine.id },
      },
    });
    expect(query.mock.calls[0][0]).toMatch(
      /inconnectCommunicationChannelMember[\s\S]*inconnectCommercialTeamMembership/,
    );
    expect(query.mock.calls[0][1]).toEqual([workspace, member]);
    query.mockResolvedValue([existingLine, alternateLine, sameAccountLine]);
    await expect(lines.outbound(auth)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(lines.outbound(auth, alternateLine.id)).resolves.toMatchObject(
      {
        voice: { accountSid: secondAccount, callerId: secondNumber },
      },
    );
    query.mockResolvedValue([existingLine]);
    await expect(lines.outbound(auth, alternateLine.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    query.mockResolvedValue([]);
    await expect(lines.outbound(auth)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects invalid authority before reading the line table and evaluates workspace grants fresh', async () => {
    await expect(
      lines.outbound({
        ...auth,
        tokenType: JwtTokenTypeEnum.APPLICATION_ACCESS,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
    assertCurrentActor.mockRejectedValueOnce(new ForbiddenException());
    await expect(lines.outbound(auth)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValue([alternateLine]);
    await lines.outbound(auth, alternateLine.id);
    query.mockResolvedValue([]);
    await expect(lines.outbound(auth, alternateLine.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('reports setup pending without provider attestation, independent of administrative activation', async () => {
    process.env.INCONNECT_VOICE_CC02_CONNECTIONS = '[]';
    query
      .mockResolvedValueOnce([{ id: existingLine.channelId }])
      .mockResolvedValueOnce([existingLine]);
    const result = await lines.listSettings(auth, existingLine.channelId);
    expect(result.lines[0]).toMatchObject({
      isActive: true,
      readiness: { inbound: false, outbound: false },
    });
    expect(result.connections[0]).toEqual({
      key: 'legacy',
      name: 'Existing Voice connection',
      existingNumber: firstNumber,
    });
    query.mockResolvedValue([existingLine]);
    await expect(lines.outbound(auth)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('selects inbound by account and recipient and authenticates the canonical URL against that account', async () => {
    const valid = webhook(secondAccount, secondNumber, 'synthetic-webhook-b');
    query.mockResolvedValue([alternateLine]);
    const config = await lines.incoming(valid);
    expect(query.mock.calls[0][1]).toEqual([secondAccount, secondNumber]);
    expect(config.line).toMatchObject({ channelId: alternateLine.channelId });
    expect(readSignedVoiceWebhook(valid, config, config.inboundUrl).To).toBe(
      secondNumber,
    );
    const wrongSecret = webhook(
      secondAccount,
      secondNumber,
      'synthetic-webhook-a',
    );
    expect(() =>
      readSignedVoiceWebhook(wrongSecret, config, config.inboundUrl),
    ).toThrow(ForbiddenException);
    query.mockResolvedValue([{ ...alternateLine, channelActive: false }]);
    await expect(lines.incoming(valid)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    query.mockResolvedValue([{ ...alternateLine, inbound: false }]);
    await expect(lines.incoming(valid)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('uses connection-scoped registration and preserves origin after deactivation', async () => {
    query.mockResolvedValueOnce([existingLine, alternateLine, sameAccountLine]);
    await expect(lines.receptionOptions(auth)).resolves.toMatchObject({
      connections: [
        { key: 'legacy' },
        { key: 'secondary' },
        { key: 'second-app' },
      ],
    });
    query.mockResolvedValueOnce([alternateLine]);
    await expect(lines.reception(auth, 'secondary')).resolves.toMatchObject({
      connectionKey: 'secondary',
      accountSid: secondAccount,
      line: undefined,
    });
    query
      .mockResolvedValueOnce([
        {
          lineId: alternateLine.id,
          channelId: alternateLine.channelId,
          connectionKey: alternateLine.connectionKey,
          lineNumber: alternateLine.number,
          workspaceId: workspace,
          direction: 'inbound',
          accountSid: secondAccount,
          applicationSid: alternateLine.applicationSid,
        },
      ])
      .mockResolvedValueOnce([{ ...alternateLine, isActive: false }]);
    await expect(
      lines.existing(id(15), 'id', workspace),
    ).resolves.toMatchObject({
      ready: false,
      conference: {
        voice: { accountSid: secondAccount, line: { id: alternateLine.id } },
      },
    });
  });

  it('uses the same write for outbound reservation and live channel and record authority', async () => {
    query.mockResolvedValueOnce([alternateLine]);
    const { voice } = await lines.outbound(auth, alternateLine.id);
    query.mockResolvedValue([{ id: id(20) }]);
    const store = new InconnectVoiceCallStore(dataSource);
    const scope = {
      sql: 'call."recordId"=:permitted',
      parameters: { permitted: id(21) },
    };
    const attempt = {
      id: id(20),
      actorMemberId: member,
      workspaceId: workspace,
      recordId: id(21),
      destination: env.INCONNECT_VOICE_ALLOWED_DESTINATION,
      expiresAt: Date.now() + 20_000,
    };
    await expect(
      store.reserve(voice, attempt, 'Agent', scope, true),
    ).resolves.toBe(true);
    const reserve = query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO core."inconnectVoiceCall"'),
    );
    expect(reserve?.[0]).toMatch(
      /line\.outbound[\s\S]*inconnectCommunicationChannelMember/,
    );
    expect(reserve?.[1]).toEqual(
      expect.arrayContaining([
        alternateLine.id,
        alternateLine.channelId,
        'secondary',
        secondAccount,
        secondNumber,
        id(21),
      ]),
    );
    await expect(
      store.claim(voice, attempt, `CA${'a'.repeat(32)}`, scope),
    ).resolves.toBe(true);
    expect(query.mock.calls[query.mock.calls.length - 1]?.[0]).toContain(
      'AND "lineId"=$11',
    );
  });

  it('reserves inbound once per account and root, applying channel and candidate Record Access before creating the offer', async () => {
    query.mockResolvedValueOnce([alternateLine]);
    const config = await lines.incoming(
      webhook(secondAccount, secondNumber, 'synthetic-webhook-b'),
    );
    const candidate = {
      actorLabel: 'Agent',
      actorMemberId: member,
      userWorkspaceId,
      sessionId: id(22),
      recordScope: {
        sql: 'call."recordId"=:permitted',
        parameters: { permitted: id(23) },
      },
    };
    const plan = {
      reason: 'owner-or-team' as const,
      owner: candidate,
      recordId: id(23),
      routeScope: { sql: 'TRUE', parameters: {} },
    };
    const call = id(24);
    const root = `CA${'a'.repeat(32)}`;
    query
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: call }])
      .mockResolvedValue([]);
    await expect(
      reserveVoiceInboundOffer(
        manager,
        dataSource.driver,
        config,
        call,
        root,
        plan,
        async () => true,
      ),
    ).resolves.toMatchObject({ actorMemberId: member });
    expect(query.mock.calls[2][1]).toEqual([`${secondAccount}:${root}`]);
    expect(query.mock.calls[5][0]).toContain('line.inbound');
    expect(query.mock.calls[5][0]).toContain('call."recordId"=$21');
    expect(query.mock.calls[5][1]).toEqual(
      expect.arrayContaining([
        alternateLine.id,
        alternateLine.channelId,
        id(23),
      ]),
    );
    query
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: call }]);
    await expect(
      reserveVoiceInboundOffer(
        manager,
        dataSource.driver,
        config,
        id(25),
        root,
        plan,
        async () => true,
      ),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('issues and renews distinct account-bound Device tokens and rejects a duplicate lease', async () => {
    const leases = new Map<string, string>();
    const redis = {
      getClient: () => ({
        get: async (key: string) => leases.get(key) ?? null,
        set: async (key: string, value: string) => {
          if (leases.has(key)) return null;
          leases.set(key, value);
          return 'OK';
        },
        eval: async (
          _script: string,
          _keys: number,
          key: string,
          old: string,
          replacement: string,
        ) => {
          if (leases.get(key) !== old) return 0;
          leases.set(key, replacement);
          return 1;
        },
      }),
    };
    const sessions = new InconnectVoiceInboundSessionService(
      redis as unknown as RedisClientService,
      {
        encryptVersioned: (value: string) => value,
        decryptVersionedOrThrow: (value: string) => value,
      } as unknown as SecretEncryptionService,
      {
        rolePermissions: async () => ({}),
      } as unknown as InconnectVoiceDirectoryService,
      {
        validateTokenByRequest: async () => auth,
      } as unknown as AccessTokenService,
      {
        withReservationAuthority: async (
          _workspace: string,
          action: () => Promise<unknown>,
        ) => action(),
      } as unknown as InconnectVoiceCallStore,
      lines,
    );
    const request = Object.assign({} as Request, auth, {
      headers: { authorization: 'Bearer synthetic-session' },
    });
    query.mockResolvedValue([existingLine, alternateLine, sameAccountLine]);
    const [first, second, sameAccount] = await Promise.all(
      ['legacy', 'secondary', 'second-app'].map((key) =>
        lines.reception(auth, key),
      ),
    );
    const firstLease = await sessions.start(request, first);
    const secondLease = await sessions.start(request, second);
    const thirdLease = await sessions.start(request, sameAccount);
    const payload = (token: string) =>
      JSON.parse(
        Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
      );
    expect(payload(firstLease.token)).toMatchObject({
      sub: account,
      grants: { voice: { incoming: { allow: true } } },
    });
    expect(payload(secondLease.token)).toMatchObject({ sub: secondAccount });
    expect(payload(thirdLease.token).grants.identity).not.toEqual(
      payload(firstLease.token).grants.identity,
    );
    await expect(sessions.start(request, second)).rejects.toThrow(
      'already exists',
    );
    await expect(
      sessions.update(request, first, secondLease.id, 'registered', true),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const refreshed = await sessions.update(
      request,
      second,
      secondLease.id,
      'registered',
      true,
    );
    expect(refreshed.token && payload(refreshed.token)).toMatchObject({
      sub: secondAccount,
      grants: { identity: payload(secondLease.token).grants.identity },
    });
    expect(leases.size).toBe(3);
  });

  it('adds nullable history attribution without rewriting old calls and guards down', async () => {
    const command = new CreateInconnectVoiceLinesFastInstanceCommand();
    const runner = { query } as unknown as QueryRunner;
    await command.up(runner);
    const up = query.mock.calls.map(([sql]) => String(sql)).join('\n');
    expect(up).toContain('UNIQUE ("accountSid", number)');
    expect(up).toContain('FOREIGN KEY ("channelId", "workspaceId")');
    expect(up).toContain('ADD COLUMN "lineId" uuid');
    expect(up).not.toMatch(
      /UPDATE core\."inconnectVoiceCall"|TRUNCATE|DELETE FROM/i,
    );
    await command.down(runner);
    expect(query.mock.calls[query.mock.calls.length - 1]?.[0]).toMatch(
      /LOCK TABLE[\s\S]*RAISE EXCEPTION[\s\S]*DROP COLUMN "lineId"/,
    );
  });
});
