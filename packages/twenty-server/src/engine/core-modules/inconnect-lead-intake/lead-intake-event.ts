import { type QueryRunner } from 'typeorm';

export type LeadIntakeEventIdentity = {
  source: 'META' | 'WHATSAPP';
  id: string;
  occurredAt: string;
  receivedAt: string;
  timestampSource: 'SUBMITTED_AT' | 'RECEIVED_AT';
};

export const leadIntakeEventTable = '"core"."inconnectLeadIntakeEvent"';

export const nextLeadReentryCount = async (
  runner: Pick<QueryRunner, 'query'>,
  scope: { workspaceId: string; objectMetadataId: string; recordId: string },
  currentCount: string | null,
): Promise<number | null> => {
  if (currentCount !== null) {
    const next = Number(currentCount) + 1;
    return /^\d+(?:\.0+)?$/.test(currentCount) && Number.isSafeInteger(next)
      ? next
      : null;
  }

  // The caller holds the CRM row lock. Leads that preceded LIR may have a
  // null counter. Initialize only for their first admitted LIR reentry; a
  // missing counter after an intake has been recorded is a conflict.
  const rows: { hasHistory: boolean }[] = await runner.query(
    `SELECT EXISTS(SELECT 1 FROM ${leadIntakeEventTable} WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 AND "recordId"=$3) AS "hasHistory"`,
    [scope.workspaceId, scope.objectMetadataId, scope.recordId],
  );
  if (rows.length !== 1 || typeof rows[0].hasHistory !== 'boolean')
    throw new Error('LEAD_INTAKE_COUNTER_UNAVAILABLE');
  return rows[0].hasHistory ? null : 1;
};

export const isLatestLeadIntake = async (
  runner: Pick<QueryRunner, 'query'>,
  scope: { workspaceId: string; objectMetadataId: string; recordId: string },
  event: LeadIntakeEventIdentity,
  currentDate: string | null,
): Promise<boolean> => {
  // The caller holds the exact CRM record lock. Compare PostgreSQL timestamps
  // directly so microsecond precision and the tie-break survive retries.
  const rows: { latest: boolean }[] = await runner.query(
    `SELECT CASE WHEN $8::timestamptz > $4::timestamptz THEN false
       ELSE COALESCE((SELECT ($4::timestamptz, $5::timestamptz, $6::text, $7::uuid) >
         ("occurredAt", "receivedAt", source, "eventId")
         FROM ${leadIntakeEventTable}
         WHERE "workspaceId"=$1 AND "objectMetadataId"=$2 AND "recordId"=$3 AND "profileApplied"
         ORDER BY "occurredAt" DESC, "receivedAt" DESC, source DESC, "eventId" DESC LIMIT 1),
         $8::timestamptz IS NULL OR $4::timestamptz > $8::timestamptz)
       END AS latest`,
    [
      scope.workspaceId,
      scope.objectMetadataId,
      scope.recordId,
      event.occurredAt,
      event.receivedAt,
      event.source,
      event.id,
      currentDate,
    ],
  );
  if (rows.length !== 1 || typeof rows[0].latest !== 'boolean') {
    throw new Error('LEAD_INTAKE_CHRONOLOGY_UNAVAILABLE');
  }
  return rows[0].latest;
};

export const appendLeadIntakeEvent = async (
  runner: Pick<QueryRunner, 'query'>,
  input: {
    workspaceId: string;
    objectMetadataId: string;
    recordId: string;
    event: LeadIntakeEventIdentity;
    classification: 'NEW' | 'REENTRY';
    profileApplied: boolean;
    attribution: Record<string, unknown> | null;
    attributionApplied?: boolean;
    attributionStatus?: 'AVAILABLE' | 'INCOMPLETE' | 'NOT_APPLICABLE';
    completedAtIntake?: boolean;
  },
) => {
  const {
    workspaceId,
    objectMetadataId,
    recordId,
    event,
    classification,
    profileApplied,
    attribution,
  } = input;
  // The provider receipt already owns admission and review. Retain a narrow
  // common commercial result without duplicating the provider's payload.
  await runner.query(
    `INSERT INTO ${leadIntakeEventTable}("workspaceId", "objectMetadataId", "recordId", source, "eventId", "occurredAt", "receivedAt", "timestampSource", classification, "profileApplied", attribution, "completedAtIntake", "attributionApplied", "attributionStatus")
     VALUES ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$8,$9,$10,$11::jsonb,$12,$13,$14)`,
    [
      workspaceId,
      objectMetadataId,
      recordId,
      event.source,
      event.id,
      event.occurredAt,
      event.receivedAt,
      event.timestampSource,
      classification,
      profileApplied,
      attribution,
      input.completedAtIntake ?? false,
      input.attributionApplied ?? (profileApplied && attribution !== null),
      input.attributionStatus ??
        (attribution === null ? 'NOT_APPLICABLE' : 'AVAILABLE'),
    ],
  );
};
