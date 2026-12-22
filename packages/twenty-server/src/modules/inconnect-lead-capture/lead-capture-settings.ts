import { randomUUID } from 'node:crypto';

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PermissionFlagType } from 'twenty-shared/constants';
import { FieldMetadataType } from 'twenty-shared/types';
import { z } from 'zod';

import {
  type CommunicationChannelActor,
  type CommunicationChannelAuth,
  requireCommunicationChannelActor,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-actor';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';

import { LeadCaptureCrm } from './lead-capture-crm';
import {
  type leadCaptureFormInput,
  type LeadCaptureStatus,
  type LeadCaptureMetaValues,
  LeadCaptureReview,
} from './lead-capture-input';
import {
  coerceLeadCaptureValue,
  isLeadCaptureMetaDestination,
  leadCaptureOptions,
  mapLeadCaptureAnswers,
} from './lead-capture-mapping';
import {
  LeadCaptureMeta,
  LeadCaptureMetaError,
  type LeadCaptureAnswers,
} from './lead-capture-meta';
import {
  leadCaptureAccountTable as account,
  leadCaptureAuditTable as audit,
  leadCaptureFormTable as form,
  leadCaptureHistoricalTable as historical,
  leadCaptureOutboxTable as outbox,
  leadCapturePageTable as page,
  leadCaptureReceiptTable as receipt,
  leadCaptureRevisionTable as revision,
} from './lead-capture-schema';
import {
  leadCaptureAudit,
  type LeadCapturePage,
  LeadCaptureStore,
} from './lead-capture-store';
import { assertLeadCaptureEnabled } from './lead-capture-webhook.controller';
import { withLeadCaptureTransaction } from './lead-capture-worker';

type FormInput = z.infer<typeof leadCaptureFormInput>;

@Injectable()
export class LeadCaptureSettings {
  constructor(
    private readonly store: LeadCaptureStore,
    private readonly meta: LeadCaptureMeta,
    private readonly crm: LeadCaptureCrm,
    private readonly permissions: PermissionsService,
    private readonly members: InconnectWorkspaceMemberService,
    private readonly recordAccess: InconnectRecordAccessAuthorizationService,
    private readonly orm: GlobalWorkspaceOrmManager,
  ) {}

  async publishIdentity(auth: CommunicationChannelAuth) {
    const actor = await this.authorize(auth);
    return withLeadCaptureTransaction(this.orm, async (runner) => {
      const schema = await this.crm.databaseSchema(runner, actor.workspaceId);
      await this.authorize(auth, runner.manager, schema, runner);
      if (
        !(await this.permissions.userHasWorkspaceSettingPermission({
          ...actor,
          setting: PermissionFlagType.DATA_MODEL,
        }))
      )
        throw new ForbiddenException();
      const model = await this.crm.model(actor.workspaceId, runner);
      const rights = (await this.permissions.getUserWorkspacePermissions(actor))
        .objectsPermissions[model.object.id];
      if (
        !model.email ||
        !rights?.canReadObjectRecords ||
        !rights.canUpdateObjectRecords ||
        [model.phone.id, model.email.id].some(
          (id) =>
            rights.restrictedFields[id]?.canRead === false ||
            rights.restrictedFields[id]?.canUpdate === false,
        )
      )
        throw new ForbiddenException();
      const created = await this.crm.publishIdentity(runner, actor.workspaceId);
      if (created)
        await leadCaptureAudit(
          runner,
          actor.workspaceId,
          'IDENTITY_PUBLISHED',
          { objectMetadataId: model.object.id },
          { actorId: actor.workspaceMemberId },
        );
      return { published: true };
    });
  }

  async list(auth: CommunicationChannelAuth) {
    const actor = await this.authorize(auth);
    const { workspaceId } = actor;
    const db = this.store.dataSource;
    const model = await this.crm.model(workspaceId);
    const rights = (await this.permissions.getUserWorkspacePermissions(actor))
      .objectsPermissions[model.object.id];
    const fields = this.writableFields(model, rights);
    const [accounts, pages, forms, teams, members, historicalRuns] =
      await Promise.all([
        db.query(
          `SELECT "accountId",name FROM ${account} WHERE "workspaceId"=$1 ORDER BY name,"accountId"`,
          [workspaceId],
        ),
        db.query(
          `SELECT "accountId","pageId",name,status FROM ${page} WHERE "workspaceId"=$1 ORDER BY name,"pageId"`,
          [workspaceId],
        ),
        db.query(
          `SELECT f.id, f.name, f."pageId", f."formId", f.active, f.revision::text, f."activeSince", f."scanThrough", f."scanError",
        c.configuration FROM ${form} f JOIN ${revision} c ON c."workspaceId"=f."workspaceId" AND c."formConfigId"=f.id AND c.revision=f.revision
        WHERE f."workspaceId"=$1 ORDER BY f.name,f.id`,
          [workspaceId],
        ),
        db.query(
          `SELECT id,name FROM core."inconnectCommercialTeam" WHERE "workspaceId"=$1 AND "deletedAt" IS NULL ORDER BY name,id`,
          [workspaceId],
        ),
        this.members.getAssignableWorkspaceMemberProfiles({
          manager: db.manager,
          workspaceId,
        }),
        db.query(
          `SELECT id,"formConfigId","startAt","endAt","completedAt",reason FROM ${historical}
        WHERE "workspaceId"=$1 ORDER BY "nextScanAt" DESC,id DESC LIMIT 30`,
          [workspaceId],
        ),
      ]);
    return {
      accounts,
      pages,
      forms,
      teams,
      historicalRuns,
      historicalEnabled:
        process.env.INCONNECT_LEAD_CAPTURE_HISTORICAL_ENABLED === 'true',
      members: members.map(({ id, firstName, lastName }) => ({
        id,
        name: `${firstName} ${lastName}`.trim(),
      })),
      fields: Array.from(fields.values()).map(
        ({ id, label, type, options, name }) => ({
          id,
          label,
          type,
          options: leadCaptureOptions({ id, name, label, type, options }),
        }),
      ),
      unit: {
        label: model.unit.label,
        type: model.unit.type,
        options:
          model.unit.type === FieldMetadataType.BOOLEAN
            ? [
                { value: 'true', label: 'True' },
                { value: 'false', label: 'False' },
              ]
            : leadCaptureOptions(model.unit),
      },
    };
  }

  async oauthStart(auth: CommunicationChannelAuth) {
    const actor = await this.authorize(auth);
    return {
      url: this.meta.authorize(
        this.meta.seal(String(Date.now() + 300_000), this.oauthScope(actor)),
      ),
    };
  }

  async oauthComplete(
    auth: CommunicationChannelAuth,
    input: { code: string; state: string },
  ) {
    const actor = await this.authorize(auth);
    let expiration: number;
    try {
      expiration = Number(this.meta.open(input.state, this.oauthScope(actor)));
    } catch {
      throw new ForbiddenException();
    }
    if (!Number.isSafeInteger(expiration) || expiration <= Date.now())
      throw new ForbiddenException();
    const connection = await this.meta.account(input.code);
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      await manager.query(
        `INSERT INTO ${account}("workspaceId","accountId",name,credential) VALUES ($1,$2,$3,$4)
        ON CONFLICT ("workspaceId","accountId") DO UPDATE SET name=EXCLUDED.name, credential=EXCLUDED.credential`,
        [
          actor.workspaceId,
          connection.accountId,
          connection.name,
          this.meta.seal(
            connection.token,
            `${actor.workspaceId}:account:${connection.accountId}`,
          ),
        ],
      );
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'META_ACCOUNT_CONNECTED',
        { accountId: connection.accountId },
        { actorId: actor.workspaceMemberId },
      );
      return { accountId: connection.accountId };
    });
  }

  async availablePages(auth: CommunicationChannelAuth, accountId: string) {
    const actor = await this.authorize(auth);
    return (await this.readPages(actor.workspaceId, accountId)).map(
      ({ id, name }) => ({ id, name }),
    );
  }

  async connectPage(
    auth: CommunicationChannelAuth,
    accountId: string,
    pageId: string,
  ) {
    const actor = await this.authorize(auth);
    const selected = (await this.readPages(actor.workspaceId, accountId)).find(
      ({ id }) => id === pageId,
    );
    if (!selected) throw new NotFoundException();
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      const rows: { pageId: string }[] = await manager.query(
        `INSERT INTO ${page} AS existing ("workspaceId","pageId","accountId",name,credential,generation)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT ("pageId") DO UPDATE SET "accountId"=EXCLUDED."accountId",name=EXCLUDED.name,
          credential=EXCLUDED.credential,generation=EXCLUDED.generation,
          status=CASE WHEN existing.status='SUBSCRIBED' THEN existing.status ELSE 'CONNECTED' END
        WHERE existing."workspaceId"=EXCLUDED."workspaceId" RETURNING "pageId"`,
        [
          actor.workspaceId,
          pageId,
          accountId,
          selected.name,
          this.meta.seal(
            selected.access_token,
            `${actor.workspaceId}:page:${pageId}`,
          ),
          randomUUID(),
        ],
      );
      if (!rows.length)
        throw new ConflictException({ code: 'META_PAGE_UNAVAILABLE' });
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'META_PAGE_CONNECTED',
        { pageId, accountId },
        { actorId: actor.workspaceMemberId },
      );
      return { pageId };
    });
  }

  async subscribe(auth: CommunicationChannelAuth, pageId: string) {
    const actor = await this.authorize(auth);
    const selected = await this.readPage(actor.workspaceId, pageId);
    await this.meta.subscribe(pageId, this.pageToken(selected));
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      const rows: { pageId: string }[] = await manager.query(
        `WITH updated AS (
        UPDATE ${page} SET status='SUBSCRIBED' WHERE "workspaceId"=$1 AND "pageId"=$2 AND generation=$3 RETURNING "pageId"
      ) SELECT "pageId" FROM updated`,
        [actor.workspaceId, pageId, selected.generation],
      );
      if (!rows.length)
        throw new ConflictException({ code: 'META_PAGE_CHANGED' });
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'META_PAGE_SUBSCRIBED',
        { pageId },
        { actorId: actor.workspaceMemberId },
      );
      return { pageId };
    });
  }

  async availableForms(auth: CommunicationChannelAuth, pageId: string) {
    const actor = await this.authorize(auth);
    return this.readForms(await this.readPage(actor.workspaceId, pageId));
  }

  async preview(
    auth: CommunicationChannelAuth,
    configuration: FormInput['configuration'],
    answers: LeadCaptureAnswers,
    metadata: LeadCaptureMetaValues = {},
  ) {
    const actor = await this.authorize(auth);
    const model = await this.crm.model(actor.workspaceId);
    const fields = this.writableFields(
      model,
      (await this.permissions.getUserWorkspacePermissions(actor))
        .objectsPermissions[model.object.id],
    );
    const result = mapLeadCaptureAnswers(
      configuration,
      answers,
      fields,
      metadata,
    );
    const unit = coerceLeadCaptureValue(model.unit, configuration.unit);
    return {
      values: [
        { label: model.phone.label, value: result.phone },
        { label: model.unit.label, value: unit },
        ...Array.from(fields.values())
          .filter(({ name }) =>
            Object.prototype.hasOwnProperty.call(result.payload, name),
          )
          .map(({ name, label }) => ({ label, value: result.payload[name] })),
      ],
    };
  }

  async save(auth: CommunicationChannelAuth, input: FormInput) {
    const actor = await this.authorize(auth);
    const { workspaceId } = actor;
    const { pageId, formId, configuration, active, expectedRevision } = input;
    const selectedPage = await this.readPage(workspaceId, pageId);
    const metaForm = (await this.readForms(selectedPage)).find(
      ({ id }) => id === formId,
    );
    if (!metaForm || (active && metaForm.status !== 'ACTIVE'))
      throw new LeadCaptureReview('META_FORM_UNAVAILABLE');
    const keys = new Set(metaForm.questions.map(({ key }) => key));
    if (
      !keys.has(configuration.identityQuestion) ||
      configuration.mappings.some(
        ({ question }) => question !== undefined && !keys.has(question),
      )
    ) {
      throw new LeadCaptureReview('META_QUESTION_UNAVAILABLE');
    }
    if (
      new Set(metaForm.questions.map(({ key }) => key)).size !==
      metaForm.questions.length
    )
      throw new LeadCaptureReview('META_QUESTION_AMBIGUOUS');
    return withLeadCaptureTransaction(this.orm, async (runner) => {
      await this.authorize(
        auth,
        runner.manager,
        await this.crm.databaseSchema(runner, workspaceId),
        runner,
      );
      const existing: { id: string; revision: string }[] = await runner.query(
        `SELECT id,revision::text FROM ${form}
        WHERE "workspaceId"=$1 AND "pageId"=$2 AND "formId"=$3 FOR UPDATE`,
        [workspaceId, pageId, formId],
      );
      if (existing[0]?.revision !== expectedRevision)
        throw new ConflictException({ code: 'FORM_REVISION_CHANGED' });
      const locked: { generation: string; status: string }[] =
        await runner.query(
          `SELECT generation,status FROM ${page}
        WHERE "workspaceId"=$1 AND "pageId"=$2 FOR SHARE`,
          [workspaceId, pageId],
        );
      if (
        locked[0]?.generation !== selectedPage.generation ||
        (active && locked[0].status !== 'SUBSCRIBED')
      )
        throw new LeadCaptureReview('META_PAGE_NOT_SUBSCRIBED');
      const model = await this.crm.model(workspaceId, runner);
      const rights = (await this.permissions.getUserWorkspacePermissions(actor))
        .objectsPermissions[model.object.id];
      const fields = this.writableFields(model, rights);
      coerceLeadCaptureValue(model.unit, configuration.unit);
      for (const mapping of configuration.mappings) {
        const field = fields.get(mapping.fieldId);
        if (!field) throw new ForbiddenException();
        if (
          mapping.meta !== undefined &&
          !isLeadCaptureMetaDestination(mapping.meta, field.type)
        )
          throw new LeadCaptureReview('INVALID_META_MAPPING_DESTINATION');
        if (mapping.fixed !== undefined)
          coerceLeadCaptureValue(field, mapping.fixed);
        if (mapping.fallback !== undefined)
          coerceLeadCaptureValue(field, mapping.fallback);
      }
      if (active)
        await this.crm.assertReady(runner, workspaceId, configuration);
      const row = existing[0];
      const id = row?.id ?? randomUUID();
      const nextRevision = (
        BigInt(row?.revision ?? '0') + BigInt(1)
      ).toString();
      if (row) {
        await runner.query(
          `UPDATE ${form} SET revision=$3, name=$4,
          "activeSince"=CASE WHEN $5::boolean AND NOT active THEN date_trunc('second',clock_timestamp())+interval '1 second' ELSE "activeSince" END,
          "scanThrough"=CASE WHEN $5::boolean AND NOT active THEN NULL ELSE "scanThrough" END,
          "scanAfter"=NULL,"scanUpper"=NULL,"scanLease"=NULL,"scanLeaseUntil"=NULL,
          "nextScanAt"=clock_timestamp(),"scanError"=NULL,active=$5 WHERE "workspaceId"=$1 AND id=$2`,
          [workspaceId, id, nextRevision, metaForm.name, active],
        );
      } else {
        await runner.query(
          `INSERT INTO ${form}(id,"workspaceId","pageId","formId",name,revision,active,"activeSince")
          VALUES ($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7 THEN date_trunc('second',clock_timestamp())+interval '1 second' END)`,
          [
            id,
            workspaceId,
            pageId,
            formId,
            metaForm.name,
            nextRevision,
            active,
          ],
        );
      }
      await runner.query(
        `INSERT INTO ${revision}("workspaceId","formConfigId",revision,configuration) VALUES ($1,$2,$3,$4)`,
        [workspaceId, id, nextRevision, configuration],
      );
      await leadCaptureAudit(
        runner,
        workspaceId,
        'FORM_SAVED',
        { formConfigId: id, revision: nextRevision, active },
        { actorId: actor.workspaceMemberId },
      );
      return { id, revision: nextRevision };
    });
  }

  private writableFields(
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    rights:
      | Awaited<
          ReturnType<PermissionsService['getUserWorkspacePermissions']>
        >['objectsPermissions'][string]
      | undefined,
  ) {
    const writable = (id: string) =>
      rights?.canUpdateObjectRecords &&
      rights.restrictedFields[id]?.canUpdate !== false &&
      rights.restrictedFields[id]?.canRead !== false;
    if (![model.phone.id, model.unit.id, model.owner.id].every(writable))
      throw new ForbiddenException();
    return new Map(
      model.fields
        .filter(({ id }) => writable(id))
        .map((field) => [field.id, field]),
    );
  }

  async pause(
    auth: CommunicationChannelAuth,
    id: string,
    expectedRevision: string,
  ) {
    const actor = await this.authorize(auth);
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      const rows: { revision: string }[] = await manager.query(
        `WITH updated AS (
        UPDATE ${form} SET active=false,revision=revision+1,"scanLease"=NULL,"scanLeaseUntil"=NULL
        WHERE "workspaceId"=$1 AND id=$2 AND revision=$3 AND active RETURNING revision
      ) SELECT revision::text FROM updated`,
        [actor.workspaceId, id, expectedRevision],
      );
      if (!rows.length)
        throw new ConflictException({ code: 'FORM_REVISION_CHANGED' });
      await manager.query(
        `INSERT INTO ${revision}("workspaceId","formConfigId",revision,configuration)
        SELECT "workspaceId","formConfigId",$4,configuration FROM ${revision} WHERE "workspaceId"=$1 AND "formConfigId"=$2 AND revision=$3`,
        [actor.workspaceId, id, expectedRevision, rows[0].revision],
      );
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'FORM_PAUSED',
        { formConfigId: id, revision: rows[0].revision },
        { actorId: actor.workspaceMemberId },
      );
      return { id, revision: rows[0].revision };
    });
  }

  async history(
    auth: CommunicationChannelAuth,
    filter: {
      formId?: string;
      pageId?: string;
      since?: string;
      until?: string;
      status?: LeadCaptureStatus;
      before?: string;
      receiptId?: string;
    },
  ) {
    const actor = await this.authorize(auth);
    const { workspaceId } = actor;
    const db = this.store.dataSource;
    if (filter.receiptId)
      return {
        attribution:
          (
            await db.query(
              `SELECT "originalAttribution" AS original, "graphAttribution" AS graph FROM ${receipt}
            WHERE "workspaceId"=$1 AND id=$2`,
              [workspaceId, filter.receiptId],
            )
          )[0] ?? null,
        events: await db.query(
          `SELECT event,detail,"createdAt" FROM ${audit}
      WHERE "workspaceId"=$1 AND "receiptId"=$2 ORDER BY "createdAt" DESC,id DESC LIMIT 100`,
          [workspaceId, filter.receiptId],
        ),
      };
    const rows = await db.query(
      `SELECT r.id, r."leadgenId", r.status, r.reason, r.source, r.attempts, r.duplicates::text,
      r.revision::text, r."submittedAt", r."nextAttemptAt", r."receivedAt"::text AS "receivedAt", f.name, f."pageId",
      r."formConfigId", committed."createdAt" AS "completedAt"
      FROM ${receipt} r JOIN ${form} f ON f."workspaceId"=r."workspaceId" AND f.id=r."formConfigId"
      LEFT JOIN ${outbox} committed ON committed."workspaceId"=r."workspaceId" AND committed."receiptId"=r.id
      WHERE r."workspaceId"=$1 AND ($2::uuid IS NULL OR f.id=$2) AND ($3::text IS NULL OR r.status=$3)
        AND ($4::uuid IS NULL OR (r."receivedAt",r.id) < (SELECT "receivedAt",id FROM ${receipt} WHERE "workspaceId"=$1 AND id=$4))
        AND ($5::text IS NULL OR f."pageId"=$5)
        AND ($6::timestamptz IS NULL OR r."receivedAt">=$6) AND ($7::timestamptz IS NULL OR r."receivedAt"<$7)
      ORDER BY r."receivedAt" DESC,r.id DESC LIMIT 50`,
      [
        workspaceId,
        filter.formId ?? null,
        filter.status ?? null,
        filter.before ?? null,
        filter.pageId ?? null,
        filter.since ?? null,
        filter.until ?? null,
      ],
    );
    return { rows };
  }

  async startHistorical(
    auth: CommunicationChannelAuth,
    id: string,
    input: { startAt: string; endAt: string },
  ) {
    const actor = await this.authorize(auth);
    if (process.env.INCONNECT_LEAD_CAPTURE_HISTORICAL_ENABLED !== 'true')
      throw new ForbiddenException();
    const start = Date.parse(input.startAt);
    const end = Date.parse(input.endAt);
    if (end > Date.now() || end <= start || end - start > 90 * 86_400_000)
      throw new LeadCaptureReview('HISTORICAL_WINDOW_INVALID');
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      const rows: { id: string }[] = await manager.query(
        `INSERT INTO ${historical}("workspaceId","formConfigId",revision,"startAt","endAt")
        SELECT f."workspaceId",f.id,f.revision,$3::timestamptz,$4::timestamptz FROM ${form} f
        JOIN ${page} p ON p."workspaceId"=f."workspaceId" AND p."pageId"=f."pageId"
        WHERE f."workspaceId"=$1 AND f.id=$2 AND f.active AND p.status='SUBSCRIBED' FOR SHARE OF f,p
        ON CONFLICT ("workspaceId","formConfigId") WHERE "completedAt" IS NULL DO NOTHING RETURNING id`,
        [actor.workspaceId, id, input.startAt, input.endAt],
      );
      if (!rows.length)
        throw new ConflictException({ code: 'HISTORICAL_IMPORT_UNAVAILABLE' });
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'HISTORICAL_REQUESTED',
        { importId: rows[0].id, formConfigId: id, ...input },
        { actorId: actor.workspaceMemberId },
      );
      return rows[0];
    });
  }

  async recordLink(auth: CommunicationChannelAuth, id: string) {
    const actor = await this.authorize(auth);
    if (!auth.user || !auth.workspace || !auth.workspaceMember)
      throw new ForbiddenException();
    const model = await this.crm.model(actor.workspaceId);
    const rows: { recordId: string }[] = await this.store.dataSource.query(
      `SELECT "recordId" FROM ${receipt}
      WHERE "workspaceId"=$1 AND id=$2 AND "objectMetadataId"=$3 AND status IN ('CREATED','REENTRY')`,
      [actor.workspaceId, id, model.object.id],
    );
    if (!rows[0]) throw new NotFoundException();
    const authContext = buildUserAuthContext({
      user: auth.user,
      workspace: auth.workspace,
      userWorkspaceId: actor.userWorkspaceId,
      workspaceMember: auth.workspaceMember,
      workspaceMemberId: actor.workspaceMemberId,
    });
    const readable = await this.recordAccess.isRecordReadable({
      workspaceId: actor.workspaceId,
      objectMetadataId: model.object.id,
      authContext,
      recordId: rows[0].recordId,
    });
    if (!readable) throw new NotFoundException();
    return {
      recordId: rows[0].recordId,
      objectNameSingular: model.object.nameSingular,
    };
  }

  async retry(
    auth: CommunicationChannelAuth,
    id: string,
    useCurrentRevision: boolean,
  ) {
    const actor = await this.authorize(auth);
    return this.store.dataSource.transaction(async (manager) => {
      await this.authorize(auth, manager);
      const rows: { id: string; originalRevision: string; revision: string }[] =
        await manager.query(
          `WITH current_form AS (
        SELECT f.id,f.revision,r.revision AS "originalRevision" FROM ${form} f JOIN ${receipt} r ON r."workspaceId"=f."workspaceId" AND r."formConfigId"=f.id
        WHERE r."workspaceId"=$1 AND r.id=$2 AND f.active FOR SHARE OF f FOR UPDATE OF r
      ), updated AS (
        UPDATE ${receipt} r SET status='RECEIVED',"nextAttemptAt"=clock_timestamp(),reason=NULL,
          revision=CASE WHEN $3 THEN f.revision ELSE r.revision END FROM current_form f
        WHERE r."workspaceId"=$1 AND r.id=$2 AND r."formConfigId"=f.id AND r.status IN ('ERROR','RETRY','REVIEW')
        RETURNING r.id,f."originalRevision",r.revision
      ) SELECT id,"originalRevision"::text,revision::text FROM updated`,
          [actor.workspaceId, id, useCurrentRevision],
        );
      if (!rows.length)
        throw new ConflictException({ code: 'RETRY_UNAVAILABLE' });
      await leadCaptureAudit(
        manager,
        actor.workspaceId,
        'RETRY_REQUESTED',
        {
          useCurrentRevision,
          originalRevision: rows[0].originalRevision,
          revision: rows[0].revision,
        },
        { receiptId: id, actorId: actor.workspaceMemberId },
      );
      return { id };
    });
  }

  private async authorize(
    auth: CommunicationChannelAuth,
    manager = this.store.dataSource.manager,
    databaseSchema?: string,
    queryRunner?: WorkspaceQueryRunner,
  ) {
    assertLeadCaptureEnabled();
    const actor = requireCommunicationChannelActor(auth);
    if (
      !(await this.members.isCurrentWorkspaceMember({
        manager,
        ...actor,
        databaseSchema,
        queryRunner,
      })) ||
      !(await this.permissions.userHasWorkspaceSettingPermission({
        ...actor,
        setting: PermissionFlagType.SECURITY,
      }))
    )
      throw new ForbiddenException();
    return actor;
  }

  private oauthScope(actor: CommunicationChannelActor) {
    return `${actor.workspaceId}:oauth:${actor.userWorkspaceId}:${actor.workspaceMemberId}`;
  }

  private pageToken(row: LeadCapturePage) {
    return this.meta.open(
      row.credential,
      `${row.workspaceId}:page:${row.pageId}`,
    );
  }

  private async readPage(workspaceId: string, pageId: string) {
    const rows: LeadCapturePage[] = await this.store.dataSource.query(
      `SELECT * FROM ${page} WHERE "workspaceId"=$1 AND "pageId"=$2`,
      [workspaceId, pageId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async readForms(row: LeadCapturePage) {
    try {
      return await this.meta.forms(row.pageId, this.pageToken(row));
    } catch (error) {
      if (
        error instanceof LeadCaptureMetaError &&
        error.reason === 'META_RECONNECT'
      ) {
        await this.store.dataSource.transaction((manager) =>
          this.store.reconnectRequired(manager, row),
        );
      }
      throw error;
    }
  }

  private async readPages(workspaceId: string, accountId: string) {
    const rows: { credential: string }[] = await this.store.dataSource.query(
      `SELECT credential FROM ${account} WHERE "workspaceId"=$1 AND "accountId"=$2`,
      [workspaceId, accountId],
    );
    if (!rows[0]) throw new NotFoundException();
    return this.meta.pages(
      this.meta.open(rows[0].credential, `${workspaceId}:account:${accountId}`),
    );
  }
}
