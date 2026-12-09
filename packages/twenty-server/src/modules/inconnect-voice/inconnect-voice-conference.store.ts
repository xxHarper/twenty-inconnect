import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, type EntityManager } from 'typeorm';

import {
  lockVoiceReservations,
  type VoiceRecordCondition,
} from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import {
  conferenceParticipant,
  isJoined,
  projectConferenceIntervals,
  voiceConferenceSchema,
  type VoiceConference,
  type VoiceConferenceParticipant,
  type VoiceTransfer,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  reserveNextVoiceInboundOffer,
  type VoiceInboundCandidate,
  type VoiceInboundPlan,
} from 'src/modules/inconnect-voice/inconnect-voice-distribution.store';
import { type VoiceInboundConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';

const CALL = 'core."inconnectVoiceCall"';
const LEG = 'core."inconnectVoiceCallLeg"';
const RESERVATION = 'core."inconnectVoiceTransferReservation"';
const DATABASE_TIME = `to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const OFFER = 'core."inconnectVoiceInboundOffer"';

type ConferenceAuthority = {
  workspaceMemberId: string;
  userWorkspaceId: string;
  participantId?: string;
  sessionId?: string;
};

const participantScope = (firstParameter: number) => `EXISTS (
  SELECT FROM jsonb_array_elements(to_jsonb(call)->'conference'->'participants') participant
  WHERE participant->>'memberId'=$${firstParameter}::text
    AND participant->>'userWorkspaceId'=$${firstParameter + 1}::text
    AND ($${firstParameter + 2}::text IS NULL OR participant->>'id'=$${firstParameter + 2})
    AND ($${firstParameter + 3}::text IS NULL OR participant->>'sessionId'=$${firstParameter + 3})
)`;

const authorityValues = (authority: ConferenceAuthority) => [
  authority.workspaceMemberId,
  authority.userWorkspaceId,
  authority.participantId ?? null,
  authority.sessionId ?? null,
];

type ConferenceRow = {
  id: string;
  workspaceId: string;
  accountSid: string;
  applicationSid: string;
  direction: 'inbound' | 'outbound';
  destination: string;
  callerId: string;
  recordId: string | null;
  actorMemberId: string;
  inboundDecision: 'accept' | 'decline' | null;
  offerExpired: boolean;
  now: string;
};
export type LockedConference = ConferenceRow & {
  state: VoiceConference;
  authority?: ConferenceAuthority;
  recordScope?: VoiceRecordCondition;
};

export const forbiddenConference = () =>
  new ForbiddenException('Voice conference is unavailable');

export const initializeVoiceConference = async (
  manager: EntityManager,
  id: string,
  state: VoiceConference,
) => {
  await manager.query(
    `UPDATE ${CALL} SET conference=$2::jsonb, "conferenceDueAt"=clock_timestamp(),
      "nextReconcileAt"=NULL WHERE id=$1 AND conference IS NULL`,
    [id, JSON.stringify(state)],
  );
};

@Injectable()
export class InconnectVoiceConferenceStore {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async withConference<T>(
    config: VoiceInboundConfig,
    id: string,
    operation: (call: LockedConference, manager: EntityManager) => Promise<T>,
    options: {
      reservation?: boolean;
      optional?: boolean;
      authority?: ConferenceAuthority;
      recordScope?: VoiceRecordCondition;
    } = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      if (options.reservation)
        await lockVoiceReservations(manager, config.workspaceId);
      const { authority, recordScope } = options;
      const offset = authority ? 8 : 4;
      const condition = this.recordCondition(recordScope, offset);
      const [row]: (ConferenceRow & { conference: unknown })[] =
        await manager.query(
          `SELECT id, "workspaceId", "accountSid", "applicationSid", direction, destination, "callerId", "recordId", "actorMemberId",
          "inboundDecision", "expiresAt" <= clock_timestamp() AS "offerExpired",
          to_jsonb(call)->'conference' AS conference, ${DATABASE_TIME} AS now
         FROM ${CALL} call
         WHERE id=$1 AND "workspaceId"=$2 AND "accountSid"=$3 AND "applicationSid"=$4
           ${authority ? `AND ${participantScope(5)}` : ''}
           ${condition.sql}
           AND (to_jsonb(call)->>'lineId') IS NOT DISTINCT FROM $${offset + condition.parameters.length + 1}::text
         FOR UPDATE`,
          [
            id,
            config.workspaceId,
            config.accountSid,
            config.applicationSid,
            ...(authority ? authorityValues(authority) : []),
            ...condition.parameters,
            config.line?.id ?? null,
          ],
        );
      if (!row?.conference) {
        if (options.optional) return null;
        throw forbiddenConference();
      }
      return operation(
        {
          ...row,
          state: voiceConferenceSchema.parse(row.conference),
          authority,
          recordScope,
        },
        manager,
      );
    });
  }

  private recordCondition(
    scope: VoiceRecordCondition | undefined,
    offset: number,
  ) {
    if (!scope) return { sql: '', parameters: [] };
    const [sql, parameters] = this.dataSource.driver.escapeQueryWithParameters(
      scope.sql,
      scope.parameters,
      {},
    );
    return {
      sql: `AND (${sql.replace(/\$(\d+)/g, (_, n: string) => `$${Number(n) + offset}`)})`,
      parameters,
    };
  }

  async now(manager: EntityManager) {
    const [row]: { time: string }[] = await manager.query(
      `SELECT ${DATABASE_TIME} AS time`,
    );
    return row.time;
  }

  async isConferenceRoot(config: VoiceInboundConfig, sid: string) {
    const [row]: { id: string }[] = await this.dataSource.query(
      `SELECT call.id FROM ${CALL} call
       JOIN ${LEG} leg ON leg."callId"=call.id AND leg."accountSid"=call."accountSid"
       WHERE call."workspaceId"=$1 AND call."accountSid"=$2 AND call."applicationSid"=$3
         AND (to_jsonb(call)->>'lineId') IS NOT DISTINCT FROM $5::text
         AND leg."providerCallSid"=$4 AND to_jsonb(call)->'conference'->>'rootSid'=$4`,
      [
        config.workspaceId,
        config.accountSid,
        config.applicationSid,
        sid,
        config.line?.id ?? null,
      ],
    );
    return row?.id ?? null;
  }

  async due(config: VoiceInboundConfig) {
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM ${CALL} call WHERE "workspaceId"=$1 AND "accountSid"=$2 AND "applicationSid"=$3
         AND (to_jsonb(call)->>'lineId') IS NOT DISTINCT FROM $4::text
         AND "conferenceDueAt" <= clock_timestamp()
       ORDER BY "conferenceDueAt", id LIMIT 8`,
      [
        config.workspaceId,
        config.accountSid,
        config.applicationSid,
        config.line?.id ?? null,
      ],
    );
    return rows.map(({ id }) => id);
  }

  async bind(
    manager: EntityManager,
    config: VoiceInboundConfig,
    call: LockedConference,
    participant: VoiceConferenceParticipant,
    sid: string,
  ) {
    if (participant.sid === sid) return;
    if (
      participant.sid ||
      call.state.participants.some((entry) => entry.sid === sid)
    )
      throw forbiddenConference();
    const [leg] = await manager.query(
      `INSERT INTO ${LEG} ("callId","accountSid","providerCallSid",kind,"conferenceParticipantId")
       VALUES ($1,$2,$3,'conference',$4)
       ON CONFLICT DO NOTHING RETURNING "callId"`,
      [call.id, config.accountSid, sid, participant.id],
    );
    if (!leg) throw forbiddenConference();
    participant.sid = sid;
  }

  async reserve(
    manager: EntityManager,
    config: VoiceInboundConfig,
    id: string,
    memberId: string,
    transferId: string,
  ) {
    // The active-actor index still includes expired, unclaimed outbound intents.
    await manager.query(
      `UPDATE ${CALL} SET status='finished', result='canceled', "technicalError"='reservation-expired'
       WHERE "workspaceId"=$1 AND "actorMemberId"=$2 AND direction='outbound'
         AND status='reserved' AND "expiresAt" <= clock_timestamp()`,
      [config.workspaceId, memberId],
    );
    const [row] = await manager.query(
      `INSERT INTO ${RESERVATION} ("workspaceId","memberId","callId","transferId")
       SELECT $1,$2,$3,$4 WHERE NOT EXISTS (
         SELECT FROM ${CALL} call WHERE "workspaceId"=$1 AND "actorMemberId"=$2
           AND status <> 'finished' AND NOT (status='reserved' AND "expiresAt" <= clock_timestamp())
       ) ON CONFLICT DO NOTHING RETURNING "memberId"`,
      [config.workspaceId, memberId, id, transferId],
    );
    return Boolean(row);
  }

  async finishTransfer(
    manager: EntityManager,
    call: LockedConference,
    transfer: VoiceTransfer,
  ) {
    transfer.endedAt = call.now;
    transfer.phase = 'finished';
    if (transfer.outcome === 'completed') call.state.owner = transfer.to;
    await manager.query(
      `DELETE FROM ${RESERVATION} WHERE "callId"=$1 AND "transferId"=$2`,
      [call.id, transfer.id],
    );
  }

  async save(manager: EntityManager, call: LockedConference, delaySeconds = 0) {
    const { state } = call;
    const owner = conferenceParticipant(state, state.owner);
    const original = conferenceParticipant(state, state.initialAgent);
    const customer = conferenceParticipant(state, state.customer);
    if (
      !state.startedAt &&
      !state.roomEndedAt &&
      isJoined(customer) &&
      isJoined(owner)
    )
      state.startedAt = call.now;
    projectConferenceIntervals(state, call.now);
    const result = state.endedAt
      ? state.startedAt
        ? 'answered'
        : (original.result ?? customer.result ?? 'failed')
      : null;
    const callResult = result === 'disconnected' ? 'canceled' : result;
    const status = state.endedAt
      ? 'finished'
      : state.startedAt
        ? 'answered'
        : call.direction === 'inbound'
          ? 'ringing'
          : 'connecting';

    const condition = this.recordCondition(
      call.recordScope,
      call.authority ? 17 : 13,
    );
    const [saved] = await manager.query(
      `WITH updated AS (UPDATE ${CALL} call SET conference=$2::jsonb, "conferenceDueAt"=CASE WHEN $3::boolean
        THEN NULL ELSE clock_timestamp() + make_interval(secs => $4) END,
       "actorMemberId"=$5, status=$6, result=$7, "answeredAt"=$8, "endedAt"=$9,
       "durationSeconds"=CASE WHEN $7='answered' AND $9::timestamptz IS NOT NULL
         THEN (SELECT COALESCE(floor(sum(extract(epoch FROM ((entry->>'end')::timestamptz - (entry->>'start')::timestamptz)))),0)::int
          FROM jsonb_array_elements($2::jsonb->'intervals') entry WHERE entry->>'end' IS NOT NULL) END,
       "inboundScreenedAt"=CASE WHEN $10 THEN COALESCE("inboundScreenedAt",clock_timestamp()) ELSE "inboundScreenedAt" END
       WHERE id=$1 AND "workspaceId"=$11 AND "accountSid"=$12 AND "applicationSid"=$13
         ${call.authority ? `AND ${participantScope(14)}` : ''} ${condition.sql} RETURNING id)
       SELECT id FROM updated`,
      [
        call.id,
        JSON.stringify(state),
        Boolean(state.endedAt),
        delaySeconds,
        owner.memberId,
        status,
        callResult,
        state.startedAt,
        state.endedAt,
        call.direction === 'inbound' && original.screened,
        call.workspaceId,
        call.accountSid,
        call.applicationSid,
        ...(call.authority ? authorityValues(call.authority) : []),
        ...condition.parameters,
      ],
    );
    if (!saved) throw forbiddenConference();
    if (state.inboundOfferId && (original.leftAt || state.endedAt)) {
      await manager.query(
        `UPDATE ${OFFER} SET "endedAt"=$2, result=$3,
           "durationSeconds"=CASE WHEN $3='answered' THEN
             GREATEST(0,floor(extract(epoch FROM ($2::timestamptz - $4::timestamptz))))::int END
          WHERE id=$1 AND "endedAt" IS NULL`,
        [
          state.inboundOfferId,
          original.leftAt ?? state.endedAt,
          state.startedAt
            ? 'answered'
            : original.result === 'disconnected'
              ? 'canceled'
              : (original.result ?? 'failed'),
          state.startedAt,
        ],
      );
    }
  }

  async takeDispatch(
    config: VoiceInboundConfig,
    callId: string,
    participantId: string,
    sid: string,
  ) {
    await this.withConference(config, callId, async (call, manager) => {
      await this.bind(
        manager,
        config,
        call,
        conferenceParticipant(call.state, participantId),
        sid,
      );
      await this.save(manager, call);
    });
  }

  async nextInboundOffer(
    manager: EntityManager,
    config: VoiceInboundConfig,
    call: LockedConference,
    plan: VoiceInboundPlan,
    stillAvailable: (agent: VoiceInboundCandidate) => Promise<boolean>,
  ) {
    const { state } = call;
    const distribution = config.distribution;
    const current = conferenceParticipant(state, state.initialAgent);
    if (
      !distribution ||
      !state.inboundOfferId ||
      !current.sessionId ||
      !plan.pool ||
      !plan.routeScope ||
      (plan.recordId ?? null) !== call.recordId
    )
      return null;
    const [offer]: { ordinal: number; pool: string | null }[] =
      await manager.query(
        `SELECT ordinal, pool FROM ${OFFER} WHERE id=$1 AND "callId"=$2`,
        [state.inboundOfferId, call.id],
      );
    if (
      !offer ||
      offer.ordinal >= distribution.maxAttempts ||
      plan.pool.key !== offer.pool
    )
      return null;
    return reserveNextVoiceInboundOffer(
      manager,
      this.dataSource.driver,
      config,
      {
        id: call.id,
        sessionId: current.sessionId,
        offerId: state.inboundOfferId,
        ordinal: offer.ordinal,
        decision: call.inboundDecision,
      },
      {
        status: 'finished',
        result: 'no-answer',
        answeredAt: null,
        endedAt: null,
        durationSeconds: null,
      },
      plan.pool,
      plan.routeScope,
      plan.ownerId,
      distribution.ringSeconds,
      stillAvailable,
    );
  }
}
