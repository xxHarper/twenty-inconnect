import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { type Request } from 'express';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type VoiceAuthContext } from 'src/modules/inconnect-voice/inconnect-voice-actor';
import { requireCommunicationChannelActor } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import {
  getInconnectVoiceConfig,
  getVoiceInboundConfig,
  type VoiceInboundConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-config';
import { getVoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  getVoiceConnections,
  voiceChannelMode,
  voiceConnectionKey,
  voiceLineNumber,
} from 'src/modules/inconnect-voice/inconnect-voice-lines.config';
import {
  VOICE_LINE,
  voiceLineAllows,
} from 'src/modules/inconnect-voice/inconnect-voice-lines.sql';
import { isTwilioCallSid } from 'src/modules/inconnect-voice/inconnect-voice-lifecycle';

const CONNECTION = 'core."inconnectVoiceConnection"';
const CALL = 'core."inconnectVoiceCall"';
const uuid = z.string().uuid();
const lineValues = {
  name: z.string().trim().min(1).max(100),
  number: voiceLineNumber,
  connectionKey: voiceConnectionKey,
  isActive: z.boolean(),
  inbound: z.boolean(),
  outbound: z.boolean(),
};

export const voiceLineInput = z.object(lineValues).strict();
export const voiceLineUpdate = z
  .object({
    ...lineValues,
    revision: z.string().regex(/^[1-9][0-9]{0,18}$/),
  })
  .strict();

type Line = z.infer<typeof voiceLineInput> & {
  id: string;
  channelId: string;
  workspaceId: string;
  accountSid: string;
  applicationSid: string;
  revision: string;
  channelActive: boolean;
  channelName: string;
};

const unavailable = () => new ForbiddenException('Voice line is unavailable');
const directionAllowed = (line: Line, direction: 'outbound' | 'inbound') =>
  line.channelActive && line.isActive && line[direction];

const publicLine = (
  line: Line,
  readiness: { inbound: boolean; outbound: boolean },
) => ({
  id: line.id,
  name: line.name,
  number: line.number,
  channelId: line.channelId,
  connectionKey: line.connectionKey,
  isActive: line.isActive,
  inbound: line.inbound,
  outbound: line.outbound,
  revision: line.revision,
  readiness,
});

@Injectable()
export class InconnectVoiceLinesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly channels: CommunicationChannelAuthorizationService,
    private readonly settings: CommunicationChannelSettingsService,
  ) {}

  private async rows(
    where: string,
    values: unknown[],
    manager: DataSource | EntityManager = this.dataSource,
  ) {
    return manager.query<Line[]>(
      `
      SELECT line.*, channel.name AS "channelName", channel."isActive" AS "channelActive"
      FROM ${VOICE_LINE} line
      JOIN core."inconnectCommunicationChannel" channel ON channel.id=line."channelId"
        AND channel."workspaceId"=line."workspaceId"
      WHERE ${where} ORDER BY channel.name, line.name, line.id
    `,
      values,
    );
  }

  private connection(line: Line) {
    return getVoiceConnections().find(
      ({ key, voice }) =>
        key === line.connectionKey &&
        voice.workspaceId === line.workspaceId &&
        voice.accountSid === line.accountSid &&
        voice.applicationSid === line.applicationSid,
    );
  }

  private readiness(line: Line) {
    const connection = this.connection(line);
    const verified = connection?.verifiedNumbers.find(
      ({ number }) => number === line.number,
    );
    const conference =
      connection?.reception && getVoiceConferenceConfig(connection.reception);
    return {
      inbound: Boolean(
        verified?.inbound &&
        connection?.reception?.inboundEnabled &&
        connection.reception.distribution &&
        conference?.enabled &&
        conference.recover &&
        connection.reception.source !== line.number,
      ),
      outbound: Boolean(verified?.outbound && connection?.voice.enabled),
    };
  }

  private config(
    line: Line,
    direction: 'outbound' | 'inbound',
    historical = false,
  ) {
    const connection = this.connection(line);
    const ready =
      directionAllowed(line, direction) && this.readiness(line)[direction];
    if (!connection || (!historical && !ready)) return null;
    const context = {
      line: {
        id: line.id,
        channelId: line.channelId,
        connectionKey: line.connectionKey,
        number: line.number,
        name: line.name,
        channelName: line.channelName,
      },
      connectionKey: line.connectionKey,
      lineDirection: direction,
    };
    const voice = { ...connection.voice, ...context, callerId: line.number };
    const reception = connection.reception && {
      ...connection.reception,
      ...voice,
      receiver: line.number,
    };
    return {
      voice,
      reception,
      conference: reception && getVoiceConferenceConfig(reception),
      ready,
    };
  }

  async listSettings(request: Request, channelId: string) {
    const actor = await this.settings.requireAdministrator(request);
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await this.channels.assertCurrentActor(manager, actor);
      const [channel] = await manager.query(
        'SELECT id FROM core."inconnectCommunicationChannel" WHERE id=$1 AND "workspaceId"=$2',
        [channelId, actor.workspaceId],
      );
      if (!channel) throw new NotFoundException();
      const rows = await this.rows(
        'line."workspaceId"=$1 AND line."channelId"=$2',
        [actor.workspaceId, channelId],
        manager,
      );
      return {
        lines: rows.map((line) => publicLine(line, this.readiness(line))),
        connections: getVoiceConnections()
          .filter(({ voice }) => voice.workspaceId === actor.workspaceId)
          .map(({ key, name, voice, reception }) => ({
            key,
            name,
            existingNumber:
              key === 'legacy' && reception?.receiver === voice.callerId
                ? voice.callerId
                : null,
          })),
      };
    });
  }

  async save(
    request: Request,
    channelId: string,
    input: z.infer<typeof voiceLineInput>,
    existing?: { id: string; revision: string },
  ) {
    const actor = await this.settings.requireAdministrator(request);
    const connection = getVoiceConnections().find(
      ({ key, voice }) =>
        key === input.connectionKey && voice.workspaceId === actor.workspaceId,
    );
    if (!connection)
      throw new UnprocessableEntityException('Voice connection is unavailable');

    try {
      await this.dataSource.transaction(async (manager) => {
        await this.channels.assertCurrentActor(manager, actor);
        const [channel] = await manager.query(
          'SELECT id FROM core."inconnectCommunicationChannel" WHERE id=$1 AND "workspaceId"=$2 FOR UPDATE',
          [channelId, actor.workspaceId],
        );
        if (!channel) throw new NotFoundException();
        const { accountSid, applicationSid } = connection.voice;
        await manager.query(
          `
          INSERT INTO ${CONNECTION} ("workspaceId","connectionKey","accountSid","applicationSid")
          VALUES ($1,$2,$3,$4) ON CONFLICT ("workspaceId","connectionKey") DO NOTHING
        `,
          [actor.workspaceId, input.connectionKey, accountSid, applicationSid],
        );

        const values = [
          actor.workspaceId,
          channelId,
          input.connectionKey,
          accountSid,
          applicationSid,
          input.name,
          input.number,
          input.isActive,
          input.inbound,
          input.outbound,
          actor.workspaceMemberId,
        ];
        if (!existing) {
          await manager.query(
            `
            INSERT INTO ${VOICE_LINE} ("workspaceId","channelId","connectionKey","accountSid","applicationSid",
              name,number,"isActive",inbound,outbound,"updatedByWorkspaceMemberId")
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          `,
            values,
          );
          return;
        }
        const [result] = await manager.query(
          `
          WITH changed AS (
            UPDATE ${VOICE_LINE} SET "connectionKey"=$3,"accountSid"=$4,"applicationSid"=$5,
              name=$6,number=$7,"isActive"=$8,inbound=$9,outbound=$10,
              "updatedByWorkspaceMemberId"=$11,"updatedAt"=clock_timestamp(),revision=revision+1
            WHERE "workspaceId"=$1 AND "channelId"=$2 AND id=$12 AND revision::text=$13
            RETURNING id
          ) SELECT id FROM changed
        `,
          [...values, existing.id, existing.revision],
        );
        if (!result) throw new ConflictException('Voice line changed');
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        ['23503', '23505'].includes(error.driverError?.code)
      )
        throw new ConflictException(
          'Voice line conflicts with an existing resource or call',
        );
      throw error;
    }
    return this.listSettings(request, channelId);
  }

  async eligible(request: VoiceAuthContext, direction: 'inbound' | 'outbound') {
    const actor = requireCommunicationChannelActor(request);
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await this.channels.assertCurrentActor(manager, actor);
      const rows = await this.rows(
        `line."workspaceId"=$1 AND ${voiceLineAllows('line.id', '$1', '$2', direction, direction === 'inbound')}`,
        [actor.workspaceId, actor.workspaceMemberId],
        manager,
      );
      return rows.filter((line) => {
        if (!this.readiness(line)[direction]) return false;
        if (direction === 'outbound') return true;
        const reception = this.connection(line)?.reception;
        return Boolean(
          reception &&
          getVoiceConferenceConfig(reception)?.members.includes(
            actor.userWorkspaceId,
          ),
        );
      });
    });
  }

  async outbound(request: VoiceAuthContext, selected?: string) {
    const lines = await this.eligible(request, 'outbound');
    const line = selected
      ? lines.find(({ id }) => id === selected)
      : lines.length === 1
        ? lines[0]
        : undefined;
    const config = line && this.config(line, 'outbound');
    if (!config) throw unavailable();
    return config;
  }

  async allows(
    config: VoiceInboundConfig,
    actor: UserWorkspaceAuthContext,
    manager: DataSource | EntityManager = this.dataSource,
  ) {
    if (!config.line) return true;
    if (voiceChannelMode() !== 'channels') return false;
    if (actor.workspace.id !== config.workspaceId) return false;
    const connection = getVoiceConferenceConfig(config);
    if (!connection?.members.includes(actor.userWorkspaceId)) return false;
    const [result] = await manager.query(
      `SELECT ${voiceLineAllows('$1', '$2', '$3', config.lineDirection ?? 'inbound', true)} AS eligible`,
      [config.line.id, config.workspaceId, actor.workspaceMemberId],
    );
    return result?.eligible === true;
  }

  async receptionOptions(request: Request) {
    if (voiceChannelMode() === 'legacy')
      return { mode: 'legacy', connections: [] };
    const lines = await this.eligible(request, 'inbound');
    const eligible = new Set(lines.map(({ connectionKey }) => connectionKey));
    return {
      mode: 'channels',
      connections: getVoiceConnections()
        .filter(({ key }) => eligible.has(key))
        .map(({ key, name }) => ({ key, name })),
    };
  }

  async reception(request: Request, key?: string) {
    if (voiceChannelMode() === 'legacy' && !key) {
      const config = getVoiceInboundConfig();
      if (config) return config;
    }
    if (voiceChannelMode() !== 'channels' || !key) throw unavailable();
    const lines = await this.eligible(request, 'inbound');
    const line = lines.find(({ connectionKey }) => connectionKey === key);
    const config = line && this.config(line, 'inbound');
    if (!config?.reception) throw unavailable();
    // Registration is for the connection. An offer is always rechecked against its actual line.
    return { ...config.reception, line: undefined, lineDirection: undefined };
  }

  retireReception(request: Request, key?: string): VoiceInboundConfig {
    const actor = requireCommunicationChannelActor(request);
    const connection = key
      ? getVoiceConnections().find((entry) => entry.key === key)?.reception
      : getVoiceInboundConfig();
    if (!connection || connection.workspaceId !== actor.workspaceId)
      throw unavailable();
    // Revocation still permits the holder of the matching lease to release it.
    return key ? { ...connection, connectionKey: key } : connection;
  }

  async incoming(
    request: Request & { rawBody?: Buffer },
  ): Promise<VoiceInboundConfig> {
    if (voiceChannelMode() === 'legacy') {
      const config = getVoiceInboundConfig();
      if (config) return config;
    } else {
      const params = this.webhookHints(request);
      const to = params.get('To');
      const account = params.get('AccountSid');
      if (
        to &&
        voiceLineNumber.safeParse(to).success &&
        /^AC[0-9a-f]{32}$/.test(account ?? '')
      ) {
        const lines = await this.rows(
          'line."accountSid"=$1 AND line.number=$2',
          [account, to],
        );
        const config = lines.length === 1 && this.config(lines[0], 'inbound');
        if (config && config.reception) return config.reception;
      }
    }
    throw unavailable();
  }

  webhookHints(request: Request & { rawBody?: Buffer }) {
    return new URLSearchParams(
      request.rawBody?.subarray(0, 16_384).toString('utf8'),
    );
  }

  async existing(
    id: string,
    by: 'id' | 'root' = 'id',
    workspaceId?: string,
    accountSid?: string,
  ) {
    if (!(by === 'root' ? isTwilioCallSid(id) : uuid.safeParse(id).success))
      return null;
    const selector = {
      id: 'call.id=$1',
      root: `EXISTS (SELECT FROM core."inconnectVoiceCallLeg" leg WHERE leg."callId"=call.id AND leg."providerCallSid"=$1 AND leg.kind IN ('caller','browser'))`,
    }[by];
    const rows = await this.dataSource.query<
      {
        lineId: string | null;
        channelId: string | null;
        connectionKey: string | null;
        lineNumber: string | null;
        direction: 'outbound' | 'inbound';
        workspaceId: string;
        accountSid: string;
        applicationSid: string;
      }[]
    >(
      `SELECT to_jsonb(call)->>'lineId' AS "lineId", to_jsonb(call)->>'channelId' AS "channelId",
         to_jsonb(call)->>'connectionKey' AS "connectionKey", to_jsonb(call)->>'lineNumber' AS "lineNumber",
         call.direction, call."workspaceId", call."accountSid", call."applicationSid"
       FROM ${CALL} call WHERE ${selector} AND ($2::uuid IS NULL OR call."workspaceId"=$2) AND ($3::text IS NULL OR call."accountSid"=$3) LIMIT 2`,
      [id, workspaceId ?? null, accountSid ?? null],
    );
    if (rows.length !== 1) return null;
    const row = rows[0];
    if (row.lineId) {
      const [line] = await this.rows(
        `line.id=$1 AND line."workspaceId"=$2 AND line."channelId"=$3
          AND line."connectionKey"=$4 AND line."accountSid"=$5 AND line."applicationSid"=$6 AND line.number=$7`,
        [
          row.lineId,
          row.workspaceId,
          row.channelId,
          row.connectionKey,
          row.accountSid,
          row.applicationSid,
          row.lineNumber,
        ],
      );
      return line ? this.config(line, row.direction, true) : null;
    }
    if (row.channelId || row.connectionKey || row.lineNumber) return null;
    const voice = getInconnectVoiceConfig();
    if (
      !voice ||
      voice.workspaceId !== row.workspaceId ||
      voice.accountSid !== row.accountSid ||
      voice.applicationSid !== row.applicationSid
    )
      return null;
    const reception = getVoiceInboundConfig();
    return {
      voice,
      reception,
      conference: reception && getVoiceConferenceConfig(reception),
      ready: true,
    };
  }

  async recoveryConfigs() {
    const voice = getVoiceInboundConfig();
    const legacy = voice && getVoiceConferenceConfig(voice);
    const lines = await this.rows(
      `line.id IN (
        SELECT call."lineId" FROM ${CALL} call
        WHERE call."lineId" IS NOT NULL AND call."conferenceDueAt" <= clock_timestamp()
        UNION
        SELECT call."lineId" FROM core."inconnectVoiceRecording" segment
        JOIN ${CALL} call ON call.id=segment."callId" AND call."workspaceId"=segment."workspaceId"
        WHERE call."lineId" IS NOT NULL AND segment."nextAttemptAt" <= clock_timestamp()
          AND (segment.ingestion IN ('pending','fetching') OR segment.capture='processing'
            OR (segment.capture IN ('starting','stopping','uncertain','recording') AND call.status='finished'))
      )`,
      [],
    );
    return [
      ...(legacy ? [legacy] : []),
      ...lines.flatMap((line) => {
        const conference = this.config(line, 'outbound', true)?.conference;
        return conference ? [conference] : [];
      }),
    ];
  }
}
