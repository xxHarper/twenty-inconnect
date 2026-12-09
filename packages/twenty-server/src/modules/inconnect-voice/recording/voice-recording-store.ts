import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { randomUUID } from 'crypto';
import { DataSource, type EntityManager } from 'typeorm';

import {
  type LockedConference,
  forbiddenConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { type VoiceInboundConfig } from 'src/modules/inconnect-voice/inconnect-voice-config';
import {
  type VoiceRecordingPolicy,
  voiceRecordingPolicyInput,
} from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import {
  type RecordingEvidence,
  type RecordingIdentity,
} from 'src/modules/inconnect-voice/recording/voice-recording-provider';

export const VOICE_RECORDINGS = 'core."inconnectVoiceRecording"';
export const VOICE_RECORDING_POLICIES = 'core."inconnectVoiceRecordingPolicy"';

export type VoiceSegment = RecordingIdentity & {
  workspaceId: string;
  applicationSid: string;
  epoch: string;
  capture:
    | 'starting'
    | 'recording'
    | 'stopping'
    | 'uncertain'
    | 'processing'
    | 'completed'
    | 'absent';
  ingestion: 'waiting' | 'pending' | 'fetching' | 'available' | 'error';
  durationSeconds: number | null;
  fileId: string | null;
  size: string | null;
  sha256: string | null;
  error: string | null;
  lease: string | null;
  controlExpired: boolean;
  stopTransferId: string | null;
};

@Injectable()
export class VoiceRecordingStore {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async policy(
    workspaceId: string,
    manager = this.dataSource.manager,
    lock = false,
  ) {
    const [row]: unknown[] = await manager.query(
      `SELECT revision::text, notice, inbound, outbound, "playbackMembers", "downloadMembers"
       FROM ${VOICE_RECORDING_POLICIES} WHERE "workspaceId"=$1 ${lock ? 'FOR SHARE' : ''}`,
      [workspaceId],
    );
    return row ? voiceRecordingPolicyInput.parse(row) : null;
  }

  async savePolicy(
    workspaceId: string,
    memberId: string,
    policy: VoiceRecordingPolicy,
  ) {
    const [row]: { revision: string }[] = await this.dataSource.query(
      `WITH updated AS (
        INSERT INTO ${VOICE_RECORDING_POLICIES} AS policy
          ("workspaceId", revision, inbound, outbound, notice, "playbackMembers", "downloadMembers", "changedBy")
        SELECT $1, $2::bigint + 1, $3, $4, $5, $6::uuid[], $7::uuid[], $8
        WHERE $2::bigint=0 OR EXISTS (SELECT 1 FROM ${VOICE_RECORDING_POLICIES} WHERE "workspaceId"=$1)
        ON CONFLICT ("workspaceId") DO UPDATE
        SET revision=EXCLUDED.revision, inbound=EXCLUDED.inbound, outbound=EXCLUDED.outbound, notice=EXCLUDED.notice,
          "playbackMembers"=EXCLUDED."playbackMembers", "downloadMembers"=EXCLUDED."downloadMembers",
          "changedBy"=EXCLUDED."changedBy", "changedAt"=clock_timestamp()
        WHERE policy.revision=$2::bigint RETURNING revision::text
      ) SELECT revision FROM updated`,
      [
        workspaceId,
        policy.revision,
        policy.inbound,
        policy.outbound,
        policy.notice,
        policy.playbackMembers,
        policy.downloadMembers,
        memberId,
      ],
    );
    if (!row) throw new ConflictException('Voice recording policy changed');
    return { ...policy, revision: row.revision };
  }

  async getLocked(manager: EntityManager, call: LockedConference, id: string) {
    const [row]: VoiceSegment[] = await manager.query(
      `SELECT *, "updatedAt"<clock_timestamp()-interval '10 seconds' AS "controlExpired"
       FROM ${VOICE_RECORDINGS}
       WHERE id=$1 AND "workspaceId"=$2 AND "callId"=$3 AND "accountSid"=$4 AND "applicationSid"=$5
         AND "conferenceSid"=$6 FOR UPDATE`,
      [
        id,
        call.workspaceId,
        call.id,
        call.accountSid,
        call.applicationSid,
        call.state.sid,
      ],
    );
    return row ?? null;
  }

  async start(
    manager: EntityManager,
    call: LockedConference,
    customerSid: string,
    epoch: string,
  ) {
    const id = randomUUID();
    const [row]: VoiceSegment[] = await manager.query(
      `INSERT INTO ${VOICE_RECORDINGS} (id,"workspaceId","callId","accountSid","applicationSid",
       "conferenceSid","customerSid",epoch,capture,"nextAttemptAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'starting',clock_timestamp()+interval '10 seconds')
       ON CONFLICT ("workspaceId","callId",epoch) DO NOTHING RETURNING *`,
      [
        id,
        call.workspaceId,
        call.id,
        call.accountSid,
        call.applicationSid,
        call.state.sid,
        customerSid,
        epoch,
      ],
    );
    return row ?? null;
  }

  async changeControl(
    manager: EntityManager,
    row: VoiceSegment,
    capture: 'stopping' | 'uncertain',
    transferId?: string,
  ) {
    await manager.query(
      `UPDATE ${VOICE_RECORDINGS} SET capture=$2, "updatedAt"=clock_timestamp(),
      "nextAttemptAt"=clock_timestamp()+interval '10 seconds', error=CASE WHEN $2='uncertain' THEN 'control-unknown' END,
      "stopTransferId"=COALESCE($3,"stopTransferId")
      WHERE id=$1`,
      [row.id, capture, transferId ?? null],
    );
  }

  async recordEvidence(
    manager: EntityManager,
    row: VoiceSegment,
    evidence: RecordingEvidence,
    callback: boolean,
  ) {
    if (row.recordingSid && row.recordingSid !== evidence.sid)
      throw forbiddenConference();
    if (callback) {
      const [event]: { durationSeconds: number | null }[] = await manager.query(
        `INSERT INTO core."inconnectVoiceRecordingEvent" ("segmentId",status,"recordingSid","durationSeconds")
         VALUES ($1,$2,$3,$4) ON CONFLICT ("segmentId",status) DO UPDATE SET "receivedAt"=
           core."inconnectVoiceRecordingEvent"."receivedAt"
         WHERE core."inconnectVoiceRecordingEvent"."recordingSid"=EXCLUDED."recordingSid"
         RETURNING "durationSeconds"`,
        [row.id, evidence.status, evidence.sid, evidence.duration],
      );
      if (!event || event.durationSeconds !== evidence.duration)
        throw forbiddenConference();
    }
    if (row.capture === 'completed' || row.capture === 'absent') return true;
    if (
      evidence.status === 'in-progress' &&
      row.capture !== 'starting' &&
      !(row.capture === 'uncertain' && !row.recordingSid)
    )
      return row.capture === 'processing';
    const capture = {
      'in-progress': 'recording',
      stopped: 'processing',
      completed: 'completed',
      absent: 'absent',
    }[evidence.status];
    await manager.query(
      `UPDATE ${VOICE_RECORDINGS} SET "recordingSid"=$2, capture=$3,
      ingestion=CASE WHEN $3='completed' THEN 'pending' ELSE ingestion END,
      "durationSeconds"=$4, "updatedAt"=clock_timestamp(), "nextAttemptAt"=clock_timestamp(),
      "completedAt"=CASE WHEN $3 IN ('completed','absent') THEN clock_timestamp() END, error=NULL WHERE id=$1`,
      [row.id, evidence.sid, capture, evidence.duration],
    );
    return (
      capture === 'completed' ||
      capture === 'absent' ||
      capture === 'processing'
    );
  }

  async due(config: VoiceInboundConfig) {
    return this.dataSource.query<VoiceSegment[]>(
      `SELECT r.* FROM ${VOICE_RECORDINGS} r
       JOIN core."inconnectVoiceCall" call ON call.id=r."callId" AND call."workspaceId"=r."workspaceId"
         AND call."accountSid"=r."accountSid" AND call."applicationSid"=r."applicationSid"
         AND call.conference->>'sid'=r."conferenceSid"
       WHERE r."workspaceId"=$1 AND r."accountSid"=$2 AND r."applicationSid"=$3
         AND (to_jsonb(call)->>'lineId') IS NOT DISTINCT FROM $4::text
       AND r."nextAttemptAt"<=clock_timestamp() AND (r."leaseUntil" IS NULL OR r."leaseUntil"<=clock_timestamp())
       AND (r.ingestion IN ('pending','fetching') OR r.capture='processing' OR
         (r.capture IN ('starting','stopping','uncertain','recording') AND call.status='finished'))
       ORDER BY r."nextAttemptAt", r.id LIMIT 8`,
      [
        config.workspaceId,
        config.accountSid,
        config.applicationSid,
        config.line?.id ?? null,
      ],
    );
  }

  async claim(row: VoiceSegment) {
    const lease = randomUUID();
    const [result]: VoiceSegment[] = await this.dataSource.query(
      `WITH claimed AS (UPDATE ${VOICE_RECORDINGS} SET lease=$2,"leaseUntil"=clock_timestamp()+interval '2 minutes',
       attempts=attempts+1, ingestion=CASE WHEN ingestion='pending' THEN 'fetching' ELSE ingestion END
       WHERE id=$1 AND "nextAttemptAt"<=clock_timestamp() AND ("leaseUntil" IS NULL OR "leaseUntil"<=clock_timestamp())
         AND ingestion NOT IN ('available','error') AND capture<>'absent' RETURNING *)
       SELECT * FROM claimed`,
      [row.id, lease],
    );
    return result ?? null;
  }

  async release(row: VoiceSegment, error: string | null, permanent = false) {
    await this.dataSource.query(
      `UPDATE ${VOICE_RECORDINGS} SET lease=NULL, "leaseUntil"=NULL, error=$3,
       ingestion=CASE WHEN $4 THEN 'error' WHEN ingestion='fetching' THEN 'pending' ELSE ingestion END,
       "nextAttemptAt"=clock_timestamp()+make_interval(secs=>CASE WHEN $3::text IS NULL THEN 0
         ELSE LEAST(3600, 5 * (1 << LEAST(attempts,9))) END)
       WHERE id=$1 AND lease=$2`,
      [row.id, row.lease, error, permanent],
    );
  }
}
