import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { FieldMetadataType, type ObjectRecord } from 'twenty-shared/types';
import { DataSource } from 'typeorm';

import { CommonCreateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-create-one-query-runner.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  ConflictError,
  ForbiddenError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  additionalFolioContextKey,
  additionalFolioUnavailable,
} from 'src/engine/core-modules/inconnect-commercial-process/additional-folio-context';
import { CommercialProcessService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.service';
import {
  commercialTable,
  loadCommercialStorage,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { resolveInconnectRecordAccessDecision } from 'src/engine/core-modules/inconnect-record-access/utils/resolve-inconnect-record-access-decision.util';
import {
  EMPTY_CREATION_FORM,
  hasRequiredDefault,
  invalidCreationForm,
  isRequiredCreationField,
  validateCreationForm,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-definition';
import {
  buildAdditionalFolioValues,
  hashCreationInput,
  isCreationObject,
  isCreationValue,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-input';
import {
  lockCreationForm,
  readCreationForm,
  readCreationFormModel,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-store';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { RecordCreationReceiptEntity } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-receipt.entity';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { getWorkspaceContext } from 'src/engine/twenty-orm/storage/orm-workspace-context.storage';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { withWorkspaceWriteTransaction } from 'src/engine/twenty-orm/utils/with-workspace-write-transaction.util';

const creationDenied = () =>
  new ForbiddenError(
    'You do not have permission to complete this creation form.',
  );

@Injectable()
export class RecordCreationFormService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly workspaceOrm: GlobalWorkspaceOrmManager,
    private readonly create: CommonCreateOneQueryRunnerService,
    private readonly core: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly commercialProcess: CommercialProcessService,
  ) {}

  async read(auth: UserWorkspaceAuthContext, objectId: string) {
    const workspaceId = auth.workspace.id;
    const form = await readCreationForm(this.dataSource, workspaceId, objectId);

    if (!form.enabled) {
      return EMPTY_CREATION_FORM;
    }

    return this.inTransaction(auth, async (runner) => {
      const current = await readCreationForm(runner, workspaceId, objectId);
      if (!current.enabled) {
        return EMPTY_CREATION_FORM;
      }

      const access = this.access(runner, auth, objectId);
      const model = await readCreationFormModel(runner, workspaceId, objectId);
      const view = this.formForActor(current.fieldIds, model, access);
      const ownerIds = view.ownerFieldId
        ? await this.readAssignableOwners(runner, auth, access)
        : undefined;

      return {
        ...current,
        fieldIds: view.fields.map(({ id }) => id),
        requiredIds: view.requiredIds,
        defaultFieldIds: view.fields
          .filter(hasRequiredDefault)
          .map(({ id }) => id),
        dependencies: view.dependencies,
        rules: view.rules,
        ownerIds,
        ownerFieldId: view.ownerFieldId,
      };
    });
  }

  async submit(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    revision: string,
    attemptId: string,
    candidate: unknown,
  ) {
    if (
      !/^[1-9]\d{0,18}$/.test(revision) ||
      !isCreationObject(candidate) ||
      Object.keys(candidate).length > 100 ||
      JSON.stringify(candidate).length > 128_000
    ) {
      throw invalidCreationForm();
    }

    const workspaceId = auth.workspace.id;
    const identity = [workspaceId, objectId, auth.workspaceMemberId, attemptId];
    const requestHash = hashCreationInput(revision, candidate);
    const { [additionalFolioContextKey]: context, ...values } = candidate;
    const origin = Object.prototype.hasOwnProperty.call(
      candidate,
      additionalFolioContextKey,
    )
      ? this.commercialProcess.verifyAdditionalFolioOrigin(
          auth,
          objectId,
          context,
        )
      : undefined;

    return this.inTransaction(auth, async (runner) => {
      await lockCreationForm(runner, workspaceId, objectId, 'shared');
      const access = this.access(runner, auth, objectId);

      await runner.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`inconnect:record-creation-attempt:${identity.join(':')}`],
      );

      const keys = {
        workspaceId,
        objectMetadataId: objectId,
        actorId: auth.workspaceMemberId,
        attemptId,
      };
      const receiptQuery = () =>
        this.core.createCoreQueryBuilder({
          queryRunner: runner,
          target: RecordCreationReceiptEntity,
          alias: 'receipt',
        });
      const receipt = await receiptQuery().where(keys).getOne();

      if (receipt) {
        if (receipt.requestHash !== requestHash) {
          throw new ConflictError('This creation attempt was already used.', {
            subCode: 'INCONNECT_CREATION_ATTEMPT_USED',
          });
        }

        if (origin) {
          await this.commercialProcess.lockAdditionalFolioLead(
            runner,
            auth,
            objectId,
            origin,
            true,
          );
        }

        return { recordId: receipt.recordId };
      }

      // CP-04 locks the two tables in publication order before locking the Lead.
      const additionalFolio = origin
        ? await this.commercialProcess.lockAdditionalFolioLead(
            runner,
            auth,
            objectId,
            origin,
            false,
          )
        : undefined;

      const form = await readCreationForm(runner, workspaceId, objectId);
      if (!form.enabled || form.revision !== revision) {
        throw new ConflictError(
          'The creation form changed. Reload it before creating a record.',
          {
            subCode: 'INCONNECT_CREATION_FORM_STALE',
          },
        );
      }

      const [object] = await loadCommercialStorage(runner, workspaceId, [
        objectId,
      ]);
      if (!object?.isActive || object.isRemote || object.isSystem) {
        throw invalidCreationForm();
      }
      const table = commercialTable(workspaceId, object);
      // Use the same physical lock order as the CP publications before reading live rules.
      await runner.query(`LOCK TABLE ${table} IN ROW EXCLUSIVE MODE`);
      const [lockedObject] = await loadCommercialStorage(runner, workspaceId, [
        objectId,
      ]);
      if (
        !lockedObject?.isActive ||
        lockedObject.isRemote ||
        lockedObject.isSystem ||
        commercialTable(workspaceId, lockedObject) !== table ||
        lockedObject.nameSingular !==
          access.context.flatObjectMetadata.nameSingular
      ) {
        throw invalidCreationForm();
      }

      const model = await readCreationFormModel(
        runner,
        workspaceId,
        objectId,
        true,
      );
      const contextualFieldIds = additionalFolio
        ? [
            additionalFolio.relationFieldId,
            additionalFolio.numberFieldId,
            additionalFolio.dateFieldId,
          ]
        : [];
      const view = this.formForActor(
        [...new Set([...form.fieldIds, ...contextualFieldIds])],
        model,
        access,
      );
      const byId = new Map(view.fields.map((field) => [field.id, field]));
      if (contextualFieldIds.some((id) => !byId.has(id))) {
        throw creationDenied();
      }
      if (
        additionalFolio &&
        view.ownerFieldId === additionalFolio.relationFieldId
      ) {
        throw additionalFolioUnavailable();
      }
      const submittedValues =
        additionalFolio && origin
          ? buildAdditionalFolioValues(
              values,
              additionalFolio,
              origin.leadRecordId,
            )
          : values;
      const data: Record<string, unknown> = {};

      for (const [id, value] of Object.entries(submittedValues).sort(
        ([a], [b]) => a.localeCompare(b),
      )) {
        const field = byId.get(id);
        if (!field) {
          throw creationDenied();
        }
        if (!isCreationValue(field, value)) {
          throw new UserInputError('A field has an invalid value.', {
            subCode: 'INCONNECT_CREATION_VALUE_INVALID',
          });
        }

        const cached = findFlatEntityByIdInFlatEntityMaps({
          flatEntityId: id,
          flatEntityMaps: access.context.flatFieldMetadataMaps,
        });
        if (
          cached?.name !== field.name ||
          cached?.type !== field.type ||
          cached?.relationTargetObjectMetadataId !==
            field.relationTargetObjectMetadataId
        ) {
          throw invalidCreationForm();
        }

        if (
          field.type === FieldMetadataType.RELATION &&
          typeof value === 'string'
        ) {
          await this.lockRelation(
            runner,
            auth,
            access,
            field.relationTargetObjectMetadataId,
            value,
          );
          data[field.name] = { connect: { where: { id: value } } };
        } else {
          data[field.name] = value;
        }
      }

      const result =
        await this.create.executeCreateOnlyForWriteReceiptWithQueryRunner(
          { data: data as Partial<ObjectRecord> },
          access.context,
          runner,
        );

      await receiptQuery()
        .insert()
        .into(RecordCreationReceiptEntity)
        .values({ ...keys, requestHash, recordId: result.recordId })
        .updateEntity(false)
        .execute();

      return { recordId: result.recordId };
    });
  }

  private inTransaction<T>(
    auth: UserWorkspaceAuthContext,
    run: (runner: WorkspaceQueryRunner) => Promise<T>,
  ) {
    return this.workspaceOrm.executeInWorkspaceContext(async () => {
      const source = await this.workspaceOrm.getGlobalWorkspaceDataSource();

      return withWorkspaceWriteTransaction(source.createQueryRunner(), run);
    }, auth);
  }

  private access(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    objectId: string,
  ) {
    const workspace = getWorkspaceContext();
    const flatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectId,
      flatEntityMaps: workspace.flatObjectMetadataMaps,
    });

    if (
      flatObjectMetadata?.workspaceId !== auth.workspace.id ||
      !flatObjectMetadata.isActive ||
      flatObjectMetadata.isRemote ||
      flatObjectMetadata.isSystem
    ) {
      throw invalidCreationForm();
    }

    const role = resolveRolePermissionConfig({
      authContext: auth,
      userWorkspaceRoleMap: workspace.userWorkspaceRoleMap,
      apiKeyRoleMap: workspace.apiKeyRoleMap,
    });
    if (!role) {
      throw creationDenied();
    }

    const permission = runner.manager
      .getRepository(flatObjectMetadata.nameSingular, role, auth)
      .createQueryBuilder('record', runner).objectRecordsPermissions[objectId];

    const decision = resolveInconnectRecordAccessDecision({
      authContext: auth,
      policy: workspace.inconnectRecordAccessPolicy,
      objectMetadataId: objectId,
      userWorkspaceRoleMap: workspace.userWorkspaceRoleMap,
      apiKeyRoleMap: workspace.apiKeyRoleMap,
      inconnectTeamAccessMaps: workspace.inconnectTeamAccessMaps,
    });
    if (
      !permission?.canUpdateObjectRecords ||
      decision.kind === 'denied' ||
      decision.kind === 'system-bypass' ||
      (decision.kind !== 'not-managed' && decision.createPolicy === 'denied')
    ) {
      throw creationDenied();
    }

    return {
      role,
      permission,
      decision,
      context: {
        authContext: auth,
        flatObjectMetadata,
        flatFieldMetadataMaps: workspace.flatFieldMetadataMaps,
        flatObjectMetadataMaps: workspace.flatObjectMetadataMaps,
        flatIndexMaps: workspace.flatIndexMaps,
        objectIdByNameSingular: workspace.objectIdByNameSingular,
      },
    };
  }

  private formForActor(
    fieldIds: string[],
    model: Awaited<ReturnType<typeof readCreationFormModel>>,
    { permission, decision }: ReturnType<RecordCreationFormService['access']>,
  ) {
    validateCreationForm({ ...model, fieldIds });
    const fieldsById = new Map(model.fields.map((field) => [field.id, field]));
    const readable = (id: string) =>
      permission.canReadObjectRecords &&
      permission.restrictedFields[id]?.canRead !== false;
    const owner = decision.kind === 'not-managed' ? undefined : decision;
    const ownerFieldId = owner?.ownerFieldMetadataId;
    const defaultOwnerOnly = owner?.createPolicy === 'defaultOwner';
    const explicitOwnerRequired =
      owner?.missingOwnerPolicy === 'requireExplicit';
    const requiredIds: string[] = [];
    const selected = new Set(fieldIds);
    const fields = fieldIds.flatMap((id) => {
      const field = fieldsById.get(id);
      if (!field) {
        throw invalidCreationForm();
      }
      if (defaultOwnerOnly && field.id === ownerFieldId) {
        return [];
      }

      const dependency = model.dependencies.find(
        ({ dependentFieldId }) => dependentFieldId === id,
      );
      const rule = model.rules.find(({ fieldId }) => fieldId === id);
      const controller = rule?.condition?.controllerFieldId;
      const missingAccess =
        !readable(id) ||
        permission.restrictedFields[id]?.canUpdate === false ||
        (controller !== undefined && !readable(controller)) ||
        (dependency !== undefined && !readable(dependency.controllerFieldId));

      if (missingAccess) {
        if (
          isRequiredCreationField(field, model.rules, model.fields, selected) &&
          !hasRequiredDefault(field)
        ) {
          throw creationDenied();
        }
        return [];
      }

      if (
        field.isNullable === false ||
        (field.id === ownerFieldId && explicitOwnerRequired)
      ) {
        requiredIds.push(id);
      }
      return [field];
    });
    const visible = new Set(fields.map(({ id }) => id));

    if (
      explicitOwnerRequired &&
      !fields.some(({ id }) => id === ownerFieldId)
    ) {
      throw creationDenied();
    }

    return {
      fields,
      requiredIds,
      ownerFieldId: fields.find(({ id }) => id === ownerFieldId)?.id,
      dependencies: model.dependencies.filter((item) =>
        visible.has(item.dependentFieldId),
      ),
      rules: model.rules.filter((item) => visible.has(item.fieldId)),
    };
  }

  private async readAssignableOwners(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    {
      decision,
      role,
      context,
    }: ReturnType<RecordCreationFormService['access']>,
  ) {
    if (
      decision.kind === 'not-managed' ||
      decision.createPolicy !== 'assignableOwners'
    ) {
      return undefined;
    }
    const ids = decision.assignableOwnerWorkspaceMemberIds;
    const targetId = context.objectIdByNameSingular.workspaceMember;

    if (!targetId || ids.length === 0) {
      return [];
    }
    const query = runner.manager
      .getRepository('workspaceMember', role, auth)
      .createQueryBuilder('member', runner);
    if (!query.objectRecordsPermissions[targetId]?.canReadObjectRecords) {
      return [];
    }
    const rows = await query
      .select('member.id', 'id')
      .where('member.id IN (:...ids)', { ids })
      .getRawMany<{ id: string }>();

    return rows.map(({ id }) => id);
  }

  private async lockRelation(
    runner: WorkspaceQueryRunner,
    auth: UserWorkspaceAuthContext,
    { role, context }: ReturnType<RecordCreationFormService['access']>,
    targetId: string | null,
    recordId: string,
  ) {
    const target =
      targetId &&
      findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: targetId,
        flatEntityMaps: context.flatObjectMetadataMaps,
      });
    if (
      !target ||
      target.workspaceId !== auth.workspace.id ||
      !target.isActive ||
      target.isRemote
    ) {
      throw invalidCreationForm();
    }

    // The target is read through the actor-scoped ORM on the same runner and
    // locked until commit so the selected relation cannot change before INSERT.
    const query = runner.manager
      .getRepository(target.nameSingular, role, auth)
      .createQueryBuilder('related', runner);
    if (!query.objectRecordsPermissions[target.id]?.canReadObjectRecords) {
      throw creationDenied();
    }
    const row = await query
      .select('related.id', 'id')
      .where('related.id = :recordId', { recordId })
      .setLock('pessimistic_read')
      .getRawOne();
    if (!row) {
      throw new UserInputError('The selected record is unavailable.', {
        subCode: 'INCONNECT_CREATION_RELATION_UNAVAILABLE',
      });
    }
  }
}
