import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { LeadIntakeReaderService } from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-reader.service';

import { type Request } from 'express';
import { msg } from '@lingui/core/macro';
import { FieldMetadataType } from 'twenty-shared/types';

import { CommonCreateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-create-one-query-runner.service';
import { CommonUpdateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-update-one-query-runner.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { withFieldHistoryOrigin } from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  type AdditionalFolioOrigin,
  additionalFolioProof,
  additionalFolioUnavailable,
  verifyAdditionalFolioContext,
} from 'src/engine/core-modules/inconnect-commercial-process/additional-folio-context';
import { invalidCommercialContactRequirements } from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-definition';
import { resolveCommercialInitialState } from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import {
  checkCommercialContact,
  type CommercialContactStatus,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-evidence';
import { CommercialProcessEntity } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.entity';
import { CommercialTransitionEntity } from 'src/engine/core-modules/inconnect-commercial-process/commercial-transition.entity';
import {
  commercialOptionValue,
  invalidCommercialProcess,
  resolveCommercialProcess,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import {
  assertCommercialNumberUnique,
  commercialTable,
  loadCommercialFieldRules,
  loadCommercialStorage,
  quoteCommercialIdentifier,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import {
  commercialRequestHash,
  invalidTransition,
  parseCommercialTransition,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-transition-input';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { getWorkspaceContext } from 'src/engine/twenty-orm/storage/orm-workspace-context.storage';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { withWorkspaceWriteTransaction } from 'src/engine/twenty-orm/utils/with-workspace-write-transaction.util';
import { selectVoiceCommercialMetrics } from 'src/modules/inconnect-voice/inconnect-voice-commercial-activity';
import { InconnectVoiceService } from 'src/modules/inconnect-voice/inconnect-voice.service';

const RECORD_ALIAS = 'commercial_record';
const getKey = (field: FieldMetadataEntity, value: unknown) => {
  const options = field.options as { id?: string; value: string }[] | null;
  const option = options?.find((item) => item.value === value);
  return option
    ? option.id
      ? `id:${option.id}`
      : `value:${option.value}`
    : null;
};
const isFieldWritable = (field: FieldMetadataEntity) =>
  field.isActive && field.isUIEditable !== false;

@Injectable()
export class CommercialProcessService {
  private readonly logger = new Logger(CommercialProcessService.name);

  constructor(
    private readonly workspaceOrm: GlobalWorkspaceOrmManager,
    private readonly core: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly create: CommonCreateOneQueryRunnerService,
    private readonly update: CommonUpdateOneQueryRunnerService,
    private readonly voice: InconnectVoiceService,
    private readonly twentyConfig: TwentyConfigService,
    private readonly intakeReader: LeadIntakeReaderService,
  ) {}

  async state(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
    request?: Request,
  ) {
    const state = await this.inTransaction(auth, async (runner) => {
      const process = await this.load(
        runner,
        auth.workspace.id,
        objectId,
        false,
      );
      if (!process) return null;
      const { record, canEdit } = await this.readRecord(
        runner,
        auth,
        process,
        recordId,
        process.configuration.definition?.contactRequirements
          ? 'pessimistic_read'
          : false,
      );
      let contact: CommercialContactStatus = { state: 'not-applicable' };
      if (
        canEdit &&
        process.configuration.definition?.contactRequirements !== undefined
      ) {
        await runner.query('SAVEPOINT commercial_contact_preview');
        try {
          contact = await checkCommercialContact({
            runner,
            process,
            workspaceId: auth.workspace.id,
            recordId,
            currentStage: record.stage,
            lock: false,
          });
        } catch {
          await runner.query(
            'ROLLBACK TO SAVEPOINT commercial_contact_preview',
          );
          this.logger.warn('Commercial contact preview is unavailable.');
          contact = { state: 'unavailable' };
        }
        await runner.query('RELEASE SAVEPOINT commercial_contact_preview');
      }
      const origin = {
        leadObjectId: objectId,
        leadRecordId: recordId,
        processRevision: process.configuration.revision,
      };
      const secret = this.twentyConfig.get('APP_SECRET');
      const additionalFolioContext =
        secret &&
        getKey(process.stage, record.stage) ===
          process.configuration.definition?.completedOptionKey
          ? {
              ...origin,
              proof: additionalFolioProof(
                secret,
                auth,
                process.folio.id,
                origin,
              ),
            }
          : undefined;

      return {
        version: record.version,
        processRevision: process.configuration.revision,
        rulesRevision: process.revisions.rules,
        dependenciesRevision: process.revisions.dependencies,
        stage: record.stage,
        phase: record.phase,
        values: record.values,
        canEdit,
        contact,
        additionalFolioContext,
        recentIntakes: await this.intakeReader?.recent(
          auth,
          objectId,
          recordId,
        ),
      };
    });

    if (
      !request ||
      request.workspace?.id !== auth.workspace.id ||
      request.workspaceMemberId !== auth.workspaceMemberId ||
      request.userWorkspaceId !== auth.userWorkspaceId ||
      !state ||
      state.contact.state !== 'required'
    ) {
      return state;
    }

    // Only the Voice history projection may contribute counts to a human response.
    try {
      const calls = await this.voice.commercialActivityQuery(
        request,
        objectId,
        recordId,
      );
      if (!calls) return state;
      const metrics = await selectVoiceCommercialMetrics(
        calls.connection
          .createQueryBuilder()
          .addCommonTableExpression(calls, 'activity')
          .from('activity', 'activity'),
        'MAX("occurredAt")',
        state.contact.thresholds.longCallSeconds,
      );
      if (!metrics) return state;
      return {
        ...state,
        contact: {
          ...state.contact,
          visibleCalls: {
            long: metrics.long,
            short: metrics.short,
            unconfirmed: metrics.durationUnknown,
          },
        },
      };
    } catch {
      return state;
    }
  }

  folioAttribution(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
  ) {
    return this.intakeReader.folioAttribution(auth, objectId, recordId);
  }

  leadIntakeHistory(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
    before: unknown,
  ) {
    return this.intakeReader.page(auth, objectId, recordId, before);
  }

  verifyAdditionalFolioOrigin(
    auth: UserWorkspaceAuthContext,
    folioObjectId: string,
    raw: unknown,
  ) {
    return verifyAdditionalFolioContext(
      this.twentyConfig.get('APP_SECRET'),
      auth,
      folioObjectId,
      raw,
    );
  }

  async lockAdditionalFolioLead(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    folioObjectId: string,
    origin: AdditionalFolioOrigin,
    replay: boolean,
  ) {
    const process = await this.load(
      runner,
      auth.workspace.id,
      origin.leadObjectId,
      !replay,
      true,
    );
    const definition = process?.configuration.definition;
    if (
      !process ||
      !definition ||
      process.folio.id !== folioObjectId ||
      (!replay && process.configuration.revision !== origin.processRevision)
    ) {
      throw additionalFolioUnavailable();
    }

    const query = this.recordQuery(runner, auth, process.lead.nameSingular);
    const permission = query.objectRecordsPermissions[process.lead.id];
    const idField = this.idField(process.lead.id);
    const requiredReadFields = [
      idField,
      definition.leadFoliosFieldId,
      definition.stageFieldId,
    ];
    if (
      !idField ||
      !permission?.canReadObjectRecords ||
      requiredReadFields.some(
        (id) => permission.restrictedFields[id]?.canRead === false,
      )
    ) {
      throw additionalFolioUnavailable();
    }

    query
      .select(`${RECORD_ALIAS}.id`, 'id')
      .where(`${RECORD_ALIAS}.id = :recordId`, {
        recordId: origin.leadRecordId,
      })
      .setLock('pessimistic_read');
    if (!replay) {
      const stage = commercialOptionValue(
        process.stage,
        definition.completedOptionKey,
      );
      if (stage === undefined) {
        throw additionalFolioUnavailable();
      }
      query.andWhere(
        `"${RECORD_ALIAS}".${quoteCommercialIdentifier(process.stage.name)} = :stage`,
        { stage },
      );
    }
    if (!(await query.getRawOne())) {
      throw additionalFolioUnavailable();
    }

    return {
      numberFieldId: process.number.id,
      dateFieldId: process.date.id,
      relationFieldId: process.relation.id,
    };
  }

  async history(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
  ) {
    return this.inTransaction(auth, async (runner) => {
      const process = await this.load(
        runner,
        auth.workspace.id,
        objectId,
        false,
      );
      if (!process) return [];
      await this.readRecord(runner, auth, process, recordId, false);
      const transitions = await this.ledger(runner, auth.workspace.id, objectId)
        .andWhere('transition."recordId" = :recordId', { recordId })
        .andWhere('transition."appliedAt" IS NOT NULL')
        .andWhere(
          `transition.snapshot->>'stageFieldId' = :stageFieldId AND transition.snapshot->>'phaseFieldId' = :phaseFieldId`,
          {
            stageFieldId: process.stage.id,
            phaseFieldId: process.phase.id,
          },
        )
        .orderBy('transition."appliedAt"', 'DESC')
        .addOrderBy('transition."attemptId"', 'DESC')
        .limit(30)
        .getMany();
      const folioIds = transitions
        .filter(
          (transition) =>
            transition.folioObjectId === process.folio.id && transition.folioId,
        )
        .map((transition) => transition.folioId);
      const visibleFolios = new Set<string>();
      if (folioIds.length) {
        const builder = this.recordQuery(
          runner,
          auth,
          process.folio.nameSingular,
        );
        const permission = builder.objectRecordsPermissions[process.folio.id];
        if (
          permission?.canReadObjectRecords &&
          permission.restrictedFields[this.idField(process.folio.id)]
            ?.canRead !== false
        ) {
          const rows = await builder
            .select(`${RECORD_ALIAS}.id`, 'id')
            .where(`${RECORD_ALIAS}.id IN (:...folioIds)`, { folioIds })
            .getRawMany<{ id: string }>();
          for (const row of rows) visibleFolios.add(row.id);
        }
      }

      return transitions.map(
        ({ attemptId, actorId, snapshot, folioId, appliedAt }) => ({
          attemptId,
          actorId,
          appliedAt,
          previousStage: snapshot.previousStage,
          previousStageKey: snapshot.previousStageKey,
          previousPhase: snapshot.previousPhase,
          previousPhaseKey: snapshot.previousPhaseKey,
          stage: snapshot.stage,
          stageKey: snapshot.stageKey,
          phase: snapshot.phase,
          phaseKey: snapshot.phaseKey,
          folioId: folioId && visibleFolios.has(folioId) ? folioId : null,
        }),
      );
    });
  }

  async applyLeadCaptureReentry({
    runner,
    auth,
    objectId,
    recordId,
    receiptId,
    lease,
    data,
    applyLatest,
  }: {
    runner: WorkspaceQueryRunner;
    auth: UserWorkspaceAuthContext;
    objectId: string;
    recordId: string;
    receiptId: string;
    lease: string;
    data: Record<string, unknown>;
    applyLatest: boolean;
  }) {
    if (
      !runner.isTransactionActive ||
      !auth.workspaceMemberId ||
      !auth.userWorkspaceId
    ) {
      throw invalidTransition();
    }
    return this.workspaceOrm.executeInWorkspaceContext(async () => {
      const workspaceId = auth.workspace.id;
      // Only the private worker holding the current durable receipt can use
      // this transition. No REST or GraphQL operation exposes this method.
      const admitted: { id: string }[] = await runner.query(
        `SELECT id FROM "core"."inconnectLeadCaptureReceipt"
         WHERE "workspaceId"=$1 AND id=$2 AND lease=$3 AND status='PROCESSING'
           AND "leaseUntil">clock_timestamp() FOR UPDATE`,
        [workspaceId, receiptId, lease],
      );
      if (admitted.length !== 1) throw invalidTransition();

      const process = await this.load(runner, workspaceId, objectId, true);
      const definition = process?.configuration.definition;
      if (!process || !definition) throw invalidCommercialProcess();
      const { record, canEdit } = await this.readRecord(
        runner,
        auth,
        process,
        recordId,
        'pessimistic_write',
      );
      if (!canEdit)
        throw new ForbiddenError(
          'Permission to change commercial records is required.',
        );
      if (
        Object.prototype.hasOwnProperty.call(data, process.stage.name) ||
        Object.prototype.hasOwnProperty.call(data, process.phase.name)
      ) {
        throw invalidTransition();
      }
      const initial = resolveCommercialInitialState(
        definition,
        [process.stage, process.phase],
        [process.dependency],
      );
      const currentStageKey = getKey(process.stage, record.stage);
      const currentPhaseKey = getKey(process.phase, record.phase);
      if (!initial || !currentStageKey || !currentPhaseKey)
        throw invalidCommercialProcess();

      const reset =
        applyLatest &&
        currentStageKey !== definition.completedOptionKey &&
        (record.stage !== initial.stage.value ||
          record.phase !== initial.phase.value);
      const payload = { ...data };
      if (reset) {
        const stage = initial.stage.value;
        const phase = initial.phase.value;
        const stageKey = getKey(process.stage, stage);
        const phaseKey = getKey(process.phase, phase);
        if (!stageKey || !phaseKey) throw invalidCommercialProcess();
        // CP-04 consumes the causal receipt from the very same UPDATE. The
        // target is the published initial pair and never a client-selected stage.
        const snapshot = {
          version: record.version,
          previousStage: record.stage,
          previousPhase: record.phase,
          previousStageKey: currentStageKey,
          previousPhaseKey: currentPhaseKey,
          stage,
          phase,
          stageKey,
          phaseKey,
          stageFieldId: process.stage.id,
          phaseFieldId: process.phase.id,
        };
        await this.ledger(runner, workspaceId, objectId)
          .insert()
          .into(CommercialTransitionEntity)
          .values({
            workspaceId,
            objectMetadataId: objectId,
            attemptId: receiptId,
            recordId,
            actorId: auth.workspaceMemberId,
            requestHash: createHash('sha256')
              .update(JSON.stringify([receiptId, recordId, snapshot]))
              .digest('hex'),
            snapshot,
            folioId: null,
            folioObjectId: null,
          })
          .updateEntity(false)
          .execute();
        payload[process.stage.name] = stage;
        payload[process.phase.name] = phase;
      }
      const result = await withFieldHistoryOrigin('LEAD_CAPTURE', () =>
        this.update.executeWithQueryRunner(
          { id: recordId, data: payload, selectedFields: { id: true } },
          this.commonContext(auth, objectId),
          runner,
        ),
      );
      if (result.results.id !== recordId) throw invalidTransition();
      if (reset) {
        const applied = await this.ledger(runner, workspaceId, objectId)
          .andWhere('transition."attemptId" = :receiptId', { receiptId })
          .getOne();
        if (!applied?.appliedAt)
          throw new ConflictError(
            'The commercial transition was not confirmed.',
          );
      }
      return { completed: currentStageKey === definition.completedOptionKey };
    }, auth);
  }

  async transition(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
    raw: unknown,
  ) {
    const input = parseCommercialTransition(raw);
    const workspaceId = auth.workspace.id;
    const requestHash = commercialRequestHash(recordId, input);

    return this.inTransaction(auth, async (runner) => {
      const process = await this.load(runner, workspaceId, objectId, true);
      if (!process?.configuration.definition) throw invalidCommercialProcess();
      const { record, canEdit } = await this.readRecord(
        runner,
        auth,
        process,
        recordId,
        'pessimistic_write',
      );
      if (!canEdit)
        throw new ForbiddenError(
          'Permission to change stage and phase is required.',
        );

      const receipt = await this.ledger(runner, workspaceId, objectId)
        .andWhere('transition."attemptId" = :attemptId', {
          attemptId: input.attemptId,
        })
        .getOne();
      if (receipt) {
        if (
          receipt.actorId !== auth.workspaceMemberId ||
          receipt.recordId !== recordId ||
          receipt.requestHash !== requestHash ||
          !receipt.appliedAt
        )
          throw new ConflictError(
            'This commercial attempt has already been used.',
          );
        return {
          attemptId: receipt.attemptId,
          appliedAt: receipt.appliedAt,
          folioCreated: receipt.folioId !== null,
        };
      }
      if (
        record.version !== input.version ||
        process.configuration.revision !== input.processRevision ||
        process.revisions.rules !== input.rulesRevision ||
        process.revisions.dependencies !== input.dependenciesRevision
      )
        throw new ConflictError(
          'The record or commercial rules changed. Reload before saving.',
        );

      const definition = process.configuration.definition;
      const stage = commercialOptionValue(process.stage, input.stageKey);
      const phase = commercialOptionValue(process.phase, input.phaseKey);
      if (
        !stage ||
        !phase ||
        (stage === record.stage && phase === record.phase)
      )
        throw invalidTransition();
      const stageChanged = stage !== record.stage;
      const createsFolio =
        stageChanged && input.stageKey === definition.completedOptionKey;
      if (createsFolio !== (input.folio !== null)) throw invalidTransition();
      if (
        input.stageKey === definition.discardedOptionKey &&
        (!input.extras[process.description.id]?.trim() ||
          !input.extras[process.business.id]?.trim())
      )
        throw invalidTransition();

      const extra = this.buildExtraFields(process, input.extras);
      if (stageChanged) {
        const contact = await checkCommercialContact({
          runner,
          process,
          workspaceId,
          recordId,
          currentStage: record.stage,
          lock: true,
        }).catch(() => {
          this.logger.warn('Commercial contact evidence is unavailable.');
          throw invalidCommercialContactRequirements();
        });
        if (contact.state === 'required') {
          throw new UserInputError(
            'Contact requirements must be met before changing stage.',
            {
              subCode: 'INCONNECT_COMMERCIAL_CONTACT_REQUIRED',
              userFriendlyMessage: msg`Contact requirements must be met before changing stage.`,
            },
          );
        }
      }
      // The receipt is only the identity returned by the same authorized INSERT.
      const folioReceipt = input.folio
        ? await this.create.executeCreateOnlyForWriteReceiptWithQueryRunner(
            {
              data: {
                [process.number.name]: input.folio.number,
                [process.date.name]: input.folio.date,
                [process.relation.name]: {
                  connect: { where: { id: recordId } },
                },
              },
            },
            this.commonContext(auth, process.folio.id),
            runner,
          )
        : null;
      const snapshot = {
        version: record.version,
        previousStage: record.stage,
        previousPhase: record.phase,
        previousStageKey: getKey(process.stage, record.stage),
        previousPhaseKey: getKey(process.phase, record.phase),
        stage,
        phase,
        stageKey: input.stageKey,
        phaseKey: input.phaseKey,
        stageFieldId: process.stage.id,
        phaseFieldId: process.phase.id,
      };

      await this.ledger(runner, workspaceId, objectId)
        .insert()
        .into(CommercialTransitionEntity)
        .values({
          workspaceId,
          objectMetadataId: objectId,
          attemptId: input.attemptId,
          recordId,
          actorId: auth.workspaceMemberId,
          requestHash,
          snapshot,
          folioId: folioReceipt?.recordId ?? null,
          folioObjectId: folioReceipt?.objectMetadataId ?? null,
        })
        .updateEntity(false)
        .execute();

      await withFieldHistoryOrigin('COMMERCIAL_RULE', () =>
        this.update.executeWithQueryRunner(
          {
            id: recordId,
            data: {
              ...extra,
              [process.stage.name]: stage,
              [process.phase.name]: phase,
            },
            selectedFields: { id: true },
          },
          this.commonContext(auth, objectId),
          runner,
        ),
      );

      const applied = await this.ledger(runner, workspaceId, objectId)
        .andWhere('transition."attemptId" = :attemptId', {
          attemptId: input.attemptId,
        })
        .getOne();
      if (!applied?.appliedAt)
        throw new ConflictError('The commercial transition was not confirmed.');
      return {
        attemptId: applied.attemptId,
        appliedAt: applied.appliedAt,
        folioCreated: folioReceipt !== null,
      };
    });
  }

  private inTransaction<T>(
    auth: UserWorkspaceAuthContext,
    execute: (runner: WorkspaceQueryRunner) => Promise<T>,
  ) {
    return this.workspaceOrm.executeInWorkspaceContext(async () => {
      const source = await this.workspaceOrm.getGlobalWorkspaceDataSource();
      return withWorkspaceWriteTransaction(source.createQueryRunner(), execute);
    }, auth);
  }

  private ledger(
    runner: WorkspaceQueryRunner,
    workspaceId: string,
    objectId: string,
  ) {
    return this.core
      .createCoreQueryBuilder({
        queryRunner: runner,
        target: CommercialTransitionEntity,
        alias: 'transition',
      })
      .where(
        'transition."workspaceId" = :workspaceId AND transition."objectMetadataId" = :objectId',
        { workspaceId, objectId },
      );
  }

  private async load(
    runner: WorkspaceQueryRunner,
    workspaceId: string,
    objectId: string,
    lock: boolean,
    lockContextFields = false,
  ) {
    const configurationQuery = () =>
      this.core
        .createCoreQueryBuilder({
          queryRunner: runner,
          target: CommercialProcessEntity,
          alias: 'process',
        })
        .where(
          'process."workspaceId" = :workspaceId AND process."objectMetadataId" = :objectId',
          { workspaceId, objectId },
        );
    const initial = await configurationQuery().getOne();
    if (!initial?.definition) return null;
    const ids = [objectId, initial.definition.folioObjectId];
    const storage = await loadCommercialStorage(runner, workspaceId, ids);
    if (
      storage.length !== 2 ||
      storage.some(
        (object) => !object.isActive || object.isRemote || object.isSystem,
      )
    ) {
      throw invalidCommercialProcess();
    }
    if (lock) {
      const tables = storage
        .map((object) => commercialTable(workspaceId, object))
        .sort();
      // Acquire the same tables in the same order as administrative publication.
      await runner.query(
        `LOCK TABLE ${tables.join(', ')} IN ROW EXCLUSIVE MODE`,
      );
    }
    const configuration = lock
      ? await configurationQuery().setLock('pessimistic_read').getOne()
      : initial;
    if (
      !configuration?.definition ||
      configuration.revision !== initial.revision
    ) {
      throw new ConflictError(
        'Commercial process changed. Reload before saving.',
      );
    }
    const currentStorage = lock
      ? await loadCommercialStorage(runner, workspaceId, ids)
      : storage;
    if (JSON.stringify(storage) !== JSON.stringify(currentStorage))
      throw invalidCommercialProcess();
    const fieldsQuery = this.core
      .createCoreQueryBuilder({
        queryRunner: runner,
        target: FieldMetadataEntity,
        alias: 'field',
      })
      .where(
        'field."workspaceId" = :workspaceId AND field."objectMetadataId" IN (:...ids)',
        { workspaceId, ids },
      );
    if (
      lock &&
      (lockContextFields || configuration.definition.contactRequirements)
    ) {
      fieldsQuery.orderBy('field.id', 'ASC').setLock('pessimistic_read');
    }
    const fields = await fieldsQuery.getMany();
    const fieldRules = await loadCommercialFieldRules(
      runner,
      workspaceId,
      objectId,
    );
    const process = resolveCommercialProcess({
      objectId,
      definition: configuration.definition,
      storage: currentStorage,
      fields,
      ...fieldRules,
    });
    if (lock)
      await assertCommercialNumberUnique(
        runner,
        workspaceId,
        process.folio,
        process.number.name,
      );
    return {
      ...process,
      fields,
      configuration,
      revisions: {
        rules: fieldRules.rules.revision,
        dependencies: fieldRules.dependencies.revision,
      },
    };
  }

  private commonContext(auth: UserWorkspaceAuthContext, objectId: string) {
    const {
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
      flatIndexMaps,
      objectIdByNameSingular,
    } = getWorkspaceContext();
    const flatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectId,
      flatEntityMaps: flatObjectMetadataMaps,
    });
    if (
      !flatObjectMetadata ||
      flatObjectMetadata.workspaceId !== auth.workspace.id
    )
      throw invalidCommercialProcess();
    return {
      authContext: auth,
      flatObjectMetadata,
      flatFieldMetadataMaps,
      flatObjectMetadataMaps,
      flatIndexMaps,
      objectIdByNameSingular,
    };
  }

  private recordQuery(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    objectName: string,
  ) {
    const { userWorkspaceRoleMap, apiKeyRoleMap } = getWorkspaceContext();
    const role = resolveRolePermissionConfig({
      authContext: auth,
      userWorkspaceRoleMap,
      apiKeyRoleMap,
    });
    if (!role)
      throw new ForbiddenError(
        'Permission to access commercial records is required.',
      );
    return runner.manager
      .getRepository(objectName, role, auth)
      .createQueryBuilder(RECORD_ALIAS, runner);
  }

  private idField(objectId: string) {
    return (
      Object.values(
        getWorkspaceContext().flatFieldMetadataMaps.byUniversalIdentifier,
      ).find(
        (field) => field?.objectMetadataId === objectId && field.name === 'id',
      )?.id ?? ''
    );
  }

  private async readRecord(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    process: NonNullable<Awaited<ReturnType<CommercialProcessService['load']>>>,
    recordId: string,
    lock: false | 'pessimistic_read' | 'pessimistic_write',
  ) {
    const query = this.recordQuery(runner, auth, process.lead.nameSingular);
    const permission = query.objectRecordsPermissions[process.lead.id];
    if (
      !permission?.canReadObjectRecords ||
      [process.stage, process.phase].some(
        ({ id }) => permission.restrictedFields[id]?.canRead === false,
      )
    )
      throw new NotFoundError('Commercial record not found.');
    const editable = (field: FieldMetadataEntity) =>
      isFieldWritable(field) &&
      permission.restrictedFields[field.id]?.canUpdate !== false;
    const canEdit =
      permission.canUpdateObjectRecords &&
      editable(process.stage) &&
      editable(process.phase);
    const referencedIds = new Set(
      process.rules.flatMap((rule) =>
        rule.required === 'optional'
          ? []
          : [rule.fieldId, rule.condition?.controllerFieldId],
      ),
    );
    const fields = process.fields.filter(
      (field) =>
        field.objectMetadataId === process.lead.id &&
        referencedIds.has(field.id) &&
        permission.restrictedFields[field.id]?.canRead !== false,
    );
    query
      .select(`${RECORD_ALIAS}.id`, 'id')
      .addSelect(
        `md5("${RECORD_ALIAS}"."updatedAt"::text || ':' || ${RECORD_ALIAS}.xmin::text)`,
        'version',
      )
      .addSelect(
        `"${RECORD_ALIAS}".${quoteCommercialIdentifier(process.stage.name)}`,
        'stage',
      )
      .addSelect(
        `"${RECORD_ALIAS}".${quoteCommercialIdentifier(process.phase.name)}`,
        'phase',
      )
      .where(`${RECORD_ALIAS}.id = :recordId`, { recordId });
    for (const [index, field] of fields.entries()) {
      query.addSelect(
        `"${RECORD_ALIAS}".${quoteCommercialIdentifier(field.name)}`,
        `field_${index}`,
      );
    }
    if (lock) query.setLock(lock);
    const row = await query.getRawOne<
      { version: string; stage: string | null; phase: string | null } & Record<
        string,
        string | null
      >
    >();
    if (!row) throw new NotFoundError('Commercial record not found.');
    const values = Object.fromEntries(
      fields.map(({ id }, index) => [id, row[`field_${index}`]]),
    );
    return {
      record: {
        version: row.version,
        stage: row.stage,
        phase: row.phase,
        values,
      },
      canEdit,
    };
  }

  private buildExtraFields(
    process: NonNullable<Awaited<ReturnType<CommercialProcessService['load']>>>,
    extras: Record<string, string>,
  ) {
    return Object.fromEntries(
      Object.entries(extras).map(([id, value]) => {
        const field = process.fields.find((item) => item.id === id);
        if (
          !field ||
          !isFieldWritable(field) ||
          field.objectMetadataId !== process.lead.id ||
          id === process.stage.id ||
          id === process.phase.id ||
          !process.rules.some(
            (rule) => rule.fieldId === id && rule.required !== 'optional',
          )
        )
          throw invalidTransition();
        if (field.type === FieldMetadataType.SELECT && !getKey(field, value))
          throw invalidTransition();
        return [field.name, value];
      }),
    );
  }
}
