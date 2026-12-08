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
type ActivityChannel = CommercialActivityCursor['channel'];

type WhatsappMetrics = {
  total: number;
  inbound: number;
  outbound: number;
  failed: number;
  lastActivityAt: string | null;
};

type ActivityRow = CommercialActivityCursor & {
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

  async summary(scope: CommercialActivityScope) {
    const [voice, whatsapp] = await Promise.all([
      this.readVoice(scope, async (query) => {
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
      this.readWhatsapp(scope, async (query) => {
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
      voice.state === 'available' ? voice.data.lastActivityAt : null,
      whatsapp.state === 'available' ? whatsapp.data.lastActivityAt : null,
    ].filter((value): value is string => value !== null);

    return {
      voice,
      whatsapp,
      email,
      lastActivityAt: dates.sort().pop() ?? null,
    };
  }

  async history(
    scope: CommercialActivityScope,
    cursor?: CommercialActivityCursor,
  ) {
    const [voice, whatsapp] = await Promise.all([
      this.readVoice(scope, (query) => this.page(query, 'voice', cursor)),
      this.readWhatsapp(scope, (query) => this.page(query, 'whatsapp', cursor)),
    ]);
    const rows = [
      ...(voice.state === 'available' ? voice.data : []),
      ...(whatsapp.state === 'available' ? whatsapp.data : []),
    ].sort(compareCommercialActivity);
    const page = rows.slice(0, COMMERCIAL_ACTIVITY_PAGE_SIZE);
    const last = page[page.length - 1];

    // Keep the cursor at the current position when one source errors. Moving
    // past a partial page could skip recovering rows from that source.
    return {
      voice: voice.state,
      whatsapp: whatsapp.state,
      email: email.state,
      rows: page,
      nextCursor:
        last &&
        voice.state !== 'error' &&
        whatsapp.state !== 'error' &&
        rows.length > COMMERCIAL_ACTIVITY_PAGE_SIZE
          ? encodeCommercialActivityCursor(last)
          : null,
    };
  }

  private async readVoice<Data>(
    scope: CommercialActivityScope,
    read: (query: SelectQueryBuilder<ObjectLiteral>) => Promise<Data>,
  ): Promise<Source<Data>> {
    try {
      const calls = await this.voice.commercialActivityQuery(
        scope.request,
        scope.objectMetadataId,
        scope.recordId,
      );

      return calls
        ? available(await read(this.project(calls)))
        : { state: 'unavailable' };
    } catch (error) {
      return this.readFailure('voice', error);
    }
  }

  private async readWhatsapp<Data>(
    { authContext, objectMetadataId, recordId }: CommercialActivityScope,
    read: (query: SelectQueryBuilder<ObjectLiteral>) => Promise<Data>,
  ): Promise<Source<Data>> {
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
        .andWhere(scope.sql, scope.parameters);

      return available(await read(this.project(messages)));
    } catch (error) {
      return this.readFailure('whatsapp', error);
    }
  }

  private readFailure(channel: ActivityChannel, error: unknown): Unreadable {
    if (error instanceof ForbiddenException) return { state: 'denied' };

    this.logger.warn(`Commercial Activity read failed for ${channel}`);

    return { state: 'error' };
  }

  private project<Entity extends ObjectLiteral>(
    query: SelectQueryBuilder<Entity>,
  ) {
    return this.dataSource
      .createQueryBuilder()
      .addCommonTableExpression(query, 'activity')
      .from('activity', 'activity');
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
      query.where(condition, {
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
