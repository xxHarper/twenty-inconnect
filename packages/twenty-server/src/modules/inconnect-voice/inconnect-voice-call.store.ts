import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, type EntityManager } from 'typeorm';

import { readCommunicationChannelOptions } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-read-options';
import {
  getVoiceInboundConfig,
  type InconnectVoiceConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-config';
import {
  VOICE_COMMERCIAL_ATTEMPT_SQL,
  VOICE_COMMERCIAL_DURATION_SQL,
} from 'src/modules/inconnect-voice/inconnect-voice-commercial-activity';
import {
  mergeVoiceProgress,
  type VoiceProgress,
} from 'src/modules/inconnect-voice/inconnect-voice-lifecycle';

import {
  voiceHistoryChannelAllows,
  voiceLineAllows,
  voiceLineColumns,
  voiceLineParameters,
  voiceLineValues,
} from 'src/modules/inconnect-voice/inconnect-voice-lines.sql';

const CALL = 'core."inconnectVoiceCall"';
const LEG = 'core."inconnectVoiceCallLeg"';
const PROJECTION =
  'call.id, call.status, call.result, call."answeredAt", call."endedAt", call."durationSeconds"';
export const lockVoiceReservations = (
  manager: { query: DataSource['query'] },
  workspaceId: string,
) =>
  manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `inconnectVoice:reservations:${workspaceId}`,
  ]);

export const voiceConferenceParticipation = (member: string) => `EXISTS (
  SELECT FROM jsonb_array_elements(to_jsonb(call)->'conference'->'participants') participant
  WHERE participant->>'memberId'=CAST(${member} AS text)
    AND (participant->>'joinedAt' IS NOT NULL OR participant->>'id'=to_jsonb(call)->'conference'->'participants'->1->>'id')
)`;

const EXPIRED = `call.status = 'reserved' AND call."expiresAt" <= clock_timestamp()`;
const PUBLIC_PROJECTION = `call.id, CASE WHEN ${EXPIRED} THEN 'finished' ELSE call.status END AS status,
  CASE WHEN ${EXPIRED} THEN 'canceled' ELSE call.result END AS result,
  call."answeredAt", call."endedAt", call."durationSeconds"`;

type VoiceHistoryConferenceProjection = {
  participants: {
    memberId: string;
    role: 'initiated' | 'answered' | 'participant';
    joinedAt: string | null;
    leftAt: string | null;
    durationSeconds: number;
  }[];
  transfers: {
    mode: 'direct' | 'assisted';
    outcome: string | null;
    createdAt: string;
    endedAt: string | null;
    fromMemberId: string | null;
    toMemberId: string | null;
  }[];
};

type VoiceActor = {
  workspaceId: string;
  actorMemberId: string;
};
export type VoiceRecordCondition = {
  sql: string;
  parameters: Record<string, unknown>;
};

export const withVoiceHistoryChannelScope = (
  scope: VoiceRecordCondition,
  memberId: string,
): VoiceRecordCondition => ({
  sql: `(${scope.sql}) AND ${voiceHistoryChannelAllows(':voiceHistoryChannelMember')}`,
  parameters: { ...scope.parameters, voiceHistoryChannelMember: memberId },
});

type VoiceReservation = VoiceActor & {
  id: string;
  recordId: string | null;
  destination: string;
  expiresAt: number;
};

export type VoiceProviderTarget = {
  id: string;
  parentSid: string;
  childSid: string | null;
  offerId?: string | null;
  direction?: 'outbound' | 'inbound';
};

@Injectable()
export class InconnectVoiceCallStore {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async withReservationAuthority<T>(
    workspaceId: string,
    operation: () => Promise<T>,
  ) {
    return this.dataSource.transaction(async (manager) => {
      await lockVoiceReservations(manager, workspaceId);
      return operation();
    });
  }

  async activeReservation(workspaceId: string, memberId: string) {
    const [row]: { state: 'busy' | 'ringing' }[] = await this.dataSource.query(
      `SELECT CASE WHEN direction = 'inbound' AND status = 'ringing' AND "inboundScreenedAt" IS NULL
          THEN 'ringing' ELSE 'busy' END AS state
        FROM ${CALL} call WHERE "workspaceId" = $1 AND "actorMemberId" = $2
          AND status <> 'finished' AND NOT (${EXPIRED})
        UNION ALL
        SELECT CASE WHEN participant->>'decision'='accept' THEN 'busy' ELSE 'ringing' END
        FROM ${CALL} call
        CROSS JOIN LATERAL jsonb_array_elements(to_jsonb(call)->'conference'->'transfers') transfer
        CROSS JOIN LATERAL jsonb_array_elements(to_jsonb(call)->'conference'->'participants') participant
        WHERE call."workspaceId"=$1 AND call.status <> 'finished'
          AND transfer->>'endedAt' IS NULL AND transfer->>'to'=participant->>'id'
          AND participant->>'memberId'=$2::text
        LIMIT 1`,
      [workspaceId, memberId],
    );
    return row?.state ?? null;
  }

  private withRecordCondition(
    sql: string,
    scope: VoiceRecordCondition,
    parameters: unknown[],
  ) {
    return this.dataSource.driver.escapeQueryWithParameters(
      sql,
      scope.parameters,
      { ...parameters },
    );
  }

  async reserve(
    config: InconnectVoiceConfig,
    attempt: VoiceReservation,
    actorLabel: string,
    scope: VoiceRecordCondition,
    coordinateDistribution = false,
  ) {
    return this.dataSource.transaction(async (manager) => {
      if (coordinateDistribution)
        await lockVoiceReservations(manager, attempt.workspaceId);
      await manager.query(
        `UPDATE ${CALL} SET status = 'finished', result = 'canceled',
        "technicalError" = 'reservation-expired'
        WHERE "workspaceId" = $1 AND "actorMemberId" = $2 AND status = 'reserved'
          AND "expiresAt" <= clock_timestamp()`,
        [attempt.workspaceId, attempt.actorMemberId],
      );

      const rows: { id: string }[] = await manager.query(
        ...this.withRecordCondition(
          `INSERT INTO ${CALL} (id, "workspaceId", "objectMetadataId", "recordId", "actorMemberId",
           "actorLabel", direction, "accountSid", "applicationSid", "callerId", destination, "expiresAt"${voiceLineColumns(config)})
         SELECT $1, $2, $3, $4, $5, $6, 'outbound', $7, $8, $9, $10, $11${voiceLineValues(config, 12)}
         FROM (SELECT $4::uuid AS "recordId") call
         WHERE $11::timestamptz > clock_timestamp() AND (${scope.sql})
           ${config.line ? `AND ${voiceLineAllows('$12', '$2', '$5', 'outbound')}` : ''}
         ON CONFLICT ("workspaceId", "actorMemberId") WHERE status <> 'finished' DO NOTHING
         RETURNING id`,
          scope,
          [
            attempt.id,
            attempt.workspaceId,
            attempt.recordId === null ? null : config.objectId,
            attempt.recordId,
            attempt.actorMemberId,
            actorLabel,
            config.accountSid,
            config.applicationSid,
            config.callerId,
            attempt.destination,
            new Date(attempt.expiresAt),
            ...voiceLineParameters(config),
          ],
        ),
      );

      return rows.length === 1;
    });
  }

  async claim(
    config: InconnectVoiceConfig,
    attempt: VoiceReservation,
    parentSid: string,
    scope: VoiceRecordCondition,
    initializeConference?: (manager: EntityManager) => Promise<void>,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const rows: { id: string }[] = await manager.query(
        ...this.withRecordCondition(
          `WITH claimed AS (
           UPDATE ${CALL} AS call SET status = 'connecting', "startedAt" = clock_timestamp(),
             "nextReconcileAt" = clock_timestamp() + interval '20 seconds'
           WHERE id = $1 AND "workspaceId" = $2 AND "objectMetadataId" IS NOT DISTINCT FROM $3
             AND "recordId" IS NOT DISTINCT FROM $4 AND "actorMemberId" = $5 AND "accountSid" = $6
             AND "applicationSid" = $7 AND "callerId" = $8 AND destination = $9
             AND status = 'reserved' AND "expiresAt" > clock_timestamp() AND (${scope.sql})
             ${config.line ? `AND "lineId"=$11 AND ${voiceLineAllows('$11', '$2', '$5', 'outbound')}` : "AND to_jsonb(call)->>'lineId' IS NULL"}
           RETURNING id, "accountSid"
         )
         INSERT INTO ${LEG} ("callId", "accountSid", "providerCallSid", kind)
         SELECT id, "accountSid", $10, 'browser' FROM claimed
         RETURNING "callId" AS id`,
          scope,
          [
            attempt.id,
            attempt.workspaceId,
            attempt.recordId === null ? null : config.objectId,
            attempt.recordId,
            attempt.actorMemberId,
            config.accountSid,
            config.applicationSid,
            config.callerId,
            attempt.destination,
            parentSid,
            ...(config.line ? [config.line.id] : []),
          ],
        ),
      );

      if (rows.length !== 1) return false;
      await initializeConference?.(manager);
      return true;
    });
  }

  async cancelReservation(
    actor: VoiceActor,
    callId: string,
    expiredOnly: boolean,
    scope: VoiceRecordCondition,
  ) {
    await this.dataSource.query(
      ...this.withRecordCondition(
        `UPDATE ${CALL} AS call SET status = 'finished', result = 'canceled',
        "technicalError" = CASE WHEN "expiresAt" <= clock_timestamp() THEN 'reservation-expired' END
        WHERE id = $1 AND "workspaceId" = $2 AND "actorMemberId" = $3 AND status = 'reserved'
          AND (NOT $4::boolean OR "expiresAt" <= clock_timestamp()) AND (${scope.sql})`,
        scope,
        [callId, actor.workspaceId, actor.actorMemberId, expiredOnly],
      ),
    );
  }

  async denyRouting(config: InconnectVoiceConfig, attempt: VoiceReservation) {
    await this.dataSource.query(
      `UPDATE ${CALL} SET status = 'finished', result = 'failed',
      "technicalError" = 'routing-denied'
      WHERE id = $1 AND "workspaceId" = $2 AND "actorMemberId" = $3 AND "objectMetadataId" IS NOT DISTINCT FROM $4
        AND "recordId" IS NOT DISTINCT FROM $5 AND "accountSid" = $6 AND "applicationSid" = $7
        AND destination = $8 AND status = 'reserved'`,
      [
        attempt.id,
        attempt.workspaceId,
        attempt.actorMemberId,
        attempt.recordId === null ? null : config.objectId,
        attempt.recordId,
        config.accountSid,
        config.applicationSid,
        attempt.destination,
      ],
    );
  }

  async recordProgress(
    config: InconnectVoiceConfig,
    target: VoiceProviderTarget,
    evidence: VoiceProgress,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const [call]: VoiceProgress[] = await manager.query(
        `SELECT ${PROJECTION}
         FROM ${CALL} call
         INNER JOIN ${LEG} browser ON browser."callId" = call.id AND browser.kind = 'browser'
         WHERE call.id = $1 AND call."workspaceId" = $2 AND call."accountSid" = $3
           AND call.direction = 'outbound' AND call."applicationSid" = $4 AND browser."providerCallSid" = $5
           AND to_jsonb(call)->>'conference' IS NULL
         FOR UPDATE OF call`,
        [
          target.id,
          config.workspaceId,
          config.accountSid,
          config.applicationSid,
          target.parentSid,
        ],
      );

      if (!call) {
        throw new ForbiddenException('Voice callback is unavailable');
      }

      // Read the binding after acquiring the call lock, including concurrent first deliveries.
      const [child]: { providerCallSid: string }[] = await manager.query(
        `SELECT "providerCallSid" FROM ${LEG} WHERE "callId" = $1 AND kind = 'destination'`,
        [target.id],
      );
      if (
        target.childSid &&
        child &&
        child.providerCallSid !== target.childSid
      ) {
        throw new ForbiddenException('Voice callback is unavailable');
      }
      if (!target.childSid && child) return;
      if (target.childSid && !child) {
        const bound: { providerCallSid: string }[] = await manager.query(
          `INSERT INTO ${LEG} ("callId", "accountSid", "providerCallSid", "parentCallSid", kind)
           VALUES ($1, $2, $3, $4, 'destination')
           ON CONFLICT DO NOTHING
           RETURNING "providerCallSid"`,
          [target.id, config.accountSid, target.childSid, target.parentSid],
        );
        if (bound.length !== 1)
          throw new ForbiddenException('Voice callback is unavailable');
      }

      const progress = mergeVoiceProgress(call, evidence);
      await manager.query(
        `UPDATE ${CALL} SET status = $2, result = $3, "answeredAt" = $4, "endedAt" = $5,
           "durationSeconds" = $6, "technicalError" = CASE WHEN $3 = 'failed' THEN 'provider-failed' END
         WHERE id = $1 AND (status, result, "answeredAt", "endedAt", "durationSeconds")
           IS DISTINCT FROM ($2::text, $3::text, $4::timestamptz, $5::timestamptz, $6::integer)`,
        [
          target.id,
          progress.status,
          progress.result,
          progress.answeredAt,
          progress.endedAt,
          progress.durationSeconds,
        ],
      );
    });
  }

  async leaseReconciliation(
    config: InconnectVoiceConfig,
    actor: VoiceActor,
    callId?: string,
    scope?: VoiceRecordCondition,
  ) {
    const distribution = getVoiceInboundConfig()?.distribution;
    const [target]: VoiceProviderTarget[] = await this.dataSource.query(
      ...this.withRecordCondition(
        `WITH leased AS (
         UPDATE ${CALL} AS call SET "reconcileAttempts" = "reconcileAttempts" + 1,
           "nextReconcileAt" = clock_timestamp() + make_interval(secs => CASE
             WHEN "reconcileAttempts" < 2 THEN 20 WHEN "reconcileAttempts" < 5 THEN 45 ELSE 300 END)
         WHERE "workspaceId" = $1 AND "actorMemberId" = $2 AND "accountSid" = $3 AND "applicationSid" = $4
           AND (to_jsonb(call)->>'lineId') IS NOT DISTINCT FROM $6::text
           AND (($5::uuid IS NULL AND status <> 'finished') OR id = $5)
           AND (status <> 'finished' OR "endedAt" IS NULL OR (result = 'answered' AND "durationSeconds" IS NULL))
           AND "nextReconcileAt" <= clock_timestamp() AND (${scope?.sql ?? 'TRUE'})
           AND to_jsonb(call)->>'conference' IS NULL
         RETURNING id, direction${distribution ? ', "inboundSessionId"' : ''}
       )
       SELECT leased.id, leased.direction, browser."providerCallSid" AS "parentSid", child."providerCallSid" AS "childSid"${distribution ? ', child."inboundOfferId" AS "offerId"' : ''}
       FROM leased JOIN ${LEG} browser ON browser."callId" = leased.id AND browser.kind = CASE WHEN leased.direction = 'inbound' THEN 'caller' ELSE 'browser' END
       LEFT JOIN ${LEG} child ON child."callId" = leased.id AND child.kind = CASE WHEN leased.direction = 'inbound' THEN 'browser-inbound' ELSE 'destination' END
       ${
         distribution
           ? `AND child."inboundOfferId" IS NOT DISTINCT FROM
           (SELECT offer.id FROM core."inconnectVoiceInboundOffer" offer WHERE offer."callId"=leased.id AND offer."sessionId"=leased."inboundSessionId")`
           : ''
       }`,
        scope ?? { sql: 'TRUE', parameters: {} },
        [
          actor.workspaceId,
          actor.actorMemberId,
          config.accountSid,
          config.applicationSid,
          callId ?? null,
          config.line?.id ?? null,
        ],
      ),
    );

    return target ?? null;
  }

  private authorizedCalls(
    config: InconnectVoiceConfig,
    recordId: string | null,
    scope: VoiceRecordCondition,
  ) {
    return this.dataSource
      .createQueryBuilder()
      .from('core.inconnectVoiceCall', 'call')
      .where(
        `call."workspaceId" = :voiceWorkspaceId AND ${
          recordId === null
            ? 'call."objectMetadataId" IS NULL AND call."recordId" IS NULL'
            : 'call."objectMetadataId" = :voiceObjectId AND call."recordId" = :voiceRecordId'
        }`,
        {
          voiceWorkspaceId: config.workspaceId,
          voiceObjectId: config.objectId,
          voiceRecordId: recordId,
        },
      )
      .andWhere(scope.sql, scope.parameters);
  }

  commercialActivityQuery(
    config: InconnectVoiceConfig,
    recordId: string,
    scope: VoiceRecordCondition,
    memberId: string,
  ) {
    return this.authorizedCalls(
      config,
      recordId,
      withVoiceHistoryChannelScope(scope, memberId),
    )
      .andWhere(VOICE_COMMERCIAL_ATTEMPT_SQL)
      .select('call.id', 'id')
      .addSelect('call.direction', 'direction')
      .addSelect('call."createdAt"', 'occurredAt')
      .addSelect('COALESCE(call.result, call.status)', 'status')
      .addSelect(VOICE_COMMERCIAL_DURATION_SQL, 'durationSeconds')
      .addSelect('call."channelId"', 'communicationChannelId');
  }

  recordings(
    config: InconnectVoiceConfig,
    recordId: string,
    scope: VoiceRecordCondition,
    callId: string,
    memberId: string,
    media?: { segmentId: string; download: boolean },
  ) {
    const authorized = this.authorizedCalls(
      config,
      recordId,
      withVoiceHistoryChannelScope(scope, memberId),
    )
      .innerJoin(
        '(SELECT "workspaceId", "playbackMembers", "downloadMembers" FROM core."inconnectVoiceRecordingPolicy")',
        'policy',
        'policy."workspaceId"=call."workspaceId"',
      )
      .innerJoin(
        '(SELECT * FROM core."inconnectVoiceRecording")',
        'recording',
        `recording."workspaceId"=call."workspaceId" AND recording."callId"=call.id
        AND recording."accountSid"=call."accountSid" AND recording."applicationSid"=call."applicationSid"
        AND recording."conferenceSid"=call.conference->>'sid'
        AND EXISTS (SELECT FROM jsonb_array_elements(call.conference->'participants') participant
          WHERE participant->>'id'=call.conference->>'customer' AND participant->>'sid'=recording."customerSid")`,
      )
      .andWhere('call.id=:callId', { callId })
      .andWhere(':voicePlaybackMember = ANY(policy."playbackMembers")', {
        voicePlaybackMember: memberId,
      });
    if (media) {
      if (media.download)
        authorized.andWhere(
          ':voicePlaybackMember = ANY(policy."downloadMembers")',
        );
      return authorized
        .innerJoin(
          '(SELECT id,"workspaceId","deletedAt",status,"mimeType",size,path FROM core.file)',
          'file',
          `file.id=recording."fileId" AND file."workspaceId"=recording."workspaceId"
          AND file."deletedAt" IS NULL AND file.status='UPLOADED' AND file."mimeType"='audio/mpeg'
          AND file.size=recording.size AND file.path='inconnect-voice/' || recording.id::text || '.mp3'`,
        )
        .andWhere(
          `recording.id=:segmentId AND recording.ingestion='available' AND recording.capture='completed'`,
          { segmentId: media.segmentId },
        )
        .select('recording.size::text', 'size')
        .addSelect('recording.sha256', 'sha256')
        .getRawOne<{ size: string; sha256: string }>();
    }
    return authorized
      .select('recording.id', 'id')
      .addSelect('recording.capture', 'capture')
      .addSelect('recording.ingestion', 'ingestion')
      .addSelect('recording."durationSeconds"', 'durationSeconds')
      .addSelect(
        ':voicePlaybackMember = ANY(policy."downloadMembers")',
        'canDownload',
      )
      .orderBy('recording."createdAt"', 'ASC')
      .addOrderBy('recording.id', 'ASC')
      .getRawMany<{
        id: string;
        capture: string;
        ingestion: string;
        durationSeconds: number | null;
        canDownload: boolean;
      }>();
  }

  callStatus(
    config: InconnectVoiceConfig,
    recordId: string | null,
    scope: VoiceRecordCondition,
    callId: string,
    actorMemberId: string,
  ) {
    return this.authorizedCalls(config, recordId, scope)
      .select(PUBLIC_PROJECTION)
      .andWhere(
        `call.id = :voiceCallId AND (call."actorMemberId" = :voiceActorMemberId OR
          ${voiceConferenceParticipation(':voiceActorMemberId')})`,
        {
          voiceCallId: callId,
          voiceActorMemberId: actorMemberId,
        },
      )
      .getRawOne<VoiceProgress & { id: string }>();
  }

  async recents(
    actor: VoiceActor,
    visibility: VoiceRecordCondition,
    name: string,
    before?: string,
    channelId?: string,
  ) {
    const scope = withVoiceHistoryChannelScope(visibility, actor.actorMemberId);
    const authorized = this.dataSource
      .createQueryBuilder()
      .from('core.inconnectVoiceCall', 'call')
      .where(
        `call."workspaceId" = :workspaceId AND
          (call."actorMemberId" = :actorMemberId OR ${voiceConferenceParticipation(':actorMemberId')})`,
        actor,
      )
      .andWhere(scope.sql, scope.parameters);

    const options = authorized
      .clone()
      .select('call."channelId"', 'communicationChannelId');

    if (channelId !== undefined)
      authorized.andWhere('call."channelId" = :voiceHistoryChannelId', {
        voiceHistoryChannelId: channelId,
      });

    const cursor = authorized
      .clone()
      .select('call."createdAt", call.id')
      .andWhere('call.id = :before');

    const page = authorized
      .select(PUBLIC_PROJECTION)
      .addSelect('call."createdAt"::text', 'createdAt')
      .addSelect('call.direction', 'direction')
      .addSelect("to_jsonb(call)->>'lineId'", 'lineId')
      .addSelect("to_jsonb(call)->>'channelId'", 'channelId')
      .addSelect("to_jsonb(call)->>'connectionKey'", 'connectionKey')
      .addSelect(
        `CASE WHEN call.direction = 'inbound' THEN call."callerId" ELSE call.destination END`,
        'destination',
      )
      .addSelect(name, 'name')
      .addSelect(
        `COALESCE(jsonb_array_length(to_jsonb(call)->'conference'->'transfers') > 0, FALSE)`,
        'conference',
      )
      .addSelect('call."recordId"', 'recordId')
      .addSelect(
        `to_jsonb(call)->'conference'->>'recording' IS NOT NULL`,
        'hasRecording',
      )
      .orderBy('call."createdAt"', 'DESC')
      .addOrderBy('call.id', 'DESC')
      .limit(21);

    if (before)
      page.andWhere(`(call."createdAt", call.id) < (${cursor.getQuery()})`, {
        before,
      });

    const rows = await page.getRawMany<
      VoiceProgress & {
        id: string;
        createdAt: string;
        direction: 'outbound' | 'inbound';
        destination: string;
        name: string | null;
        recordId: string | null;
      }
    >();

    return {
      rows: rows.slice(0, 20),
      next: rows.length > 20 ? rows[19].id : null,
      channels: await readCommunicationChannelOptions(
        options,
        actor.workspaceId,
      ),
    };
  }

  async history(
    config: InconnectVoiceConfig,
    recordId: string,
    scope: VoiceRecordCondition,
    actorMemberId: string,
    before?: string,
    channelId?: string,
  ) {
    const authorized = this.authorizedCalls(
      config,
      recordId,
      withVoiceHistoryChannelScope(scope, actorMemberId),
    );
    const options = authorized
      .clone()
      .select('call."channelId"', 'communicationChannelId');

    if (channelId !== undefined)
      authorized.andWhere('call."channelId" = :voiceHistoryChannelId', {
        voiceHistoryChannelId: channelId,
      });

    authorized
      .select(
        `${PUBLIC_PROJECTION}, call.direction, call."createdAt",
        to_jsonb(call)->>'lineId' AS "lineId", to_jsonb(call)->>'channelId' AS "channelId",
        to_jsonb(call)->>'connectionKey' AS "connectionKey",
        CASE WHEN to_jsonb(call)->'conference' IS NULL AND (call.direction='outbound' OR call."answeredAt" IS NOT NULL)
          THEN call."actorMemberId" END AS "actorMemberId",
        call.direction = 'outbound' AND call."actorMemberId" = :voiceMemberId
          AND to_jsonb(call)->>'conference' IS NULL AS "canReconcile",
        to_jsonb(call)->'conference'->>'recording' IS NOT NULL AS "hasRecording",
        CASE WHEN to_jsonb(call)->>'conference' IS NOT NULL THEN jsonb_build_object(
          'participants', (SELECT jsonb_agg(jsonb_build_object(
             'memberId', participant->>'memberId',
             'role', CASE WHEN participant->>'id'=to_jsonb(call)->'conference'->>'initialAgent' THEN
               CASE WHEN call.direction='outbound' THEN 'initiated'
                 WHEN participant->>'joinedAt' IS NOT NULL THEN 'answered' ELSE 'participant' END
               ELSE 'participant' END,
             'joinedAt', participant->>'joinedAt', 'leftAt', participant->>'leftAt',
             'durationSeconds', (SELECT COALESCE(floor(sum(extract(epoch FROM
               ((interval->>'end')::timestamptz - (interval->>'start')::timestamptz)))),0)::int
               FROM jsonb_array_elements(to_jsonb(call)->'conference'->'intervals') interval
               WHERE interval->>'kind'='conversation' AND interval->>'participant'=participant->>'id')
           ) ORDER BY ordinal)
           FROM jsonb_array_elements(to_jsonb(call)->'conference'->'participants') WITH ORDINALITY AS legs(participant,ordinal)
           WHERE participant->>'memberId' IS NOT NULL),
          'transfers', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'mode', transfer->>'mode', 'outcome', transfer->>'outcome',
             'createdAt', transfer->>'createdAt', 'endedAt', transfer->>'endedAt',
             'fromMemberId', (SELECT participant->>'memberId' FROM jsonb_array_elements(to_jsonb(call)->'conference'->'participants') participant WHERE participant->>'id'=transfer->>'from'),
             'toMemberId', (SELECT participant->>'memberId' FROM jsonb_array_elements(to_jsonb(call)->'conference'->'participants') participant WHERE participant->>'id'=transfer->>'to')
           ) ORDER BY ordinal), '[]'::jsonb)
           FROM jsonb_array_elements(to_jsonb(call)->'conference'->'transfers') WITH ORDINALITY AS attempts(transfer,ordinal))
        ) END AS conference`,
      )
      .setParameter('voiceMemberId', actorMemberId);

    const data = await this.dataSource
      .createQueryBuilder()
      .addCommonTableExpression(authorized, 'authorized')
      .select('COUNT(*)::int', 'attempts')
      .addSelect(
        `COUNT(*) FILTER (WHERE status = 'answered' OR result = 'answered')::int`,
        'answered',
      )
      .addSelect('COALESCE(SUM("durationSeconds"), 0)::text', 'durationSeconds')
      .addSelect(
        `(
        SELECT COALESCE(jsonb_agg(to_jsonb(page) ORDER BY page."createdAt" DESC, page.id DESC), '[]'::jsonb)
        FROM (
          SELECT * FROM authorized
          WHERE :voiceBefore::uuid IS NULL OR ("createdAt", id) <
            (SELECT "createdAt", id FROM authorized WHERE id = :voiceBefore::uuid)
          ORDER BY "createdAt" DESC, id DESC LIMIT 21
        ) page
      )`,
        'rows',
      )
      .from('authorized', 'authorized')
      .setParameter('voiceBefore', before ?? null)
      .getRawOne<{
        attempts: number;
        answered: number;
        durationSeconds: string;
        rows: (VoiceProgress & {
          id: string;
          createdAt: string;
          actorMemberId: string | null;
          direction: 'outbound' | 'inbound';
          canReconcile: boolean;
          hasRecording: boolean;
          conference: VoiceHistoryConferenceProjection | null;
        })[];
      }>();

    if (!data) return data;

    return {
      ...data,
      channels: await readCommunicationChannelOptions(
        options,
        config.workspaceId,
      ),
    };
  }
}
