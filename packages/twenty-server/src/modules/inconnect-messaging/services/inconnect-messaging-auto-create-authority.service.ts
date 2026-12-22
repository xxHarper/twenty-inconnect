import { Injectable } from '@nestjs/common';

import { STANDARD_OBJECTS } from 'twenty-shared/metadata';

import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import {
  readInstalledLeadIdentityConfiguration,
  resolveLeadIdentityInitialFields,
  leadIntakeInitialFields,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-identity-store';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeMorphOrRelationFieldJoinColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-morph-or-relation-field-join-column-name.util';
import { ObjectMetadataEntity } from 'src/engine/metadata-modules/object-metadata/object-metadata.entity';
import { RoleEntity } from 'src/engine/metadata-modules/role/role.entity';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { resolveInconnectSingleActiveMemberOfRole } from 'src/engine/core-modules/inconnect-record-access/utils/resolve-inconnect-single-active-member-of-role.util';
import { InconnectMessagingAutoCreatePrimaryStatusDTO } from 'src/modules/inconnect-messaging/dtos/inconnect-messaging-auto-create.dto';
import { InconnectMessagingConfigurationEntity } from 'src/modules/inconnect-messaging/entities/messaging-configuration.entity';
import { InconnectMessagingPhoneIdentityFieldEntity } from 'src/modules/inconnect-messaging/entities/phone-identity-field.entity';
import {
  InconnectMessagingAutoCreateAuthorityException,
  InconnectMessagingAutoCreateAuthorityExceptionCode,
} from 'src/modules/inconnect-messaging/exceptions/inconnect-messaging-auto-create-authority.exception';
import { InconnectMessagingAutoCreateEligibilityService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-eligibility.service';
import { InconnectMessagingAutoCreatePrimaryValidatorService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-primary-validator.service';
import { findInconnectMessagingAutoCreateOwnerFields } from 'src/modules/inconnect-messaging/utils/find-inconnect-messaging-auto-create-owner-fields.util';
import { InconnectMessagingAutomationPrincipalService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-principal.service';

declare const INCONNECT_MESSAGING_AUTO_CREATE_AUTHORITY_BRAND: unique symbol;

export type InconnectMessagingAutoCreateAuthority = Readonly<{
  [INCONNECT_MESSAGING_AUTO_CREATE_AUTHORITY_BRAND]: true;
}>;

export type InconnectMessagingAutoCreateAuthorityPlan = Readonly<{
  workspaceId: string;
  objectMetadataId: string;
  objectMetadataNameSingular: string;
  configurationRevision: string;
  configurationUpdatedAt: string;
  primaryPhoneIdentityFieldId: string;
  primaryPhoneFieldMetadataId: string;
  primaryPhoneFieldName: string;
  ownerStrategy: 'UNIQUE_ACTIVE_MEMBER_OF_ROLE';
  ownerRoleId: string;
  ownerWorkspaceMemberId: string;
  ownerFieldMetadataId: string;
  ownerFieldName: string;
  ownerJoinColumnName: string;
  allowedFieldMetadataIds: readonly string[];
  intake?: ReturnType<typeof resolveLeadIdentityInitialFields>;
  automationUserId: string;
  automationUserWorkspaceId: string;
  automationWorkspaceMemberId: string;
  automationRoleId: string;
  automationPrincipalName: string;
}>;

type AuthoritySnapshot = {
  queryRunner: WorkspaceQueryRunner;
  transactionId: string;
  plan: InconnectMessagingAutoCreateAuthorityPlan;
};

type TransactionIdRow = {
  transactionId: string;
};

const throwAuthorityException = (
  message: string,
  code: InconnectMessagingAutoCreateAuthorityExceptionCode,
): never => {
  throw new InconnectMessagingAutoCreateAuthorityException(message, code);
};

const freezePlan = (
  plan: InconnectMessagingAutoCreateAuthorityPlan,
): InconnectMessagingAutoCreateAuthorityPlan =>
  Object.freeze({
    ...plan,
    allowedFieldMetadataIds: Object.freeze([...plan.allowedFieldMetadataIds]),
    ...(plan.intake
      ? {
          intake: Object.freeze({
            date: Object.freeze({ ...plan.intake.date }),
            type: Object.freeze({ ...plan.intake.type }),
            count: Object.freeze({ ...plan.intake.count }),
            ...(plan.intake.source
              ? { source: Object.freeze({ ...plan.intake.source }) }
              : {}),
            ...(plan.intake.unit
              ? { unit: Object.freeze({ ...plan.intake.unit }) }
              : {}),
          }),
        }
      : {}),
  });

const plansAreEqual = (
  left: InconnectMessagingAutoCreateAuthorityPlan,
  right: InconnectMessagingAutoCreateAuthorityPlan,
): boolean =>
  left.workspaceId === right.workspaceId &&
  left.objectMetadataId === right.objectMetadataId &&
  left.objectMetadataNameSingular === right.objectMetadataNameSingular &&
  left.configurationRevision === right.configurationRevision &&
  left.configurationUpdatedAt === right.configurationUpdatedAt &&
  left.primaryPhoneIdentityFieldId === right.primaryPhoneIdentityFieldId &&
  left.primaryPhoneFieldMetadataId === right.primaryPhoneFieldMetadataId &&
  left.primaryPhoneFieldName === right.primaryPhoneFieldName &&
  left.ownerStrategy === right.ownerStrategy &&
  left.ownerRoleId === right.ownerRoleId &&
  left.ownerWorkspaceMemberId === right.ownerWorkspaceMemberId &&
  left.ownerFieldMetadataId === right.ownerFieldMetadataId &&
  left.ownerFieldName === right.ownerFieldName &&
  left.ownerJoinColumnName === right.ownerJoinColumnName &&
  JSON.stringify(left.intake) === JSON.stringify(right.intake) &&
  left.allowedFieldMetadataIds.length ===
    right.allowedFieldMetadataIds.length &&
  left.allowedFieldMetadataIds.every(
    (fieldMetadataId, index) =>
      fieldMetadataId === right.allowedFieldMetadataIds[index],
  ) &&
  left.automationUserId === right.automationUserId &&
  left.automationUserWorkspaceId === right.automationUserWorkspaceId &&
  left.automationWorkspaceMemberId === right.automationWorkspaceMemberId &&
  left.automationRoleId === right.automationRoleId &&
  left.automationPrincipalName === right.automationPrincipalName;

// This provider intentionally has no public controller, resolver, or module export.
// The capability it issues is valid only in the exact transaction that validated it.
@Injectable()
export class InconnectMessagingAutoCreateAuthorityService {
  private readonly snapshots = new WeakMap<
    InconnectMessagingAutoCreateAuthority,
    AuthoritySnapshot
  >();

  constructor(
    private readonly coreQueryBuilderService: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly eligibilityService: InconnectMessagingAutoCreateEligibilityService,
    private readonly primaryValidatorService: InconnectMessagingAutoCreatePrimaryValidatorService,
    private readonly automationPrincipalService: InconnectMessagingAutomationPrincipalService,
  ) {}

  async issueAuthority({
    workspaceId,
    queryRunner,
  }: {
    workspaceId: string;
    queryRunner: WorkspaceQueryRunner;
  }): Promise<InconnectMessagingAutoCreateAuthority> {
    this.assertTransactionActive(queryRunner);

    const transactionId = await this.getTransactionId(queryRunner);
    const plan = await this.buildPlan({ queryRunner, workspaceId });
    const authority = Object.freeze(
      {},
    ) as InconnectMessagingAutoCreateAuthority;

    this.snapshots.set(authority, {
      queryRunner,
      transactionId,
      plan: freezePlan(plan),
    });

    return authority;
  }

  async resolveCreatePlan({
    authority,
    queryRunner,
    workspaceId,
  }: {
    authority: InconnectMessagingAutoCreateAuthority;
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
  }): Promise<InconnectMessagingAutoCreateAuthorityPlan> {
    this.assertTransactionActive(queryRunner);

    const snapshot = this.snapshots.get(authority);

    if (snapshot === undefined || snapshot.queryRunner !== queryRunner) {
      return throwAuthorityException(
        'Messaging auto-create authority is unknown or belongs to another transaction',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const currentTransactionId = await this.getTransactionId(queryRunner);

    if (currentTransactionId !== snapshot.transactionId) {
      return throwAuthorityException(
        'Messaging auto-create authority cannot cross transaction boundaries',
        InconnectMessagingAutoCreateAuthorityExceptionCode.INVALID_TRANSACTION,
      );
    }

    if (workspaceId !== snapshot.plan.workspaceId) {
      return throwAuthorityException(
        'Messaging auto-create authority cannot target another workspace',
        InconnectMessagingAutoCreateAuthorityExceptionCode.SCOPE_MISMATCH,
      );
    }

    return snapshot.plan;
  }

  async assertCreateScope({
    authority,
    queryRunner,
    workspaceId,
    objectMetadataId,
    ownerWorkspaceMemberId,
    fieldMetadataIds,
  }: {
    authority: InconnectMessagingAutoCreateAuthority;
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
    objectMetadataId: string;
    ownerWorkspaceMemberId: string;
    fieldMetadataIds: readonly string[];
  }): Promise<InconnectMessagingAutoCreateAuthorityPlan> {
    const plan = await this.resolveCreatePlan({
      authority,
      queryRunner,
      workspaceId,
    });
    const allowedFields = new Set(plan.allowedFieldMetadataIds);

    if (
      objectMetadataId !== plan.objectMetadataId ||
      ownerWorkspaceMemberId !== plan.ownerWorkspaceMemberId ||
      fieldMetadataIds.length !== allowedFields.size ||
      fieldMetadataIds.some(
        (fieldMetadataId) => !allowedFields.has(fieldMetadataId),
      )
    ) {
      return throwAuthorityException(
        'Messaging auto-create authority scope does not match the requested create',
        InconnectMessagingAutoCreateAuthorityExceptionCode.SCOPE_MISMATCH,
      );
    }

    return plan;
  }

  async revalidateCreatePlan({
    authority,
    queryRunner,
    workspaceId,
  }: {
    authority: InconnectMessagingAutoCreateAuthority;
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
  }): Promise<InconnectMessagingAutoCreateAuthorityPlan> {
    const issuedPlan = await this.resolveCreatePlan({
      authority,
      queryRunner,
      workspaceId,
    });
    const currentPlan = await this.buildPlan({
      queryRunner,
      workspaceId,
    });

    if (!plansAreEqual(issuedPlan, currentPlan)) {
      return throwAuthorityException(
        'Messaging auto-create authority no longer matches current transactional state',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    return freezePlan(currentPlan);
  }

  private async buildPlan({
    queryRunner,
    workspaceId,
  }: {
    queryRunner: WorkspaceQueryRunner;
    workspaceId: string;
  }): Promise<InconnectMessagingAutoCreateAuthorityPlan> {
    const configuration = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: InconnectMessagingConfigurationEntity,
        alias: 'configuration',
      })
      .setLock('pessimistic_read')
      .where('configuration.workspaceId = :workspaceId', { workspaceId })
      .getOne();

    if (
      configuration === null ||
      configuration.autoCreateEnabled !== true ||
      configuration.autoCreateAnchorObjectMetadataId === null ||
      configuration.autoCreateOwnerStrategy !==
        'UNIQUE_ACTIVE_MEMBER_OF_ROLE' ||
      configuration.autoCreateOwnerRoleId === null ||
      configuration.autoCreateLabelPolicy !== 'OMIT' ||
      configuration.autoCreateAnchorObjectMetadataId !==
        configuration.anchorObjectMetadataId
    ) {
      return throwAuthorityException(
        'Messaging auto-create configuration is not currently valid for execution',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const workspace = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: WorkspaceEntity,
        alias: 'workspace',
      })
      .setLock('pessimistic_read')
      .where('workspace.id = :workspaceId', { workspaceId })
      .getOne();
    const anchorObject = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: ObjectMetadataEntity,
        alias: 'anchorObject',
      })
      .setLock('pessimistic_read')
      .where('anchorObject.id = :anchorObjectMetadataId', {
        anchorObjectMetadataId: configuration.anchorObjectMetadataId,
      })
      .andWhere('anchorObject.workspaceId = :workspaceId', { workspaceId })
      .getOne();
    const workspaceMemberObject = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: ObjectMetadataEntity,
        alias: 'workspaceMemberObject',
      })
      .setLock('pessimistic_read')
      .where('workspaceMemberObject.workspaceId = :workspaceId', {
        workspaceId,
      })
      .andWhere(
        'workspaceMemberObject.universalIdentifier = :universalIdentifier',
        {
          universalIdentifier:
            STANDARD_OBJECTS.workspaceMember.universalIdentifier,
        },
      )
      .getOne();

    if (
      workspace?.databaseSchema === undefined ||
      workspace.databaseSchema === null ||
      anchorObject === null ||
      workspaceMemberObject === null
    ) {
      return throwAuthorityException(
        'Messaging auto-create metadata authority is unavailable',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const ownerWorkspaceMemberId =
      await resolveInconnectSingleActiveMemberOfRole({
        queryRunner,
        workspaceId,
        workspaceSchema: workspace.databaseSchema,
        roleId: configuration.autoCreateOwnerRoleId,
      });
    const ownerRole = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: RoleEntity,
        alias: 'ownerRole',
      })
      .where('ownerRole.id = :roleId', {
        roleId: configuration.autoCreateOwnerRoleId,
      })
      .andWhere('ownerRole.workspaceId = :workspaceId', { workspaceId })
      .getOne();

    if (ownerRole?.canBeAssignedToUsers !== true) {
      return throwAuthorityException(
        'Messaging auto-create owner Role is not assignable in this workspace',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const fields = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: FieldMetadataEntity,
        alias: 'field',
      })
      .setLock('pessimistic_read')
      .where('field.workspaceId = :workspaceId', { workspaceId })
      .andWhere('field.objectMetadataId = :objectMetadataId', {
        objectMetadataId: anchorObject.id,
      })
      .getMany();
    const phoneIdentityFields = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: InconnectMessagingPhoneIdentityFieldEntity,
        alias: 'phoneIdentityField',
      })
      .setLock('pessimistic_read')
      .where('phoneIdentityField.workspaceId = :workspaceId', {
        workspaceId,
      })
      .orderBy('phoneIdentityField.ordinal', 'ASC')
      .addOrderBy('phoneIdentityField.id', 'ASC')
      .getMany();
    const primaryPhoneIdentity = await this.primaryValidatorService.evaluate({
      queryRunner,
      coreQueryBuilderService: this.coreQueryBuilderService,
      configuration,
    });
    const eligibility = await this.eligibilityService.evaluate({
      queryRunner,
      coreQueryBuilderService: this.coreQueryBuilderService,
      configuration,
      anchorObject,
      ownerRoleIsValid: true,
      primaryPhoneIdentity,
    });

    if (
      eligibility.status !== 'ELIGIBLE' ||
      primaryPhoneIdentity.summary.status !==
        InconnectMessagingAutoCreatePrimaryStatusDTO.VALID ||
      primaryPhoneIdentity.summary.fieldMetadataId === null
    ) {
      return throwAuthorityException(
        'Messaging auto-create invariants are not currently eligible',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const primaryIdentityRows = phoneIdentityFields.filter(
      ({ role }) => role === 'PRIMARY',
    );
    const primaryPhoneField = fields.find(
      ({ id }) => id === primaryPhoneIdentity.summary.fieldMetadataId,
    );
    const ownerFields = findInconnectMessagingAutoCreateOwnerFields({
      fields,
      workspaceMemberObjectMetadataId: workspaceMemberObject.id,
    });

    if (
      primaryIdentityRows.length !== 1 ||
      primaryPhoneField === undefined ||
      primaryIdentityRows[0].fieldMetadataId !== primaryPhoneField.id ||
      ownerFields.length !== 1
    ) {
      return throwAuthorityException(
        'Messaging auto-create field authority is ambiguous or unavailable',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    const ownerField = ownerFields[0];
    const principalValidation = await this.automationPrincipalService.validate({
      lock: true,
      queryRunner,
      coreQueryBuilderService: this.coreQueryBuilderService,
      workspaceId,
    });

    if (principalValidation.status !== 'VALID') {
      return throwAuthorityException(
        `Messaging automation principal is not ready: ${principalValidation.reason}`,
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }
    const principal = principalValidation.principal;
    const intakeConfig = await readInstalledLeadIdentityConfiguration(
      queryRunner,
      workspaceId,
      anchorObject.id,
    );
    const intake = intakeConfig
      ? resolveLeadIdentityInitialFields(intakeConfig, fields)
      : undefined;
    if (
      intakeConfig &&
      (intakeConfig.phoneFieldId !== primaryPhoneField.id ||
        phoneIdentityFields.length !==
          1 + (intakeConfig.matchOnlyPhoneFields?.length ?? 0) ||
        phoneIdentityFields
          .filter(({ role }) => role === 'MATCH_ONLY')
          .some(
            ({ fieldMetadataId }) =>
              !(intakeConfig.matchOnlyPhoneFields ?? []).some(
                ({ id }) => id === fieldMetadataId,
              ),
          ))
    ) {
      return throwAuthorityException(
        'Lead intake phone authority is incompatible',
        InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
      );
    }

    return {
      workspaceId,
      objectMetadataId: anchorObject.id,
      objectMetadataNameSingular: anchorObject.nameSingular,
      configurationRevision: configuration.revision,
      configurationUpdatedAt: configuration.updatedAt.toISOString(),
      primaryPhoneIdentityFieldId: primaryIdentityRows[0].id,
      primaryPhoneFieldMetadataId: primaryPhoneField.id,
      primaryPhoneFieldName: primaryPhoneField.name,
      ownerStrategy: 'UNIQUE_ACTIVE_MEMBER_OF_ROLE',
      ownerRoleId: ownerRole.id,
      ownerWorkspaceMemberId,
      ownerFieldMetadataId: ownerField.id,
      ownerFieldName: ownerField.name,
      ownerJoinColumnName: computeMorphOrRelationFieldJoinColumnName({
        name: ownerField.name,
      }),
      allowedFieldMetadataIds: [
        primaryPhoneField.id,
        ownerField.id,
        ...leadIntakeInitialFields(intake).map(({ id }) => id),
      ],
      ...(intake ? { intake } : {}),
      automationUserId: principal.userId,
      automationUserWorkspaceId: principal.userWorkspaceId,
      automationWorkspaceMemberId: principal.workspaceMemberId,
      automationRoleId: principal.roleId,
      automationPrincipalName: principal.name,
    };
  }

  private assertTransactionActive(queryRunner: WorkspaceQueryRunner): void {
    if (queryRunner.isReleased || !queryRunner.isTransactionActive) {
      throwAuthorityException(
        'Messaging auto-create authority requires an active caller-owned transaction',
        InconnectMessagingAutoCreateAuthorityExceptionCode.INVALID_TRANSACTION,
      );
    }
  }

  private async getTransactionId(
    queryRunner: WorkspaceQueryRunner,
  ): Promise<string> {
    const rows = (await queryRunner.query(
      'SELECT txid_current()::text AS "transactionId"',
    )) as TransactionIdRow[];
    const transactionId = rows[0]?.transactionId;

    if (typeof transactionId !== 'string') {
      return throwAuthorityException(
        'Messaging auto-create transaction identity is unavailable',
        InconnectMessagingAutoCreateAuthorityExceptionCode.INVALID_TRANSACTION,
      );
    }

    return transactionId;
  }
}
