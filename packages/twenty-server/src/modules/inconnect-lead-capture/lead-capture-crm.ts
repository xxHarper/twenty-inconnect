import { isDeepStrictEqual } from 'node:util';

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { FieldMetadataType } from 'twenty-shared/types';
import { DataSource, type QueryRunner } from 'typeorm';
import { z } from 'zod';

import { CommonCreateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-create-one-query-runner.service';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { CommercialProcessEntity } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.entity';
import { CommercialProcessService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.service';
import {
  appendLeadIntakeEvent,
  isLatestLeadIntake,
  nextLeadReentryCount,
  type LeadIntakeEventIdentity,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-event';
import {
  assertLeadIdentityTrigger,
  lockLeadIdentityTable,
  readInstalledLeadIdentityConfiguration,
  readLeadIdentityConfiguration,
  resolveLeadIdentity,
  resolveLeadIdentityInitialFields,
  publishLeadIdentity,
  type LeadIdentityConfiguration,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-identity-store';
import {
  publishFolioAttribution,
  readFolioAttributionAuthority,
} from 'src/engine/core-modules/inconnect-lead-intake/folio-attribution-store';
import { loadCommercialStorage } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { defaultCommercialOptionKey } from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import {
  commercialOptionValue,
  parseCommercialProcessDefinition,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { withFieldHistoryOrigin } from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import { InconnectRecordAccessPolicySourceService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-policy-source.service';
import { InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';
import { fromUserEntityToFlat } from 'src/engine/core-modules/user/utils/from-user-entity-to-flat.util';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { fromWorkspaceEntityToFlat } from 'src/engine/core-modules/workspace/utils/from-workspace-entity-to-flat.util';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import {
  computeColumnName,
  computeCompositeColumnName,
} from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { ObjectMetadataEntity } from 'src/engine/metadata-modules/object-metadata/object-metadata.entity';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { RoleTargetEntity } from 'src/engine/metadata-modules/role-target/role-target.entity';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import {
  lockInconnectPhoneIdentity,
  parseInconnectPhoneIdentity,
} from 'src/engine/utils/inconnect-phone-identity.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

import { findLeadCaptureIdentityCandidates } from './lead-capture-identity';
import {
  LeadCaptureReview,
  type LeadCaptureFormConfiguration,
  type LeadCaptureMetaValues,
  leadCaptureWorkspaceBinding,
} from './lead-capture-input';
import {
  buildLeadCaptureInitialIntake,
  coerceLeadCaptureValue,
  decideLeadCaptureIdentity,
  leadCaptureMappableTypes,
  isLeadCaptureAttributionAvailable,
  mapLeadCaptureAnswers,
  normalizeLeadCaptureEmail,
} from './lead-capture-mapping';
import { type LeadCaptureAnswers } from './lead-capture-meta';
import { leadCaptureCursorTable as cursor } from './lead-capture-schema';

const unitTypes: ReadonlySet<FieldMetadataType> = new Set([
  FieldMetadataType.TEXT,
  FieldMetadataType.BOOLEAN,
  FieldMetadataType.SELECT,
]);

export const leadCaptureBinding = (workspaceId: string) => {
  const bindings = z
    .array(leadCaptureWorkspaceBinding)
    .parse(JSON.parse(process.env.INCONNECT_LEAD_CAPTURE_WORKSPACES ?? '[]'));
  const matches = bindings.filter((item) => item.workspaceId === workspaceId);
  if (matches.length !== 1)
    throw new LeadCaptureReview('LEAD_CAPTURE_WORKSPACE_NOT_READY');
  return matches[0];
};

@Injectable()
export class LeadCaptureCrm {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly core: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly cache: WorkspaceCacheService,
    private readonly policySource: InconnectRecordAccessPolicySourceService,
    private readonly permissions: PermissionsService,
    private readonly members: InconnectWorkspaceMemberService,
    private readonly commonCreate: CommonCreateOneQueryRunnerService,
    private readonly commercialProcess: CommercialProcessService,
  ) {}

  async model(workspaceId: string, queryRunner?: WorkspaceQueryRunner) {
    const binding = leadCaptureBinding(workspaceId);
    const select = <T extends object>(target: new () => T, alias: string) =>
      queryRunner
        ? this.core
            .createCoreQueryBuilder({ queryRunner, target, alias })
            .setLock('pessimistic_read')
        : this.dataSource.getRepository(target).createQueryBuilder(alias);
    const keys = { workspaceId, objectId: binding.objectId };
    const object = await select(ObjectMetadataEntity, 'obj')
      .where('obj."workspaceId"=:workspaceId AND obj.id=:objectId', keys)
      .getOne();
    if (!object?.isActive || object.isRemote || object.isSystem)
      throw new LeadCaptureReview('LEAD_METADATA_UNAVAILABLE');
    const process = await select(CommercialProcessEntity, 'process')
      .where(
        'process."workspaceId"=:workspaceId AND process."objectMetadataId"=:objectId',
        keys,
      )
      .getOne();
    if (!process?.definition)
      throw new LeadCaptureReview('COMMERCIAL_PROCESS_UNAVAILABLE');
    const definition = parseCommercialProcessDefinition(process.definition);
    const {
      stageFieldId,
      phaseFieldId,
      discardDescriptionFieldId,
      discardBusinessFieldId,
    } = definition;
    const reserved = new Set([
      binding.ownerFieldId,
      binding.phoneFieldId,
      binding.unitFieldId,
      stageFieldId,
      phaseFieldId,
      discardDescriptionFieldId,
      discardBusinessFieldId,
    ]);
    const intakeBinding = binding.initialIntake;
    const intakeIds = intakeBinding
      ? [
          intakeBinding.dateFieldId,
          intakeBinding.typeFieldId,
          intakeBinding.reentryCountFieldId,
        ]
      : [];
    if (
      new Set(intakeIds).size !== intakeIds.length ||
      intakeIds.some(
        (id) => reserved.has(id) || id === binding.emailIdentityFieldId,
      )
    ) {
      throw new LeadCaptureReview('INTAKE_METADATA_UNAVAILABLE');
    }
    for (const id of intakeIds) reserved.add(id);
    const rows = await select(FieldMetadataEntity, 'field')
      .where(
        'field."workspaceId"=:workspaceId AND field."objectMetadataId"=:objectId AND field."isActive"',
        keys,
      )
      .orderBy('field.id')
      .getMany();
    const phone = rows.find(({ id }) => id === binding.phoneFieldId);
    const unit = rows.find(({ id }) => id === binding.unitFieldId);
    const owner = rows.find(({ id }) => id === binding.ownerFieldId);
    const email = binding.emailIdentityFieldId
      ? rows.find(({ id }) => id === binding.emailIdentityFieldId)
      : undefined;
    const initialIntake = (() => {
      if (!intakeBinding) return undefined;
      const date = rows.find(({ id }) => id === intakeBinding.dateFieldId);
      const type = rows.find(({ id }) => id === intakeBinding.typeFieldId);
      const count = rows.find(
        ({ id }) => id === intakeBinding.reentryCountFieldId,
      );
      const selectedOptions = type?.options?.filter(
        (option) =>
          intakeBinding.newOptionKey ===
          (option.id ? `id:${option.id}` : `value:${option.value}`),
      );
      const newOptionValue =
        selectedOptions?.length === 1 && type
          ? commercialOptionValue(type, intakeBinding.newOptionKey)
          : undefined;
      if (
        date?.type !== FieldMetadataType.DATE_TIME ||
        type?.type !== FieldMetadataType.SELECT ||
        count?.type !== FieldMetadataType.NUMBER ||
        !newOptionValue ||
        defaultCommercialOptionKey(type) !== intakeBinding.newOptionKey ||
        ![date, type, count].every(
          (field) =>
            !field.isSystem && !field.isSystemSideEffect && field.isUIEditable,
        )
      ) {
        throw new LeadCaptureReview('INTAKE_METADATA_UNAVAILABLE');
      }
      return { date, type, count, newOptionValue };
    })();
    if (
      phone?.type !== FieldMetadataType.PHONES ||
      !unit ||
      !unitTypes.has(unit.type) ||
      owner?.type !== FieldMetadataType.RELATION ||
      (binding.emailIdentityFieldId !== undefined &&
        (email?.type !== FieldMetadataType.EMAILS ||
          email.isSystem ||
          email.isSystemSideEffect ||
          !email.isUIEditable))
    ) {
      throw new LeadCaptureReview('LEAD_METADATA_UNAVAILABLE');
    }
    const technicalRights = (
      await this.permissions.getUserWorkspacePermissions({
        workspaceId,
        userWorkspaceId: binding.automationUserWorkspaceId,
      })
    ).objectsPermissions[object.id];
    if (
      !technicalRights?.canUpdateObjectRecords ||
      technicalRights.canReadObjectRecords
    )
      throw new LeadCaptureReview('AUTOMATION_FIELD_AUTHORITY_UNAVAILABLE');
    // The authorized, saved revision defines which compatible writable fields
    // may be sent to Common Create. Newly created fields require an explicit mapping.
    const fields = rows.filter(
      ({ id, type, isSystem, isSystemSideEffect, isUIEditable }) =>
        technicalRights.restrictedFields[id]?.canUpdate !== false &&
        !reserved.has(id) &&
        !isSystem &&
        !isSystemSideEffect &&
        isUIEditable &&
        leadCaptureMappableTypes.has(type),
    );
    const reentry = binding.reentry;
    if (
      reentry &&
      (!initialIntake ||
        !email ||
        reentry.automationUserWorkspaceId ===
          binding.automationUserWorkspaceId ||
        reentry.automationRoleId === binding.automationRoleId ||
        reentry.reentryOptionKey === intakeBinding?.newOptionKey ||
        new Set(reentry.profileFieldIds).size !==
          reentry.profileFieldIds.length ||
        new Set(reentry.attributionFieldIds).size !==
          reentry.attributionFieldIds.length ||
        !reentry.attributionFieldIds.includes(reentry.sourceFieldId) ||
        !fields.some(
          (field) =>
            field.id === reentry.sourceFieldId &&
            [FieldMetadataType.TEXT, FieldMetadataType.SELECT].includes(
              field.type,
            ),
        ) ||
        reentry.profileFieldIds.some(
          (id) => !fields.some((field) => field.id === id),
        ) ||
        reentry.attributionFieldIds.some(
          (id) => !reentry.profileFieldIds.includes(id) || id === email.id,
        ) ||
        !commercialOptionValue(initialIntake.type, reentry.reentryOptionKey))
    ) {
      throw new LeadCaptureReview('REENTRY_METADATA_UNAVAILABLE');
    }
    const stage = rows.find(({ id }) => id === stageFieldId);
    const phase = rows.find(({ id }) => id === phaseFieldId);
    return {
      binding,
      object,
      phone,
      email,
      unit,
      owner,
      fields,
      initialIntake,
      stage,
      phase,
      allFields: rows,
      definition,
    };
  }

  async execute(
    queryRunner: WorkspaceQueryRunner,
    workspaceId: string,
    configuration: LeadCaptureFormConfiguration,
    answers: LeadCaptureAnswers,
    metadata: LeadCaptureMetaValues = {},
    receivedAt?: string,
    admitted?: {
      id: string;
      lease: string;
      attributionStatus: unknown;
      occurredAt?: string | null;
    },
  ) {
    const binding = leadCaptureBinding(workspaceId);
    const claimedIdentity = await readInstalledLeadIdentityConfiguration(
      queryRunner,
      workspaceId,
      binding.objectId,
    );
    if (Boolean(claimedIdentity) !== Boolean(binding.reentry))
      throw new LeadCaptureReview('LEAD_IDENTITY_AUTHORITY_NOT_READY');
    if (claimedIdentity) {
      // Take the same phone key as F13, then the physical relation lock, before
      // locking Commercial Process metadata. Current fields are revalidated
      // after acquiring the table lock. Email writers share the table lock.
      const answer = answers.find(
        ({ name }) => name === configuration.identityQuestion,
      )?.values;
      const phone =
        answer?.length === 1
          ? parseInconnectPhoneIdentity(answer[0], 'MX')
          : null;
      if (phone)
        await lockInconnectPhoneIdentity(
          queryRunner,
          workspaceId,
          binding.objectId,
          phone.canonicalIdentity,
        );
      const emailMapping = configuration.mappings.find(
        ({ fieldId }) => fieldId === binding.emailIdentityFieldId,
      );
      const emailAnswer = answers.find(
        ({ name }) => name === emailMapping?.question,
      )?.values;
      const identityEmail =
        emailAnswer?.length === 1
          ? normalizeLeadCaptureEmail(emailAnswer[0])
          : null;
      if (identityEmail)
        await queryRunner.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [
            JSON.stringify([
              workspaceId,
              binding.objectId,
              'email',
              identityEmail,
            ]),
          ],
        );
      await lockLeadIdentityTable(queryRunner, claimedIdentity);
    }
    const model = await this.model(workspaceId, queryRunner);
    const fields = new Map(model.fields.map((field) => [field.id, field]));
    const { phone, payload } = mapLeadCaptureAnswers(
      configuration,
      answers,
      fields,
      metadata,
      Boolean(model.binding.reentry),
    );
    const phoneIdentity = parseInconnectPhoneIdentity(phone);
    const unit = coerceLeadCaptureValue(model.unit, configuration.unit);
    const auth = await this.technicalAuthority(
      queryRunner,
      model,
      configuration,
    );
    const schema = auth.userWorkspace.workspace.databaseSchema;
    if (!schema) throw new LeadCaptureReview('LEAD_STORAGE_UNAVAILABLE');
    const table = computeObjectTargetTable(auth.context.flatObjectMetadata);
    const names = this.identityColumns(model.phone);
    const email = model.email ? payload[model.email.name] : undefined;
    const emailIdentity =
      email &&
      typeof email === 'object' &&
      'primaryEmail' in email &&
      typeof email.primaryEmail === 'string'
        ? email.primaryEmail
        : undefined;
    if (!phoneIdentity && !emailIdentity)
      throw new LeadCaptureReview('IDENTITY_UNAVAILABLE');

    // The exact phone lookup returns only correlation and the configured business unit.
    // The same lock scope as existing canonical phone ingestion and the live index cover competing creates.
    if (!claimedIdentity && phoneIdentity)
      await lockInconnectPhoneIdentity(
        queryRunner,
        workspaceId,
        model.object.id,
        phoneIdentity.canonicalIdentity,
      );
    if (!claimedIdentity && emailIdentity) {
      // Distinct scope from the pre-existing phone key. All participating
      // Meta receipts acquire phone first, then email, before any CRM row.
      await queryRunner.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [
          JSON.stringify([
            workspaceId,
            model.object.id,
            'email',
            emailIdentity,
          ]),
        ],
      );
    }
    await this.assertPhysicalIdentity(queryRunner, schema, table, names);
    const identityAuthority = model.binding.reentry
      ? await this.requireIdentityConfiguration(
          queryRunner,
          model,
          schema,
          table,
          false,
        )
      : null;
    const records = await findLeadCaptureIdentityCandidates({
      runner: queryRunner,
      schema,
      table,
      unitField: model.unit,
      phoneColumns: names,
      matchOnlyPhoneColumns: (
        identityAuthority?.matchOnlyPhoneFields ?? []
      ).map(({ id }) => {
        const field = model.allFields.find((item) => item.id === id);
        if (!field)
          throw new LeadCaptureReview('LEAD_IDENTITY_AUTHORITY_NOT_READY');
        return this.identityColumns(field);
      }),
      phoneIdentity,
      email:
        model.email && emailIdentity
          ? { field: model.email, identity: emailIdentity }
          : undefined,
    });
    const match = decideLeadCaptureIdentity(
      records,
      unit,
      Boolean(model.binding.reentry),
    );
    if (identityAuthority) {
      const resolution = await resolveLeadIdentity(
        queryRunner,
        identityAuthority,
        phoneIdentity,
        emailIdentity,
      );
      if (resolution.state === 'CONFLICT')
        throw new LeadCaptureReview('AMBIGUOUS_IDENTITY');
      if (resolution.state === 'HISTORICAL')
        throw new LeadCaptureReview('HISTORICAL_IDENTITY_REVIEW');
      if (
        resolution.state === 'UNIQUE'
          ? resolution.recordId !== match
          : match !== null
      ) {
        throw new LeadCaptureReview('LEAD_IDENTITY_AUTHORITY_INCONSISTENT');
      }
    }
    if (match) {
      if (model.binding.reentry) {
        if (!admitted || !receivedAt)
          throw new LeadCaptureReview('INTAKE_RECEIPT_UNAVAILABLE');
        return this.applyReentry({
          queryRunner,
          workspaceId,
          model,
          configuration,
          schema,
          table,
          match,
          phoneIdentity,
          payload,
          metadata,
          receivedAt,
          admitted,
        });
      }
      // CP-04 remains the authority for commercial transitions. A submission alone has no approved transition.
      return {
        status: 'REENTRY' as const,
        recordId: match,
        objectMetadataId: model.object.id,
      };
    }

    if (!phoneIdentity)
      throw new LeadCaptureReview('PHONE_REQUIRED_FOR_CREATION');

    const assignee = await this.selectOwner(
      queryRunner,
      workspaceId,
      schema,
      configuration.assignee,
      auth.authContext.workspaceMemberId,
    );
    const initialIntake = model.initialIntake
      ? buildLeadCaptureInitialIntake(
          model.initialIntake,
          metadata.createdTime,
          receivedAt,
        )
      : undefined;
    const receipt = await withFieldHistoryOrigin('LEAD_CAPTURE', () =>
      this.commonCreate.executeCreateOnlyForWriteReceiptWithQueryRunner(
        {
          data: {
            ...payload,
            ...initialIntake?.data,
            [model.unit.name]: unit,
            [model.phone.name]: {
              primaryPhoneCountryCode: phoneIdentity.countryCode,
              primaryPhoneCallingCode: phoneIdentity.callingCode,
              primaryPhoneNumber: phoneIdentity.nationalNumber,
            },
            [model.owner.name]: { connect: { where: { id: assignee } } },
          },
        },
        auth.context,
        queryRunner,
      ),
    );

    if (configuration.assignee.kind === 'ROUND_ROBIN')
      await queryRunner.query(
        `UPDATE ${cursor}
      SET "lastMemberId"=$3 WHERE "workspaceId"=$1 AND "teamId"=$2`,
        [workspaceId, configuration.assignee.teamId, assignee],
      );
    if (model.binding.reentry) {
      if (!initialIntake || !receivedAt || !admitted || !model.initialIntake)
        throw new LeadCaptureReview('INTAKE_RECEIPT_UNAVAILABLE');
      await appendLeadIntakeEvent(queryRunner, {
        workspaceId,
        objectMetadataId: model.object.id,
        recordId: receipt.recordId,
        event: this.intakeEvent(
          model.initialIntake,
          metadata,
          receivedAt,
          admitted.id,
          admitted.occurredAt,
        ),
        classification: 'NEW',
        profileApplied: true,
        attribution: this.attributionFor(model, payload),
        attributionApplied: true,
        attributionStatus: this.attributionAvailable(
          model,
          payload,
          metadata,
          admitted.attributionStatus,
        )
          ? 'AVAILABLE'
          : 'INCOMPLETE',
      });
    }
    return {
      status: 'CREATED' as const,
      recordId: receipt.recordId,
      objectMetadataId: receipt.objectMetadataId,
      ...(initialIntake
        ? { intakeTimestampSource: initialIntake.timestampSource }
        : {}),
    };
  }

  async databaseSchema(queryRunner: WorkspaceQueryRunner, workspaceId: string) {
    const workspace = await this.core
      .createCoreQueryBuilder({
        queryRunner,
        target: WorkspaceEntity,
        alias: 'workspace',
      })
      .select(['workspace.id', 'workspace.databaseSchema'])
      .where('workspace.id=:workspaceId AND workspace."deletedAt" IS NULL', {
        workspaceId,
      })
      .getOne();
    if (!workspace?.databaseSchema)
      throw new LeadCaptureReview('LEAD_STORAGE_UNAVAILABLE');
    return workspace.databaseSchema;
  }

  private identityConfiguration(
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    schema: string,
    table: string,
  ): LeadIdentityConfiguration {
    if (
      !model.binding.reentry ||
      !model.email ||
      !model.initialIntake ||
      !model.binding.initialIntake
    )
      throw new LeadCaptureReview('REENTRY_METADATA_UNAVAILABLE');
    return {
      workspaceId: model.binding.workspaceId,
      objectMetadataId: model.object.id,
      phoneFieldId: model.phone.id,
      emailFieldId: model.email.id,
      schemaName: schema,
      tableName: table,
      phoneName: model.phone.name,
      emailName: model.email.name,
      dateFieldId: model.initialIntake.date.id,
      typeFieldId: model.initialIntake.type.id,
      countFieldId: model.initialIntake.count.id,
      newOptionKey: model.binding.initialIntake.newOptionKey,
      sourceFieldId: model.binding.reentry.sourceFieldId,
      unitFieldId: model.unit.id,
      whatsappSource: model.binding.reentry.whatsappSource ?? null,
      whatsappUnit: model.binding.reentry.whatsappUnit ?? null,
    };
  }

  private async requireIdentityConfiguration(
    runner: WorkspaceQueryRunner,
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    schema: string,
    table: string,
    lock = false,
  ) {
    const expected = this.identityConfiguration(model, schema, table);
    expected.matchOnlyPhoneFields = await this.messagingMatchOnlyFields(
      runner,
      model,
    );
    const current = await readLeadIdentityConfiguration(
      runner,
      expected.workspaceId,
      expected.objectMetadataId,
    );
    if (
      !current ||
      Object.entries(expected).some(
        ([key, value]) =>
          !isDeepStrictEqual(
            current[key as keyof LeadIdentityConfiguration],
            value,
          ),
      )
    )
      throw new LeadCaptureReview('LEAD_IDENTITY_AUTHORITY_NOT_READY');
    if (lock) await lockLeadIdentityTable(runner, current);
    else await assertLeadIdentityTrigger(runner, current);
    const folio = await readFolioAttributionAuthority(
      runner,
      current.workspaceId,
      current.objectMetadataId,
    );
    if (
      folio.folioObjectId !== model.definition.folioObjectId ||
      folio.relationFieldId !== model.definition.folioLeadFieldId ||
      folio.schemaName !== schema ||
      folio.leadTableName !== table ||
      !isDeepStrictEqual(
        [...folio.fieldIds].sort(),
        [...(model.binding.reentry?.attributionFieldIds ?? [])].sort(),
      )
    )
      throw new LeadCaptureReview('FOLIO_ATTRIBUTION_METADATA_UNAVAILABLE');
    return current;
  }

  private async messagingMatchOnlyFields(
    runner: WorkspaceQueryRunner,
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
  ) {
    const rows: { fieldMetadataId: string; role: string }[] =
      await runner.query(
        `SELECT f."fieldMetadataId",f.role FROM "core"."inconnectMessagingPhoneIdentityField" f JOIN "core"."inconnectMessagingConfiguration" c ON c."workspaceId"=f."workspaceId" AND c."anchorObjectMetadataId"=f."objectMetadataId" WHERE f."workspaceId"=$1 AND f."objectMetadataId"=$2 ORDER BY f."fieldMetadataId"`,
        [model.binding.workspaceId, model.object.id],
      );
    const primary = rows.filter(({ role }) => role === 'PRIMARY');
    if (
      rows.length &&
      (primary.length !== 1 ||
        primary[0].fieldMetadataId !== model.phone.id ||
        new Set(rows.map(({ fieldMetadataId }) => fieldMetadataId)).size !==
          rows.length)
    )
      throw new LeadCaptureReview(
        'MESSAGING_IDENTITY_CONFIGURATION_INCOMPATIBLE',
      );
    return rows
      .filter(({ role }) => role !== 'PRIMARY')
      .map(({ fieldMetadataId, role }) => {
        const field = model.allFields.find(({ id }) => id === fieldMetadataId);
        if (role !== 'MATCH_ONLY' || field?.type !== FieldMetadataType.PHONES)
          throw new LeadCaptureReview(
            'MESSAGING_IDENTITY_CONFIGURATION_INCOMPATIBLE',
          );
        return { id: field.id, name: field.name };
      });
  }

  async publishIdentity(runner: WorkspaceQueryRunner, workspaceId: string) {
    const model = await this.model(workspaceId, runner);
    const storageRows = await loadCommercialStorage(runner, workspaceId, [
      model.object.id,
      model.definition.folioObjectId,
    ]);
    const storage = storageRows.find(({ id }) => id === model.object.id);
    const folioStorage = storageRows.find(
      ({ id }) => id === model.definition.folioObjectId,
    );
    if (
      !storage?.isActive ||
      storage.isRemote ||
      storage.isSystem ||
      !folioStorage?.isActive ||
      folioStorage.isRemote ||
      folioStorage.isSystem ||
      !model.binding.reentry
    )
      throw new LeadCaptureReview('LEAD_METADATA_UNAVAILABLE');
    const schema = await this.databaseSchema(runner, workspaceId);
    const table = computeObjectTargetTable(storage);
    const config = this.identityConfiguration(model, schema, table);
    const folioTable = computeObjectTargetTable(folioStorage);
    const relationRows: { name: string }[] = await runner.query(
      `SELECT name FROM "core"."fieldMetadata" WHERE id=$1 AND "workspaceId"=$2 AND "objectMetadataId"=$3 AND "isActive" AND type::text='RELATION' AND settings->>'relationType'='MANY_TO_ONE' AND "relationTargetObjectMetadataId"=$4 FOR SHARE`,
      [
        model.definition.folioLeadFieldId,
        workspaceId,
        folioStorage.id,
        model.object.id,
      ],
    );
    const attributionFields = model.fields.filter(({ id }) =>
      model.binding.reentry?.attributionFieldIds.includes(id),
    );
    if (
      relationRows.length !== 1 ||
      !attributionFields.length ||
      attributionFields.some(
        ({ type }) =>
          ![
            FieldMetadataType.TEXT,
            FieldMetadataType.SELECT,
            FieldMetadataType.DATE_TIME,
            FieldMetadataType.DATE,
            FieldMetadataType.BOOLEAN,
          ].includes(type),
      )
    )
      throw new LeadCaptureReview('FOLIO_ATTRIBUTION_METADATA_UNAVAILABLE');
    // Lock both physical targets in the same stable publication order as CP-04.
    await runner.query(
      `LOCK TABLE ${[table, folioTable]
        .sort()
        .map((name) => `${escapeIdentifier(schema)}.${escapeIdentifier(name)}`)
        .join(', ')} IN ACCESS EXCLUSIVE MODE`,
    );
    // An existing Messaging anchor must agree with the authoritative Lead
    // field before publication. Other anchors keep their own identity contract.
    config.matchOnlyPhoneFields = await this.messagingMatchOnlyFields(
      runner,
      model,
    );
    resolveLeadIdentityInitialFields(config, model.allFields);
    await this.assertPhysicalIdentity(
      runner,
      schema,
      table,
      this.identityColumns(model.phone),
    );
    // The two physical targets are locked and the published configuration
    // is immutable. Confirm an existing exact publication without rewriting
    // its reservations and snapshots or duplicating the publish audit.
    const existing = await readLeadIdentityConfiguration(
      runner,
      workspaceId,
      model.object.id,
    );
    if (existing) {
      await this.requireIdentityConfiguration(runner, model, schema, table);
      return false;
    }
    await publishLeadIdentity(runner, config);
    await publishFolioAttribution(runner, {
      workspaceId,
      leadObjectId: model.object.id,
      folioObjectId: folioStorage.id,
      relationFieldId: model.definition.folioLeadFieldId,
      schemaName: schema,
      folioTableName: folioTable,
      leadTableName: table,
      relationColumn: computeColumnName(relationRows[0].name, {
        isForeignKey: true,
      }),
      attributionFieldIds: attributionFields.map(({ id }) => id),
    });
    await this.requireIdentityConfiguration(runner, model, schema, table);
    return true;
  }

  private intakeEvent(
    fields: NonNullable<
      Awaited<ReturnType<LeadCaptureCrm['model']>>['initialIntake']
    >,
    metadata: LeadCaptureMetaValues,
    receivedAt: string,
    id: string,
    sourceTime?: string | null,
  ): LeadIntakeEventIdentity {
    const initial = buildLeadCaptureInitialIntake(
      fields,
      metadata.createdTime,
      receivedAt,
    );
    return {
      source: 'META',
      id,
      occurredAt:
        initial.timestampSource === 'RECEIVED_AT'
          ? receivedAt
          : (sourceTime ?? (initial.data[fields.date.name] as string)),
      receivedAt,
      timestampSource: initial.timestampSource,
    };
  }

  private attributionFor(
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    payload: Record<string, unknown>,
  ) {
    if (!model.binding.reentry) return null;
    return Object.fromEntries(
      model.fields
        .filter(({ id }) =>
          model.binding.reentry?.attributionFieldIds.includes(id),
        )
        .map(({ id, name }) => [id, payload[name] ?? null]),
    );
  }

  private attributionAvailable(
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    payload: Record<string, unknown>,
    metadata: LeadCaptureMetaValues,
    status: unknown,
  ) {
    const source = model.fields.find(
      ({ id }) => id === model.binding.reentry?.sourceFieldId,
    );
    return Boolean(
      source &&
      isLeadCaptureAttributionAvailable(metadata, status, payload[source.name]),
    );
  }

  private async applyReentry({
    queryRunner,
    workspaceId,
    model,
    configuration,
    schema,
    table,
    match,
    phoneIdentity,
    payload,
    metadata,
    receivedAt,
    admitted,
  }: {
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>;
    configuration: LeadCaptureFormConfiguration;
    schema: string;
    table: string;
    match: string;
    phoneIdentity: ReturnType<typeof parseInconnectPhoneIdentity>;
    payload: Record<string, unknown>;
    metadata: LeadCaptureMetaValues;
    receivedAt: string;
    admitted: {
      id: string;
      lease: string;
      attributionStatus: unknown;
      occurredAt?: string | null;
    };
  }) {
    const { initialIntake, email, owner, binding } = model;
    if (!initialIntake || !email || !binding.reentry)
      throw new LeadCaptureReview('REENTRY_METADATA_UNAVAILABLE');
    const authority = await this.technicalAuthority(
      queryRunner,
      model,
      configuration,
      'REENTRY',
    );
    const reentryType = commercialOptionValue(
      initialIntake.type,
      binding.reentry.reentryOptionKey,
    );
    if (!reentryType)
      throw new LeadCaptureReview('REENTRY_METADATA_UNAVAILABLE');
    const column = (name: string) => escapeIdentifier(name);
    const composite = (field: FieldMetadataEntity, name: string) =>
      column(
        computeCompositeColumnName(field, {
          name,
          type: FieldMetadataType.RAW_JSON,
          hidden: false,
          isRequired: false,
        }),
      );
    // The exact candidate was resolved under the table lock. Both the private
    // principal's READ fields and its allRecords operation policy were validated
    // above; the authorized CP-04 read and Common Update recheck the record.
    const rows: {
      owner: string | null;
      date: string | null;
      count: string | null;
      additionalPhones: unknown;
      additionalEmails: unknown;
    }[] = await queryRunner.query(
      `SELECT ${column(computeColumnName(owner, { isForeignKey: true }))} AS owner,
         ${column(initialIntake.date.name)}::text AS date,
         ${column(initialIntake.count.name)}::text AS count,
         ${composite(model.phone, 'additionalPhones')} AS "additionalPhones",
         ${composite(email, 'additionalEmails')} AS "additionalEmails"
       FROM ${column(schema)}.${column(table)} WHERE id=$1 AND "deletedAt" IS NULL FOR UPDATE`,
      [match],
    );
    const current = rows[0];
    if (rows.length !== 1 || !current?.owner) {
      throw new LeadCaptureReview('REENTRY_RECORD_UNAVAILABLE');
    }
    const scope = {
      workspaceId,
      objectMetadataId: model.object.id,
      recordId: match,
    };
    const nextCount = await nextLeadReentryCount(
      queryRunner,
      scope,
      current.count,
    );
    if (nextCount === null)
      throw new LeadCaptureReview('REENTRY_RECORD_UNAVAILABLE');
    const members = await this.members.getWorkspaceMemberStates({
      manager: queryRunner.manager,
      queryRunner,
      workspaceId,
      databaseSchema: schema,
      workspaceMemberIds: [current.owner],
    });
    if (!members.has(current.owner))
      throw new LeadCaptureReview('REENTRY_OWNER_UNAVAILABLE');

    const event = this.intakeEvent(
      initialIntake,
      metadata,
      receivedAt,
      admitted.id,
      admitted.occurredAt,
    );
    const applyLatest = await isLatestLeadIntake(
      queryRunner,
      scope,
      event,
      current.date,
    );
    const data: Record<string, unknown> = {
      [initialIntake.type.name]: reentryType,
      [initialIntake.count.name]: nextCount,
    };
    const attribution = this.attributionFor(model, payload);
    const attributionAvailable = this.attributionAvailable(
      model,
      payload,
      metadata,
      admitted.attributionStatus,
    );
    if (applyLatest) {
      const approvedProfile = new Set(binding.reentry.profileFieldIds);
      const attributionIds = new Set(binding.reentry.attributionFieldIds);
      for (const field of model.fields) {
        if (!approvedProfile.has(field.id)) continue;
        if (attributionIds.has(field.id)) {
          if (attribution && attributionAvailable)
            data[field.name] = attribution[field.id];
        } else if (Object.prototype.hasOwnProperty.call(payload, field.name)) {
          data[field.name] = payload[field.name];
        }
      }
      const updatedEmail = data[email.name];
      if (updatedEmail && typeof updatedEmail === 'object') {
        data[email.name] = {
          ...updatedEmail,
          additionalEmails: current.additionalEmails,
        };
      }
      if (phoneIdentity)
        data[model.phone.name] = {
          primaryPhoneCountryCode: phoneIdentity.countryCode,
          primaryPhoneCallingCode: phoneIdentity.callingCode,
          primaryPhoneNumber: phoneIdentity.nationalNumber,
          additionalPhones: current.additionalPhones,
        };
      data[initialIntake.date.name] = new Date(event.occurredAt).toISOString();
    }
    const outcome = await this.commercialProcess.applyLeadCaptureReentry({
      runner: queryRunner,
      auth: authority.authContext,
      objectId: model.object.id,
      recordId: match,
      receiptId: admitted.id,
      lease: admitted.lease,
      data,
      applyLatest,
    });
    await appendLeadIntakeEvent(queryRunner, {
      ...scope,
      event,
      classification: 'REENTRY',
      profileApplied: applyLatest,
      attribution,
      attributionApplied: applyLatest && attributionAvailable,
      attributionStatus: attributionAvailable ? 'AVAILABLE' : 'INCOMPLETE',
      completedAtIntake: outcome.completed,
    });
    return {
      status: 'REENTRY' as const,
      recordId: match,
      objectMetadataId: model.object.id,
      intakeTimestampSource: event.timestampSource,
    };
  }

  async assertReady(
    queryRunner: WorkspaceQueryRunner,
    workspaceId: string,
    configuration: LeadCaptureFormConfiguration,
  ) {
    const model = await this.model(workspaceId, queryRunner);
    const { userWorkspace, context } = await this.technicalAuthority(
      queryRunner,
      model,
      configuration,
    );
    if (model.binding.reentry)
      await this.technicalAuthority(
        queryRunner,
        model,
        configuration,
        'REENTRY',
      );
    const schema = userWorkspace.workspace.databaseSchema;
    if (!schema) throw new LeadCaptureReview('LEAD_STORAGE_UNAVAILABLE');
    await this.assertPhysicalIdentity(
      queryRunner,
      schema,
      computeObjectTargetTable(context.flatObjectMetadata),
      this.identityColumns(model.phone),
    );
    if (model.binding.reentry)
      await this.requireIdentityConfiguration(
        queryRunner,
        model,
        schema,
        computeObjectTargetTable(context.flatObjectMetadata),
      );
  }

  private identityColumns(phone: FieldMetadataEntity) {
    return (
      [
        'primaryPhoneCountryCode',
        'primaryPhoneCallingCode',
        'primaryPhoneNumber',
      ] as const
    ).map((name) =>
      computeCompositeColumnName(phone, {
        name,
        type: FieldMetadataType.TEXT,
        hidden: false,
        isRequired: false,
      }),
    );
  }

  private async technicalAuthority(
    queryRunner: WorkspaceQueryRunner,
    model: Awaited<ReturnType<LeadCaptureCrm['model']>>,
    configuration: LeadCaptureFormConfiguration,
    mode: 'CREATE' | 'REENTRY' = 'CREATE',
  ) {
    const { binding, object, phone, email, unit, owner } = model;
    const { workspaceId } = binding;
    const principal = mode === 'REENTRY' ? binding.reentry : binding;
    if (!principal)
      throw new LeadCaptureReview('REENTRY_AUTHORITY_UNAVAILABLE');
    const { automationRoleId, automationUserWorkspaceId } = principal;
    const userWorkspace = await this.core
      .createCoreQueryBuilder({
        queryRunner,
        target: UserWorkspaceEntity,
        alias: 'uw',
      })
      .innerJoinAndSelect('uw.user', 'account')
      .innerJoinAndSelect('uw.workspace', 'workspace')
      .where(
        'uw.id=:automationUserWorkspaceId AND uw."workspaceId"=:workspaceId',
        { automationUserWorkspaceId, workspaceId },
      )
      .andWhere(
        'uw."deletedAt" IS NULL AND account."deletedAt" IS NULL AND workspace."deletedAt" IS NULL',
      )
      .andWhere(
        'account."passwordHash" IS NULL AND NOT account."isEmailVerified" AND NOT account.disabled AND NOT account."canImpersonate"',
      )
      .setLock('pessimistic_read')
      .getOne();
    const roleTargets = await this.core
      .createCoreQueryBuilder({
        queryRunner,
        target: RoleTargetEntity,
        alias: 'target',
      })
      .innerJoinAndSelect(
        'target.role',
        'role',
        'role."workspaceId" = target."workspaceId"',
      )
      .where(
        'target."workspaceId"=:workspaceId AND (target."userWorkspaceId"=:automationUserWorkspaceId OR target."roleId"=:automationRoleId)',
        { workspaceId, automationUserWorkspaceId, automationRoleId },
      )
      .setLock('pessimistic_read')
      .getMany();
    const roleTarget = roleTargets[0];
    if (
      !userWorkspace ||
      !userWorkspace.user.email.endsWith('@lead-capture.invalid') ||
      roleTargets.length !== 1 ||
      roleTarget?.roleId !== automationRoleId ||
      roleTarget.userWorkspaceId !== automationUserWorkspaceId ||
      roleTarget.role.canUpdateAllSettings ||
      roleTarget.role.canUpdateAllObjectRecords ||
      roleTarget.role.canReadAllObjectRecords ||
      roleTarget.role.canDestroyAllObjectRecords ||
      roleTarget.role.canBeAssignedToApiKeys ||
      roleTarget.role.canBeAssignedToAgents
    ) {
      throw new LeadCaptureReview('AUTOMATION_AUTHORITY_UNAVAILABLE');
    }

    const cache = await this.cache.getOrRecompute(workspaceId, [
      'flatWorkspaceMemberMaps',
      'flatRoleMaps',
      'flatObjectMetadataMaps',
      'flatFieldMetadataMaps',
      'flatIndexMaps',
    ]);
    const {
      flatRoleMaps,
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
      flatIndexMaps,
    } = cache;
    const role = findFlatEntityByIdInFlatEntityMaps({
      flatEntityMaps: flatRoleMaps,
      flatEntityId: automationRoleId,
    });
    const flatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityMaps: flatObjectMetadataMaps,
      flatEntityId: object.id,
    });
    const member = Object.values(cache.flatWorkspaceMemberMaps.byId).filter(
      (item) => item?.userId === userWorkspace.userId && !item.deletedAt,
    );
    const workspaceMember = member[0];
    if (
      !role ||
      role.canUpdateAllSettings ||
      role.canUpdateAllObjectRecords ||
      role.canReadAllObjectRecords ||
      !flatObjectMetadata ||
      flatObjectMetadata.workspaceId !== workspaceId ||
      flatObjectMetadata.applicationId !== object.applicationId ||
      flatObjectMetadata.nameSingular !== object.nameSingular ||
      !workspaceMember ||
      member.length !== 1
    ) {
      throw new LeadCaptureReview('AUTOMATION_AUTHORITY_UNAVAILABLE');
    }

    const databaseSchema = userWorkspace.workspace.databaseSchema;
    if (!databaseSchema)
      throw new LeadCaptureReview('LEAD_STORAGE_UNAVAILABLE');
    if (
      !(await this.members.isCurrentWorkspaceMember({
        manager: queryRunner.manager,
        queryRunner,
        workspaceId,
        workspaceMemberId: workspaceMember.id,
        userWorkspaceId: userWorkspace.id,
        userId: userWorkspace.userId,
        databaseSchema,
        lock: true,
      }))
    )
      throw new LeadCaptureReview('AUTOMATION_AUTHORITY_UNAVAILABLE');
    if (
      configuration.mappings.some(
        ({ fieldId }) => !model.fields.some(({ id }) => id === fieldId),
      )
    )
      throw new LeadCaptureReview('MAPPING_FIELD_UNAVAILABLE');
    if (
      email &&
      configuration.mappings.some(
        ({ fieldId, question, fallback }) =>
          fieldId === email.id &&
          (question === undefined || fallback !== undefined),
      )
    ) {
      throw new LeadCaptureReview('EMAIL_IDENTITY_REQUIRES_FORM_ANSWER');
    }
    const createFields = [
      phone,
      unit,
      owner,
      ...(model.initialIntake
        ? [
            model.initialIntake.date,
            model.initialIntake.type,
            model.initialIntake.count,
          ]
        : []),
      ...model.fields.filter((field) =>
        configuration.mappings.some(({ fieldId }) => field.id === fieldId),
      ),
    ];
    const reentry = binding.reentry;
    const initial = model.initialIntake;
    if (
      mode === 'REENTRY' &&
      (!reentry ||
        !initial ||
        !model.stage ||
        !model.phase ||
        !email ||
        !reentry.profileFieldIds.includes(email.id) ||
        configuration.mappings.some(
          ({ fieldId, meta }) =>
            !reentry.profileFieldIds.includes(fieldId) ||
            (meta !== undefined &&
              !reentry.attributionFieldIds.includes(fieldId)),
        ))
    ) {
      throw new LeadCaptureReview('REENTRY_FIELD_AUTHORITY_UNAVAILABLE');
    }
    if (
      reentry &&
      (configuration.mappings.some(
        ({ fieldId, meta }) =>
          meta !== undefined && !reentry.attributionFieldIds.includes(fieldId),
      ) ||
        !configuration.mappings.some(
          ({ fieldId }) => fieldId === reentry.sourceFieldId,
        ))
    ) {
      throw new LeadCaptureReview('INTAKE_ATTRIBUTION_MAPPING_UNAVAILABLE');
    }
    const expectedFields =
      mode === 'REENTRY' && reentry && initial && model.stage && model.phase
        ? [
            phone,
            initial.date,
            initial.type,
            initial.count,
            model.stage,
            model.phase,
            ...model.fields.filter(({ id }) =>
              reentry.profileFieldIds.includes(id),
            ),
          ]
        : createFields;
    const objectPermissions = (
      await this.permissions.getUserWorkspacePermissions({
        workspaceId,
        userWorkspaceId: automationUserWorkspaceId,
      })
    ).objectsPermissions;
    const rights = objectPermissions[object.id];
    if (
      !rights?.canUpdateObjectRecords ||
      rights.canReadObjectRecords !== (mode === 'REENTRY') ||
      expectedFields.some((field) => {
        const flat = findFlatEntityByIdInFlatEntityMaps({
          flatEntityMaps: flatFieldMetadataMaps,
          flatEntityId: field.id,
        });
        return (
          !flat?.isActive ||
          flat.name !== field.name ||
          flat.type !== field.type ||
          flat.objectMetadataId !== object.id ||
          rights.restrictedFields[field.id]?.canUpdate === false
        );
      })
    )
      throw new LeadCaptureReview('AUTOMATION_FIELD_AUTHORITY_UNAVAILABLE');
    if (mode === 'REENTRY') {
      const writableIds = new Set(expectedFields.map(({ id }) => id));
      if (
        rights.canDestroyObjectRecords ||
        rights.canSoftDeleteObjectRecords ||
        rights.restrictedFields[owner.id]?.canRead === false ||
        rights.restrictedFields[unit.id]?.canRead === false ||
        expectedFields.some(
          ({ id }) => rights.restrictedFields[id]?.canRead === false,
        ) ||
        model.allFields.some(
          ({ id, isSystem, isSystemSideEffect, isUIEditable }) =>
            !isSystem &&
            !isSystemSideEffect &&
            isUIEditable &&
            !writableIds.has(id) &&
            rights.restrictedFields[id]?.canUpdate !== false,
        ) ||
        rights.restrictedFields[owner.id]?.canUpdate !== false ||
        rights.restrictedFields[unit.id]?.canUpdate !== false ||
        Object.entries(objectPermissions).some(
          ([id, permission]) =>
            id !== object.id &&
            (permission.canUpdateObjectRecords ||
              permission.canDestroyObjectRecords ||
              permission.canSoftDeleteObjectRecords),
        )
      ) {
        throw new LeadCaptureReview('REENTRY_FIELD_AUTHORITY_UNAVAILABLE');
      }
    }

    const policy = await this.policySource.resolveWorkspacePolicy({
      workspaceId,
      flatRoleMaps,
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
    });
    const rule =
      policy.status === 'configured' &&
      policy.rules.find(
        (item) =>
          item.objectMetadataId === object.id &&
          item.roleId === automationRoleId,
      );
    if (
      !rule ||
      rule.ownerFieldMetadataId !== owner.id ||
      rule.ownerRequirement !== 'required' ||
      rule.ownerTransferPolicy !== 'denied' ||
      rule.recordEffect !==
        (mode === 'REENTRY' ? 'allRecords' : 'ownRecords') ||
      (mode === 'REENTRY'
        ? rule.createPolicy !== 'denied'
        : !['standardPermissionsOnly', 'assignableOwners'].includes(
            rule.createPolicy,
          ))
    ) {
      throw new LeadCaptureReview('LEAD_RECORD_ACCESS_NOT_READY');
    }

    const authContext = buildUserAuthContext({
      workspace: fromWorkspaceEntityToFlat(userWorkspace.workspace),
      userWorkspaceId: userWorkspace.id,
      user: fromUserEntityToFlat(userWorkspace.user),
      workspaceMemberId: workspaceMember.id,
      workspaceMember,
    });
    return {
      userWorkspace,
      authContext,
      context: {
        authContext,
        flatObjectMetadata,
        flatObjectMetadataMaps,
        flatFieldMetadataMaps,
        flatIndexMaps,
        objectIdByNameSingular: buildObjectIdByNameMaps(flatObjectMetadataMaps)
          .idByNameSingular,
      },
    };
  }

  async assertPhysicalIdentity(
    queryRunner: Pick<QueryRunner, 'query'>,
    schema: string,
    table: string,
    names: string[],
  ) {
    const rows: { ready: boolean }[] = await queryRunner.query(
      `SELECT EXISTS (
      SELECT FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid
      JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
      WHERE n.nspname=$1 AND t.relname=$2 AND i.indisunique AND i.indisvalid AND i.indisready
        AND i.indislive AND i.indimmediate AND i.indpred IS NULL AND i.indexprs IS NULL
        AND ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(attnum,ord)
          JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum
          WHERE k.ord<=i.indnkeyatts ORDER BY a.attname::text) = ARRAY(SELECT unnest($3::text[]) ORDER BY 1)
    ) AS ready`,
      [schema, table, names],
    );
    if (!rows[0]?.ready)
      throw new LeadCaptureReview('CANONICAL_PHONE_INDEX_REQUIRED');
  }

  private async selectOwner(
    queryRunner: WorkspaceQueryRunner,
    workspaceId: string,
    databaseSchema: string,
    assignment: LeadCaptureFormConfiguration['assignee'],
    automationMemberId: string,
  ) {
    if (assignment.kind === 'FIXED') {
      const eligible = await this.members.getWorkspaceMemberStates({
        manager: queryRunner.manager,
        queryRunner,
        workspaceId,
        databaseSchema,
        workspaceMemberIds: [assignment.memberId],
      });
      if (
        assignment.memberId === automationMemberId ||
        !eligible.get(assignment.memberId)?.isAssignable
      )
        throw new LeadCaptureReview('NO_ELIGIBLE_OWNER');
      await this.members.assertAssignableWorkspaceMember({
        manager: queryRunner.manager,
        queryRunner,
        workspaceId,
        databaseSchema,
        workspaceMemberId: assignment.memberId,
      });
      return assignment.memberId;
    }

    await queryRunner.query(
      `INSERT INTO ${cursor}("workspaceId","teamId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [workspaceId, assignment.teamId],
    );
    const states: { lastMemberId: string | null }[] = await queryRunner.query(
      `SELECT "lastMemberId" FROM ${cursor}
      WHERE "workspaceId"=$1 AND "teamId"=$2 FOR UPDATE`,
      [workspaceId, assignment.teamId],
    );
    const rows: { id: string }[] = await queryRunner.query(
      `SELECT m."workspaceMemberId" AS id FROM core."inconnectCommercialTeam" t
      JOIN core."inconnectCommercialTeamMembership" m ON m."workspaceId"=t."workspaceId" AND m."teamId"=t.id
      WHERE t."workspaceId"=$1 AND t.id=$2 AND t."deletedAt" IS NULL AND m."deletedAt" IS NULL
        AND m."membershipType"='EXECUTIVE' AND m."workspaceMemberId"<>$3
      ORDER BY m."workspaceMemberId" FOR SHARE OF t,m`,
      [workspaceId, assignment.teamId, automationMemberId],
    );
    const eligible = await this.members.getWorkspaceMemberStates({
      manager: queryRunner.manager,
      queryRunner,
      workspaceId,
      databaseSchema,
      workspaceMemberIds: rows.map(({ id }) => id),
    });
    const active = rows.filter(({ id }) => eligible.get(id)?.isAssignable);
    const last = states[0]?.lastMemberId;
    const selected =
      (last ? active.find(({ id }) => id > last) : undefined) ?? active[0];
    if (!selected) throw new LeadCaptureReview('NO_ELIGIBLE_OWNER');
    await this.members.assertAssignableWorkspaceMember({
      manager: queryRunner.manager,
      queryRunner,
      workspaceId,
      databaseSchema,
      workspaceMemberId: selected.id,
    });
    return selected.id;
  }
}
