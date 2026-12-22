import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';

import { type LeadCaptureStatus } from './lead-capture-input';
import {
  type LeadCaptureGraphAttribution,
  type LeadCaptureNotice,
} from './lead-capture-meta';
import {
  leadCaptureAuditTable as audit,
  leadCaptureFormTable as form,
  leadCaptureHistoricalTable as historical,
  leadCaptureOutboxTable as outbox,
  leadCapturePageTable as page,
  leadCaptureReceiptTable as receipt,
  leadCaptureRevisionTable as revision,
} from './lead-capture-schema';

export type LeadCapturePage = {
  workspaceId: string;
  pageId: string;
  name: string;
  accountId: string;
  credential: string;
  generation: string;
  status: 'CONNECTED' | 'SUBSCRIBED' | 'RECONNECT_REQUIRED';
};

export type LeadCaptureClaim = Pick<
  LeadCapturePage,
  'workspaceId' | 'pageId' | 'credential' | 'generation'
> & {
  id: string;
  formId: string;
  formConfigId: string;
  leadgenId: string;
  lease: string;
  attempts: number;
};

type RecoveryClaim = Pick<
  LeadCaptureClaim,
  | 'id'
  | 'workspaceId'
  | 'pageId'
  | 'formId'
  | 'lease'
  | 'generation'
  | 'credential'
> & {
  scanAfter: string | null;
  lowerEpoch: string;
  upperEpoch: string;
};
type HistoricalClaim = RecoveryClaim & {
  formConfigId: string;
  revision: string;
};

export const leadCaptureAudit = (
  manager: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  event: string,
  detail: object,
  refs: { receiptId?: string; actorId?: string } = {},
) =>
  manager.query(
    `INSERT INTO ${audit}("workspaceId", "receiptId", "actorId", event, detail) VALUES ($1,$2,$3,$4,$5)`,
    [workspaceId, refs.receiptId ?? null, refs.actorId ?? null, event, detail],
  );

@Injectable()
export class LeadCaptureStore {
  constructor(@InjectDataSource() readonly dataSource: DataSource) {}

  async accept(events: LeadCaptureNotice[]) {
    await this.dataSource.transaction(async (manager) => {
      // Stable ordering avoids sibling deliveries locking forms in opposite orders.
      for (const event of [...events].sort(
        (a, b) =>
          a.pageId.localeCompare(b.pageId) ||
          a.formId.localeCompare(b.formId) ||
          a.leadgenId.localeCompare(b.leadgenId),
      )) {
        await this.capture(manager, event, 'WEBHOOK');
      }
    });
  }

  private async capture(
    manager: EntityManager,
    event: LeadCaptureNotice,
    source: 'WEBHOOK' | 'RECOVERY' | 'HISTORICAL',
    historicalScope?: Pick<HistoricalClaim, 'formConfigId' | 'revision'>,
  ) {
    const rows: {
      id: string;
      workspaceId: string;
      formConfigId: string;
      duplicates: string;
      revision: string;
    }[] = await manager.query(
      `
      INSERT INTO ${receipt} AS existing ("workspaceId", "formConfigId", revision, "leadgenId", source, "submittedAt", "originalAttribution")
      SELECT f."workspaceId", f.id, coalesce($7::bigint, f.revision), $3, $4, $5::timestamptz,
        $8::jsonb || jsonb_build_object('pageId', f."pageId", 'pageName', p.name, 'formId', f."formId", 'formName', f.name)
      FROM ${form} f JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
      WHERE f."pageId"=$1 AND f."formId"=$2 AND f.active
        AND (f."activeSince" <= $5::timestamptz OR ($4='HISTORICAL' AND f.id=$6))
      FOR SHARE OF f
      ON CONFLICT ("workspaceId", "leadgenId") DO UPDATE SET duplicates=existing.duplicates+1
      WHERE existing."formConfigId"=EXCLUDED."formConfigId" AND $4='WEBHOOK'
      RETURNING id, "workspaceId", "formConfigId", duplicates::text, revision::text`,
      [
        event.pageId,
        event.formId,
        event.leadgenId,
        source,
        event.submittedAt,
        historicalScope?.formConfigId ?? null,
        historicalScope?.revision ?? null,
        event.attribution ?? {},
      ],
    );

    for (const row of rows) {
      await leadCaptureAudit(
        manager,
        row.workspaceId,
        row.duplicates === '0' ? 'RECEIVED' : 'DUPLICATE',
        { source, revision: row.revision },
        { receiptId: row.id },
      );
    }
  }

  async freezeGraphAttribution(
    claim: LeadCaptureClaim,
    attribution: LeadCaptureGraphAttribution & {
      status: string;
      submittedAt: string | null;
    },
  ) {
    const rows: { originalAttribution: object; graphAttribution: object }[] =
      await this.dataSource.query(
        `
      WITH frozen AS (
        UPDATE ${receipt} SET "graphAttribution"=coalesce("graphAttribution",$4::jsonb)
        WHERE "workspaceId"=$1 AND id=$2 AND lease=$3 AND "leaseUntil">clock_timestamp()
        RETURNING "originalAttribution","graphAttribution"
      ) SELECT * FROM frozen`,
        [claim.workspaceId, claim.id, claim.lease, attribution],
      );
    return rows[0];
  }

  async claim() {
    const rows: LeadCaptureClaim[] = await this.dataSource.query(
      `
      WITH candidate AS (
        SELECT r.id FROM ${receipt} r
        JOIN ${form} f ON f."workspaceId"=r."workspaceId" AND f.id=r."formConfigId"
        JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
        WHERE f.active AND p.status='SUBSCRIBED' AND (r.source<>'HISTORICAL' OR $2::boolean) AND (
          (r.status IN ('RECEIVED','RETRY') AND r."nextAttemptAt" <= clock_timestamp()) OR
          (r.status='PROCESSING' AND r."leaseUntil" <= clock_timestamp())
        )
        ORDER BY r."nextAttemptAt", r.id LIMIT 1 FOR UPDATE OF r SKIP LOCKED
      ), claimed AS (
        UPDATE ${receipt} r SET status='PROCESSING', lease=$1, attempts=r.attempts+1,
          "leaseUntil"=clock_timestamp()+interval '90 seconds'
        FROM candidate WHERE r.id=candidate.id RETURNING r.*
      ), logged AS (
        INSERT INTO ${audit}("workspaceId","receiptId",event,detail)
        SELECT "workspaceId",id,'ATTEMPT',jsonb_build_object('attempt',attempts) FROM claimed
      )
      SELECT r.id, r."workspaceId", r."formConfigId", r."leadgenId", r.lease, r.attempts,
        f."pageId", f."formId", p.credential, p.generation
      FROM claimed r JOIN ${form} f ON f."workspaceId"=r."workspaceId" AND f.id=r."formConfigId"
      JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"`,
      [
        randomUUID(),
        process.env.INCONNECT_LEAD_CAPTURE_HISTORICAL_ENABLED === 'true',
      ],
    );
    return rows[0];
  }

  async lockClaim(
    manager: Pick<QueryRunner, 'query'>,
    claim: LeadCaptureClaim,
  ) {
    const formRows: { active: boolean; generation: string; status: string }[] =
      await manager.query(
        `
      SELECT f.active, p.generation, p.status FROM ${form} f
      JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
      WHERE f."workspaceId"=$1 AND f.id=$2 FOR SHARE OF f,p`,
        [claim.workspaceId, claim.formConfigId],
      );
    if (
      !formRows[0]?.active ||
      formRows[0].generation !== claim.generation ||
      formRows[0].status !== 'SUBSCRIBED'
    )
      return undefined;

    const rows: {
      configuration: unknown;
      receivedAt: string;
      submittedAt: string;
    }[] = await manager.query(
      `
      SELECT cfg.configuration, r."receivedAt"::text AS "receivedAt", to_char(r."submittedAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "submittedAt" FROM ${receipt} r JOIN ${revision} cfg
      ON cfg."workspaceId"=r."workspaceId" AND cfg."formConfigId"=r."formConfigId" AND cfg.revision=r.revision
      WHERE r."workspaceId"=$1 AND r.id=$2 AND r.lease=$3 AND r."leaseUntil">clock_timestamp()
      FOR UPDATE OF r`,
      [claim.workspaceId, claim.id, claim.lease],
    );
    return rows[0];
  }

  async complete(
    manager: Pick<QueryRunner, 'query'>,
    claim: LeadCaptureClaim,
    status: LeadCaptureStatus,
    reason?: string,
    record?: {
      recordId: string;
      objectMetadataId: string;
      intakeTimestampSource?: 'SUBMITTED_AT' | 'RECEIVED_AT';
    },
  ) {
    const rows: { id: string }[] = await manager.query(
      `
      WITH updated AS (
        UPDATE ${receipt} SET status=$4, reason=$5, "recordId"=$6,"objectMetadataId"=$7,
        "nextAttemptAt"=clock_timestamp()+make_interval(secs => least(3600, 30 * power(2,least(attempts,7)))::integer),
        lease=NULL, "leaseUntil"=NULL WHERE "workspaceId"=$1 AND id=$2 AND lease=$3 RETURNING id
      ) SELECT id FROM updated`,
      [
        claim.workspaceId,
        claim.id,
        claim.lease,
        status,
        reason ?? null,
        record?.recordId ?? null,
        record?.objectMetadataId ?? null,
      ],
    );
    if (rows.length !== 1) return false;

    await leadCaptureAudit(
      manager,
      claim.workspaceId,
      status,
      {
        reason,
        attempt: claim.attempts,
        ...(record?.intakeTimestampSource
          ? { intakeTimestampSource: record.intakeTimestampSource }
          : {}),
      },
      { receiptId: claim.id },
    );
    if (status === 'CREATED' || status === 'REENTRY') {
      await manager.query(
        `INSERT INTO ${outbox}("workspaceId","receiptId",outcome) VALUES ($1,$2,$3)`,
        [claim.workspaceId, claim.id, status],
      );
    }
    return true;
  }

  async reconnectRequired(
    manager: EntityManager,
    item: Pick<LeadCapturePage, 'workspaceId' | 'pageId' | 'generation'>,
  ) {
    const changed: { pageId: string }[] = await manager.query(
      `WITH updated AS (
      UPDATE ${page} SET status='RECONNECT_REQUIRED' WHERE "workspaceId"=$1 AND "pageId"=$2 AND generation=$3
      AND status<>'RECONNECT_REQUIRED' RETURNING "pageId"
    ) SELECT "pageId" FROM updated`,
      [item.workspaceId, item.pageId, item.generation],
    );
    if (changed.length === 1)
      await leadCaptureAudit(manager, item.workspaceId, 'RECONNECT_REQUIRED', {
        pageId: item.pageId,
      });
  }

  async claimRecovery() {
    const rows: RecoveryClaim[] = await this.dataSource.query(
      `
      WITH eligible AS (
        SELECT f.id FROM ${form} f JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
        WHERE f.active AND p.status='SUBSCRIBED' AND f."nextScanAt"<=clock_timestamp()
          AND (f."scanLeaseUntil" IS NULL OR f."scanLeaseUntil"<=clock_timestamp())
        ORDER BY f."nextScanAt", f.id LIMIT 1 FOR UPDATE OF f SKIP LOCKED
      ), claimed AS (
        UPDATE ${form} f SET "scanLease"=$1,"scanLeaseUntil"=clock_timestamp()+interval '45 seconds',
          "scanUpper"=coalesce(f."scanUpper", date_trunc('second', clock_timestamp()))
        FROM eligible WHERE f.id=eligible.id RETURNING f.*
      ) SELECT f.id, f."workspaceId", f."pageId", f."formId", f."scanAfter", p.credential,p.generation,
        f."scanLease" AS lease,
        ceil(extract(epoch FROM greatest(f."activeSince", f."scanThrough"-interval '10 minutes')))::bigint::text AS "lowerEpoch",
        extract(epoch FROM f."scanUpper")::bigint::text AS "upperEpoch"
      FROM claimed f JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"`,
      [randomUUID()],
    );
    return rows[0];
  }

  async finishRecovery(
    claim: RecoveryClaim,
    events: LeadCaptureNotice[],
    cursor?: string,
    reason?: string,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const rows: { active: boolean; generation: string }[] =
        await manager.query(
          `
        SELECT f.active, p.generation FROM ${form} f JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
        WHERE f."workspaceId"=$1 AND f.id=$2 AND f."scanLease"=$3 FOR UPDATE OF f FOR SHARE OF p`,
          [claim.workspaceId, claim.id, claim.lease],
        );
      if (!rows[0]?.active || rows[0].generation !== claim.generation) return;
      for (const event of events)
        await this.capture(manager, event, 'RECOVERY');
      await manager.query(
        `UPDATE ${form} SET "scanLease"=NULL, "scanLeaseUntil"=NULL,
        "scanAfter"=CASE WHEN $5::text IS NULL THEN $4 WHEN $5='META_CURSOR_INVALID' THEN NULL ELSE "scanAfter" END,
        "scanThrough"=CASE WHEN $4::text IS NULL AND $5::text IS NULL THEN "scanUpper" ELSE "scanThrough" END,
        "scanUpper"=CASE WHEN $4::text IS NULL AND $5::text IS NULL THEN NULL ELSE "scanUpper" END,
        "nextScanAt"=clock_timestamp()+CASE WHEN $5::text IS NOT NULL THEN interval '5 minutes'
          WHEN $4::text IS NOT NULL THEN interval '0 seconds' ELSE interval '5 minutes' END,
        "scanError"=$5 WHERE "workspaceId"=$1 AND id=$2 AND "scanLease"=$3`,
        [
          claim.workspaceId,
          claim.id,
          claim.lease,
          cursor ?? null,
          reason ?? null,
        ],
      );
      if (reason === 'META_RECONNECT')
        await this.reconnectRequired(manager, claim);
    });
  }

  async claimHistorical() {
    const rows: HistoricalClaim[] = await this.dataSource.query(
      `WITH eligible AS (
      SELECT h.id FROM ${historical} h JOIN ${form} f ON f."workspaceId"=h."workspaceId" AND f.id=h."formConfigId"
      JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
      WHERE f.active AND p.status='SUBSCRIBED' AND h."completedAt" IS NULL AND h."nextScanAt"<=clock_timestamp()
        AND (h."leaseUntil" IS NULL OR h."leaseUntil"<=clock_timestamp())
      ORDER BY h."nextScanAt",h.id LIMIT 1 FOR UPDATE OF h SKIP LOCKED
    ), claimed AS (
      UPDATE ${historical} h SET lease=$1,"leaseUntil"=clock_timestamp()+interval '45 seconds'
      FROM eligible WHERE h.id=eligible.id RETURNING h.*
    ) SELECT h.id,h."workspaceId",h."formConfigId",h.revision::text,h.lease,h."scanAfter",
      f."pageId",f."formId",p.credential,p.generation,
      extract(epoch FROM h."startAt")::bigint::text AS "lowerEpoch", extract(epoch FROM h."endAt")::bigint::text AS "upperEpoch"
    FROM claimed h JOIN ${form} f ON f."workspaceId"=h."workspaceId" AND f.id=h."formConfigId"
    JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"`,
      [randomUUID()],
    );
    return rows[0];
  }

  async finishHistorical(
    claim: HistoricalClaim,
    events: LeadCaptureNotice[],
    after?: string,
    reason?: string,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const rows: { id: string }[] = await manager.query(
        `SELECT h.id FROM ${historical} h
        JOIN ${form} f ON f."workspaceId"=h."workspaceId" AND f.id=h."formConfigId"
        JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
        WHERE h."workspaceId"=$1 AND h.id=$2 AND h.lease=$3 AND p.generation=$4 AND f.active AND p.status='SUBSCRIBED'
        FOR UPDATE OF h FOR SHARE OF f,p`,
        [claim.workspaceId, claim.id, claim.lease, claim.generation],
      );
      if (!rows.length) return;
      for (const event of events)
        await this.capture(manager, event, 'HISTORICAL', claim);
      await manager.query(
        `UPDATE ${historical} SET lease=NULL,"leaseUntil"=NULL,reason=$5,
        "scanAfter"=CASE WHEN $5::text IS NULL THEN $4 WHEN $5='META_CURSOR_INVALID' THEN NULL ELSE "scanAfter" END,
        "completedAt"=CASE WHEN $4::text IS NULL AND $5::text IS NULL THEN clock_timestamp() END,
        "nextScanAt"=clock_timestamp()+CASE WHEN $5::text IS NULL THEN interval '0 seconds' ELSE interval '5 minutes' END
        WHERE "workspaceId"=$1 AND id=$2 AND lease=$3`,
        [
          claim.workspaceId,
          claim.id,
          claim.lease,
          after ?? null,
          reason ?? null,
        ],
      );
      if (reason === 'META_RECONNECT')
        await this.reconnectRequired(manager, claim);
      if (!after && !reason)
        await leadCaptureAudit(
          manager,
          claim.workspaceId,
          'HISTORICAL_SCAN_COMPLETE',
          { importId: claim.id },
        );
    });
  }
}
