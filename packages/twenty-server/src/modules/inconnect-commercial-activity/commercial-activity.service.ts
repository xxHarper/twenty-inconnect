import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { type Request } from 'express';
import {
  DataSource,
  type ObjectLiteral,
  type SelectQueryBuilder,
} from 'typeorm';

import { CommonFindOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-find-one-query-runner.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  type CommunicationChannelReadOption,
  readCommunicationChannelOptions,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-read-options';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import {
  COMMERCIAL_ACTIVITY_PAGE_SIZE,
  type CommercialActivityCursor,
  compareCommercialActivity,
  encodeCommercialActivityCursor,
} from 'src/modules/inconnect-commercial-activity/commercial-activity-cursor';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { messagingChannelsActivated } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { selectVoiceCommercialMetrics } from 'src/modules/inconnect-voice/inconnect-voice-commercial-activity';
import { InconnectVoiceService } from 'src/modules/inconnect-voice/inconnect-voice.service';

type CommercialActivityScope = {
  request: Request;
  authContext: UserWorkspaceAuthContext;
  objectMetadataId: string;
  recordId: string;
};

type Unreadable = { state: 'unavailable' | 'denied' | 'error' };
type Available<Data> = { state: 'available'; data: Data };
type Source<Data> = Available<Data> | Unreadable;
type ActivityRead<Data> = {
  result: Data;
  channels: CommunicationChannelReadOption[];
};
type ActivityChannel = CommercialActivityCursor['channel'];

type WhatsappMetrics = {
  total: number;
  inbound: number;
  outbound: number;
  failed: number;
  lastActivityAt: string | null;
};

type ActivityRow = Omit<CommercialActivityCursor, 'communicationChannelId'> & {
  direction: 'inbound' | 'outbound';
  status: string;
  durationSeconds: number | null;
};

const available = <Data>(data: Data): Available<Data> => ({
  state: 'available',
  data,
});

// Keep six fractional digits through the cursor. Date would round down to ms.
const utcText = (timestamp: string) =>
  `to_char(${timestamp} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const lastActivitySql = utcText('MAX("occurredAt")');
const email = { state: 'unavailable' } as const;

const activityChannels = (
  voice: Source<ActivityRead<unknown>>,
  whatsapp: Source<ActivityRead<unknown>>,
) => {
  const channels = [voice, whatsapp].flatMap((source) =>
    source.state === 'available' ? source.data.channels : [],
  );

  return Array.from(
    new Map(channels.map((channel) => [channel.id, channel])).values(),
  );
};

@Injectable()
export class CommercialActivityService {
  private readonly logger = new Logger(CommercialActivityService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly findOne: CommonFindOneQueryRunnerService,
    private readonly workspaceCache: WorkspaceCacheService,
    private readonly messagingAuthorization: InconnectMessagingAuthorizationService,
    private readonly voice: InconnectVoiceService,
  ) {}

  async assertRecordReadable({
    authContext,
    objectMetadataId,
    recordId,
  }: CommercialActivityScope) {
    const workspaceId = authContext.workspace.id;
    const { flatObjectMetadataMaps, flatFieldMetadataMaps } =
      await this.workspaceCache.getOrRecompute(workspaceId, [
        'flatObjectMetadataMaps',
        'flatFieldMetadataMaps',
      ]);
    const object = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectMetadataId,
      flatEntityMaps: flatObjectMetadataMaps,
    });

    if (
      !object?.isActive ||
      object.workspaceId !== workspaceId ||
      object.isSystem ||
      object.isRemote
    ) {
      throw new ForbiddenException();
    }

    const { results } = await this.findOne.execute(
      { filter: { id: { eq: recordId } }, selectedFields: { id: true } },
      {
        authContext,
        flatObjectMetadata: object,
        flatObjectMetadataMaps,
        flatFieldMetadataMaps,
        objectIdByNameSingular: buildObjectIdByNameMaps(flatObjectMetadataMaps)
          .idByNameSingular,
      },
    );

    if (results.id !== recordId) throw new ForbiddenException();
  }

  async summary(scope: CommercialActivityScope, channelId?: string) {
    const [voice, whatsapp] = await Promise.all([
      this.readVoice(scope, channelId, async (query) => {
        const result = await selectVoiceCommercialMetrics(
          query,
          lastActivitySql,
        );

        if (!result) throw new Error('Missing Voice aggregate');

        return {
          ...result,
          durationSeconds: result.total === 0 ? '0' : result.durationSeconds,
        };
      }),
      this.readWhatsapp(scope, channelId, async (query) => {
        const result = await query
          .select('COUNT(*)::int', 'total')
          .addSelect(
            `COUNT(*) FILTER (WHERE direction = 'inbound')::int`,
            'inbound',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE direction = 'outbound')::int`,
            'outbound',
          )
          .addSelect(
            `COUNT(*) FILTER (WHERE direction = 'outbound' AND status = 'FAILED')::int`,
            'failed',
          )
          .addSelect(lastActivitySql, 'lastActivityAt')
          .getRawOne<WhatsappMetrics>();

        if (!result) throw new Error('Missing WhatsApp aggregate');

        return result;
      }),
    ]);
    const dates = [
      voice.state === 'available' ? voice.data.result.lastActivityAt : null,
      whatsapp.state === 'available'
        ? whatsapp.data.result.lastActivityAt
        : null,
    ].filter((value): value is string => value !== null);

    return {
      voice: voice.state === 'available' ? available(voice.data.result) : voice,
      whatsapp:
        whatsapp.state === 'available'
          ? available(whatsapp.data.result)
          : whatsapp,
      email,
      channels: activityChannels(voice, whatsapp),
      lastActivityAt: dates.sort().pop() ?? null,
    };
  }

  async history(
    scope: CommercialActivityScope,
    cursor?: CommercialActivityCursor,
    channelId?: string,
  ) {
    const [voice, whatsapp] = await Promise.all([
      this.readVoice(scope, channelId, (query) =>
        this.page(query, 'voice', cursor),
      ),
      this.readWhatsapp(scope, channelId, (query) =>
        this.page(query, 'whatsapp', cursor),
      ),
    ]);
    const rows = [
      ...(voice.state === 'available' ? voice.data.result : []),
      ...(whatsapp.state === 'available' ? whatsapp.data.result : []),
    ].sort(compareCommercialActivity);
    const page = rows.slice(0, COMMERCIAL_ACTIVITY_PAGE_SIZE);
    const last = page[page.length - 1];

    // Keep the cursor at the current position when one source errors. Moving
    // past a partial page could skip recovering rows from that source.
    return {
      voice: voice.state,
      whatsapp: whatsapp.state,
      email: email.state,
      channels: activityChannels(voice, whatsapp),
      rows: page,
      nextCursor:
        last &&
        voice.state !== 'error' &&
        whatsapp.state !== 'error' &&
        rows.length > COMMERCIAL_ACTIVITY_PAGE_SIZE
          ? encodeCommercialActivityCursor({
              ...last,
              communicationChannelId: channelId,
            })
          : null,
    };
  }

  private async readVoice<Data>(
    scope: CommercialActivityScope,
    channelId: string | undefined,
    read: (query: SelectQueryBuilder<ObjectLiteral>) => Promise<Data>,
  ): Promise<Source<ActivityRead<Data>>> {
    try {
      const calls = await this.voice.commercialActivityQuery(
        scope.request,
        scope.objectMetadataId,
        scope.recordId,
      );

      return calls
        ? await this.readActivity(
            calls,
            scope.authContext.workspace.id,
            channelId,
            read,
          )
        : { state: 'unavailable' };
    } catch (error) {
      return this.readFailure('voice', error);
    }
  }

  private async readWhatsapp<Data>(
    { authContext, objectMetadataId, recordId }: CommercialActivityScope,
    channelId: string | undefined,
    read: (query: SelectQueryBuilder<ObjectLiteral>) => Promise<Data>,
  ): Promise<Source<ActivityRead<Data>>> {
    try {
      const scope = await this.messagingAuthorization.linkedActivityReadScope(
        authContext,
        objectMetadataId,
        'conversation',
      );

      if (scope.state !== 'available') return { state: scope.state };

      const messages = this.dataSource
        .createQueryBuilder()
        .from(InconnectMessagingConversationEntity, 'conversation')
        .innerJoin(
          InconnectMessagingMessageEntity,
          'message',
          'conversation.id = message."conversationId" AND conversation."workspaceId" = message."workspaceId" AND conversation."providerConnectionId" = message."providerConnectionId"',
        )
        .innerJoin(
          InconnectMessagingProviderConnectionEntity,
          'activity_sender',
          'activity_sender.id = conversation."providerConnectionId" AND activity_sender."workspaceId" = conversation."workspaceId"',
        )
        .where(
          'conversation."linkedRecordObjectMetadataId" = :objectMetadataId',
          { objectMetadataId },
        )
        .andWhere('conversation."linkedRecordId" = :recordId', { recordId })
        .select('message.id', 'id')
        .addSelect('LOWER(message.direction)', 'direction')
        .addSelect(
          'COALESCE(message."effectiveInboundAt", message."createdAt")',
          'occurredAt',
        )
        .addSelect(
          'COALESCE(message."outboundState", message.direction)',
          'status',
        )
        .addSelect('NULL::integer', 'durationSeconds')
        .addSelect(
          `CASE WHEN ${messagingChannelsActivated('conversation."workspaceId"')}
            THEN activity_sender."communicationChannelId" END`,
          'communicationChannelId',
        )
        .andWhere(scope.sql, scope.parameters);

      return await this.readActivity(
        messages,
        authContext.workspace.id,
        channelId,
        read,
      );
    } catch (error) {
      return this.readFailure('whatsapp', error);
    }
  }

  private readFailure(channel: ActivityChannel, error: unknown): Unreadable {
    if (error instanceof ForbiddenException) return { state: 'denied' };

    this.logger.warn(`Commercial Activity read failed for ${channel}`);

    return { state: 'error' };
  }

  private async readActivity<Data>(
    source: SelectQueryBuilder<ObjectLiteral>,
    workspaceId: string,
    channelId: string | undefined,
    read: (query: SelectQueryBuilder<ObjectLiteral>) => Promise<Data>,
  ) {
    const query = this.dataSource
      .createQueryBuilder()
      .addCommonTableExpression(source, 'activity')
      .from('activity', 'activity');

    if (channelId !== undefined)
      query.andWhere('activity."communicationChannelId" = :activityChannelId', {
        activityChannelId: channelId,
      });

    const result = await read(query);
    const channels = await readCommunicationChannelOptions(source, workspaceId);

    return available({ result, channels });
  }

  private async page(
    query: SelectQueryBuilder<ObjectLiteral>,
    channel: ActivityChannel,
    cursor?: CommercialActivityCursor,
  ): Promise<ActivityRow[]> {
    if (cursor) {
      const before = 'CAST(:activityBefore AS timestamptz)';
      const condition =
        channel === cursor.channel
          ? `("occurredAt", id) < (${before}, :activityId)`
          : channel < cursor.channel
            ? `"occurredAt" <= ${before}`
            : `"occurredAt" < ${before}`;
      query.andWhere(condition, {
        activityBefore: cursor.occurredAt,
        activityId: cursor.id,
      });
    }

    const rows = await query
      .select('id', 'id')
      .addSelect('direction', 'direction')
      .addSelect('status', 'status')
      .addSelect('"durationSeconds"', 'durationSeconds')
      .addSelect(utcText('"occurredAt"'), 'occurredAt')
      .orderBy('activity."occurredAt"', 'DESC')
      .addOrderBy('activity.id', 'DESC')
      .limit(COMMERCIAL_ACTIVITY_PAGE_SIZE + 1)
      .getRawMany<Omit<ActivityRow, 'channel'>>();

    return rows.map((row) => ({ ...row, channel }));
  }
}
