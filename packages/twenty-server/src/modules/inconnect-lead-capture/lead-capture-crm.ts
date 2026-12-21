import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { FieldMetadataType } from 'twenty-shared/types';
import { DataSource, type QueryRunner } from 'typeorm';
import { z } from 'zod';

import { CommonCreateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-create-one-query-runner.service';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { CommercialProcessEntity } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.entity';
import { parseCommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { withFieldHistoryOrigin } from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import { InconnectRecordAccessPolicySourceService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-policy-source.service';
import { InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';
import { fromUserEntityToFlat } from 'src/engine/core-modules/user/utils/from-user-entity-to-flat.util';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { fromWorkspaceEntityToFlat } from 'src/engine/core-modules/workspace/utils/from-workspace-entity-to-flat.util';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeCompositeColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { ObjectMetadataEntity } from 'src/engine/metadata-modules/object-metadata/object-metadata.entity';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import { RoleTargetEntity } from 'src/engine/metadata-modules/role-target/role-target.entity';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

import {
  LeadCaptureReview,
  type LeadCaptureFormConfiguration,
  type LeadCaptureMetaValues,
  leadCaptureWorkspaceBinding,
} from './lead-capture-input';
import {
  coerceLeadCaptureValue,
  decideLeadCaptureIdentity,
  leadCaptureMappableTypes,
  mapLeadCaptureAnswers,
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
    const {
      stageFieldId,
      phaseFieldId,
      discardDescriptionFieldId,
      discardBusinessFieldId,
    } = parseCommercialProcessDefinition(process.definition);
    const reserved = new Set([
      binding.ownerFieldId,
      binding.phoneFieldId,
      binding.unitFieldId,
      stageFieldId,
      phaseFieldId,
      discardDescriptionFieldId,
      discardBusinessFieldId,
    ]);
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
    if (
      phone?.type !== FieldMetadataType.PHONES ||
      !unit ||
      !unitTypes.has(unit.type) ||
      owner?.type !== FieldMetadataType.RELATION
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
    return { binding, object, phone, unit, owner, fields };
  }

  async execute(
    queryRunner: WorkspaceQueryRunner,
    workspaceId: string,
    configuration: LeadCaptureFormConfiguration,
    answers: LeadCaptureAnswers,
    metadata: LeadCaptureMetaValues = {},
  ) {
    const model = await this.model(workspaceId, queryRunner);
    const fields = new Map(model.fields.map((field) => [field.id, field]));
    const { phone, payload } = mapLeadCaptureAnswers(
      configuration,
      answers,
      fields,
      metadata,
    );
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

    // The exact phone lookup returns only correlation and the configured business unit.
    // The same lock scope as existing canonical phone ingestion and the live index cover competing creates.
    await queryRunner.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [JSON.stringify([workspaceId, model.object.id, phone])],
    );
    await this.assertPhysicalIdentity(queryRunner, schema, table, names);
    const records: { id: string; live: boolean; unit: unknown }[] =
      await queryRunner.query(
        `
      SELECT id, "deletedAt" IS NULL AS live, ${escapeIdentifier(model.unit.name)} AS unit
      FROM ${escapeIdentifier(schema)}.${escapeIdentifier(table)}
      WHERE ${names.map((name, index) => `${escapeIdentifier(name)}=$${index + 1}`).join(' AND ')}
      LIMIT 2 FOR SHARE`,
        ['MX', '+52', phone.slice(3)],
      );
    const match = decideLeadCaptureIdentity(records, unit);
    if (match) {
      // CP-04 remains the authority for commercial transitions. A submission alone has no approved transition.
      return {
        status: 'REENTRY' as const,
        recordId: match,
        objectMetadataId: model.object.id,
      };
    }

    const assignee = await this.selectOwner(
      queryRunner,
      workspaceId,
      schema,
      configuration.assignee,
      auth.authContext.workspaceMemberId,
    );
    const receipt = await withFieldHistoryOrigin('LEAD_CAPTURE', () =>
      this.commonCreate.executeCreateOnlyForWriteReceiptWithQueryRunner(
        {
          data: {
            ...payload,
            [model.unit.name]: unit,
            [model.phone.name]: {
              primaryPhoneCountryCode: 'MX',
              primaryPhoneCallingCode: '+52',
              primaryPhoneNumber: phone.slice(3),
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
    return {
      status: 'CREATED' as const,
      recordId: receipt.recordId,
      objectMetadataId: receipt.objectMetadataId,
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
    const schema = userWorkspace.workspace.databaseSchema;
    if (!schema) throw new LeadCaptureReview('LEAD_STORAGE_UNAVAILABLE');
    await this.assertPhysicalIdentity(
      queryRunner,
      schema,
      computeObjectTargetTable(context.flatObjectMetadata),
      this.identityColumns(model.phone),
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
  ) {
    const { binding, object, phone, unit, owner } = model;
    const { workspaceId, automationRoleId, automationUserWorkspaceId } =
      binding;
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
    const expectedFields = [
      phone,
      unit,
      owner,
      ...model.fields.filter((field) =>
        configuration.mappings.some(({ fieldId }) => field.id === fieldId),
      ),
    ];
    const rights = (
      await this.permissions.getUserWorkspacePermissions({
        workspaceId,
        userWorkspaceId: automationUserWorkspaceId,
      })
    ).objectsPermissions[object.id];
    if (
      !rights?.canUpdateObjectRecords ||
      rights.canReadObjectRecords ||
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
      rule.recordEffect !== 'ownRecords' ||
      !['standardPermissionsOnly', 'assignableOwners'].includes(
        rule.createPolicy,
      )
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
