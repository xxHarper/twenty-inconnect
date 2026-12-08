import { type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';

export const COMMERCIAL_LONG_CALL_SECONDS = 10;

const conference = `to_jsonb(call)->'conference'`;

// The browser/root leg alone is not evidence of an outbound contact attempt.
export const VOICE_COMMERCIAL_ATTEMPT_SQL = `(
  call.direction = 'inbound'
  OR (call.direction = 'outbound' AND call."startedAt" IS NOT NULL AND
    CASE WHEN ${conference} IS NULL OR ${conference} = 'null'::jsonb THEN
      EXISTS (
        SELECT 1 FROM core."inconnectVoiceCallLeg" leg
        WHERE leg."callId" = call.id AND leg."accountSid" = call."accountSid"
          AND leg.kind = 'destination'
      )
    ELSE EXISTS (
      SELECT 1 FROM jsonb_array_elements(${conference}->'participants') participant
      WHERE participant->>'id' = ${conference}->>'customer'
        AND participant->>'sid' IS NOT NULL
    ) END)
)`;

// Finished Conference rows retain disjoint intervals across holds and transfers.
// The existing Calls duration includes hold and consultation, so only use it
// for the legacy point-to-point calls where it is the verified bridge duration.
export const VOICE_COMMERCIAL_DURATION_SQL = `CASE
  WHEN call.status <> 'finished' THEN NULL
  WHEN call.result IN ('no-answer', 'busy', 'canceled', 'declined')
    AND call."answeredAt" IS NULL THEN 0
  WHEN call.result = 'answered' THEN CASE
    WHEN ${conference} IS NULL OR ${conference} = 'null'::jsonb
      THEN call."durationSeconds"
    WHEN call."endedAt" IS NOT NULL
      AND jsonb_typeof(${conference}->'intervals') = 'array'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(${conference}->'intervals') entry
        WHERE entry->>'kind' = 'conversation' AND entry->>'end' IS NULL
      )
      THEN (SELECT FLOOR(SUM(EXTRACT(EPOCH FROM (
        (entry->>'end')::timestamptz - (entry->>'start')::timestamptz
      ))))::int
      FROM jsonb_array_elements(${conference}->'intervals') entry
      WHERE entry->>'kind' = 'conversation')
  END
END`;

export type VoiceCommercialMetrics = {
  total: number;
  inbound: number;
  outbound: number;
  long: number;
  short: number;
  durationUnknown: number;
  durationSeconds: string | null;
  lastActivityAt: string | null;
};

// Consumers provide an authorized exact-record projection with one row per
// logical call and its final, confirmed conversation duration (or SQL NULL).
export const selectVoiceCommercialMetrics = <Entity extends ObjectLiteral>(
  query: SelectQueryBuilder<Entity>,
  lastActivitySql: string,
  longCallSeconds = COMMERCIAL_LONG_CALL_SECONDS,
) =>
  query
    .select('COUNT(*)::int', 'total')
    .addSelect(`COUNT(*) FILTER (WHERE direction = 'inbound')::int`, 'inbound')
    .addSelect(
      `COUNT(*) FILTER (WHERE direction = 'outbound')::int`,
      'outbound',
    )
    .addSelect(
      `COUNT(*) FILTER (WHERE "durationSeconds" >= :longCallSeconds)::int`,
      'long',
    )
    .addSelect(
      `COUNT(*) FILTER (WHERE "durationSeconds" < :longCallSeconds)::int`,
      'short',
    )
    .addSelect(
      'COUNT(*) FILTER (WHERE "durationSeconds" IS NULL)::int',
      'durationUnknown',
    )
    .addSelect('SUM("durationSeconds")::text', 'durationSeconds')
    .addSelect(lastActivitySql, 'lastActivityAt')
    .setParameter('longCallSeconds', longCallSeconds)
    .getRawOne<VoiceCommercialMetrics>();

type CommercialEvidenceScope = {
  workspaceId: string;
  objectId: string;
  recordId: string;
  longCallSeconds: number;
  minimumLongCalls: number;
  minimumShortCalls: number;
};

export const readCommercialVoiceEvidence = async (
  runner: Pick<import('typeorm').QueryRunner, 'query'>,
  {
    workspaceId,
    objectId,
    recordId,
    longCallSeconds,
    minimumLongCalls,
    minimumShortCalls,
  }: CommercialEvidenceScope,
  lock: boolean,
) => {
  // This exact-Lead predicate is internal to the authorized transition. Human
  // views must go through Voice history authority and its final SQL scope.
  const [result]: { satisfied: boolean }[] = await runner.query(
    `SELECT
         COUNT(*) FILTER (WHERE duration >= $4) >= $5
         OR COUNT(*) FILTER (WHERE duration < $4) >= $6 AS satisfied
       FROM (
         SELECT ${VOICE_COMMERCIAL_DURATION_SQL} AS duration
         FROM core."inconnectVoiceCall" call
         WHERE call."workspaceId" = $1 AND call."objectMetadataId" = $2
           AND call."recordId" = $3 AND call.status = 'finished'
           AND ${VOICE_COMMERCIAL_ATTEMPT_SQL}
         ${lock ? 'FOR SHARE OF call' : ''}
       ) evidence`,
    [
      workspaceId,
      objectId,
      recordId,
      longCallSeconds,
      minimumLongCalls,
      minimumShortCalls,
    ],
  );

  if (typeof result?.satisfied !== 'boolean') {
    throw new Error('Missing commercial Voice evidence');
  }

  return result.satisfied;
};
