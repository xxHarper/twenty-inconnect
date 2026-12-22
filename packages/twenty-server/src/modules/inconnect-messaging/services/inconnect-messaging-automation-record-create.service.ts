import { Injectable } from '@nestjs/common';

import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { CommonCreateOneQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-create-one-query-runner.service';
import { type InternalCreateWriteReceipt } from 'src/engine/api/common/types/internal-create-write-receipt.type';
import { buildUserAuthContext } from 'src/engine/core-modules/auth/utils/build-user-auth-context.util';
import { fromUserEntityToFlat } from 'src/engine/core-modules/user/utils/from-user-entity-to-flat.util';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { fromWorkspaceEntityToFlat } from 'src/engine/core-modules/workspace/utils/from-workspace-entity-to-flat.util';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { withFieldHistoryOrigin } from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import { leadIntakeInitialFields } from 'src/engine/core-modules/inconnect-lead-intake/lead-identity-store';
import { readFolioAttributionAuthority } from 'src/engine/core-modules/inconnect-lead-intake/folio-attribution-store';
import {
  appendLeadIntakeEvent,
  type LeadIntakeEventIdentity,
} from 'src/engine/core-modules/inconnect-lead-intake/lead-intake-event';
import { WorkspaceQueryRunnerCoreQueryBuilderService } from 'src/engine/twenty-orm/query-runner/workspace-query-runner-core-query-builder.service';
import { parseInconnectPhoneIdentity } from 'src/engine/utils/inconnect-phone-identity.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import {
  INCONNECT_MESSAGING_AUTOMATION_PRINCIPAL_FIRST_NAME,
  INCONNECT_MESSAGING_AUTOMATION_PRINCIPAL_LAST_NAME,
} from 'src/modules/inconnect-messaging/constants/inconnect-messaging-automation-principal.constant';
import {
  InconnectMessagingAutoCreateAuthorityException,
  InconnectMessagingAutoCreateAuthorityExceptionCode,
} from 'src/modules/inconnect-messaging/exceptions/inconnect-messaging-auto-create-authority.exception';
import {
  type InconnectMessagingAutoCreateAuthority,
  type InconnectMessagingAutoCreateAuthorityPlan,
  InconnectMessagingAutoCreateAuthorityService,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-authority.service';
import { InconnectMessagingAutomationPrincipalService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-principal.service';

type ExecuteAutomationRecordCreateInput = Readonly<{
  workspaceId: string;
  canonicalPhoneIdentity: string;
  authority: InconnectMessagingAutoCreateAuthority;
  queryRunner: WorkspaceQueryRunner;
  intakeEvent?: LeadIntakeEventIdentity;
}>;

const throwAuthorityDenied = (message: string): never => {
  throw new InconnectMessagingAutoCreateAuthorityException(
    message,
    InconnectMessagingAutoCreateAuthorityExceptionCode.AUTHORITY_DENIED,
  );
};

const assertExactDeliberateFields = (
  plan: InconnectMessagingAutoCreateAuthorityPlan,
): void => {
  const intakeFields = leadIntakeInitialFields(plan.intake);
  const expectedFieldMetadataIds = new Set([
    plan.primaryPhoneFieldMetadataId,
    plan.ownerFieldMetadataId,
    ...intakeFields.map(({ id }) => id),
  ]);

  if (
    plan.primaryPhoneFieldName === plan.ownerFieldName ||
    expectedFieldMetadataIds.size !== 2 + intakeFields.length ||
    plan.allowedFieldMetadataIds.length !== expectedFieldMetadataIds.size ||
    plan.allowedFieldMetadataIds.some(
      (fieldMetadataId) => !expectedFieldMetadataIds.has(fieldMetadataId),
    )
  ) {
    throwAuthorityDenied(
      'Messaging automation create field allowlist is not exactly PRIMARY plus Owner',
    );
  }
};

// This provider is intentionally module-private. It accepts only semantic
// phone identity plus transaction-bound authority and constructs one exact CRM write.
@Injectable()
export class InconnectMessagingAutomationRecordCreateService {
  constructor(
    private readonly coreQueryBuilderService: WorkspaceQueryRunnerCoreQueryBuilderService,
    private readonly authorityService: InconnectMessagingAutoCreateAuthorityService,
    private readonly automationPrincipalService: InconnectMessagingAutomationPrincipalService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly commonCreateOneQueryRunnerService: CommonCreateOneQueryRunnerService,
  ) {}

  async execute({
    workspaceId,
    canonicalPhoneIdentity,
    authority,
    queryRunner,
    intakeEvent,
  }: ExecuteAutomationRecordCreateInput): Promise<InternalCreateWriteReceipt> {
    const originalManager = queryRunner.manager;
    const plan = await this.authorityService.revalidateCreatePlan({
      authority,
      queryRunner,
      workspaceId,
    });
    const principalValidation = await this.automationPrincipalService.validate({
      queryRunner,
      coreQueryBuilderService: this.coreQueryBuilderService,
      workspaceId,
      lock: true,
    });

    if (principalValidation.status !== 'VALID') {
      return throwAuthorityDenied(
        `Messaging automation principal is not ready: ${principalValidation.reason}`,
      );
    }

    const principal = principalValidation.principal;

    if (
      principal.workspaceId !== plan.workspaceId ||
      principal.userId !== plan.automationUserId ||
      principal.userWorkspaceId !== plan.automationUserWorkspaceId ||
      principal.workspaceMemberId !== plan.automationWorkspaceMemberId ||
      principal.roleId !== plan.automationRoleId ||
      principal.name !== plan.automationPrincipalName ||
      principal.workspaceMemberId === plan.ownerWorkspaceMemberId
    ) {
      return throwAuthorityDenied(
        'Messaging automation principal no longer matches the transaction-bound plan',
      );
    }

    assertExactDeliberateFields(plan);
    if (
      Boolean(plan.intake) !== Boolean(intakeEvent) ||
      (intakeEvent && intakeEvent.source !== 'WHATSAPP')
    )
      return throwAuthorityDenied(
        'Messaging intake event authority is unavailable',
      );
    const folioAuthority = intakeEvent
      ? await readFolioAttributionAuthority(
          queryRunner,
          workspaceId,
          plan.objectMetadataId,
        )
      : undefined;
    if (
      plan.intake?.source &&
      !folioAuthority?.fieldIds.includes(plan.intake.source.id)
    )
      return throwAuthorityDenied(
        'Messaging attribution source is unavailable',
      );

    const parsedPhone = parseInconnectPhoneIdentity(canonicalPhoneIdentity);

    if (parsedPhone?.canonicalIdentity !== canonicalPhoneIdentity) {
      return throwAuthorityDenied(
        'Messaging automation create requires a canonical international phone identity',
      );
    }

    const {
      flatWorkspaceMemberMaps,
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
      flatIndexMaps,
    } = await this.workspaceCacheService.getOrRecompute(workspaceId, [
      'flatWorkspaceMemberMaps',
      'flatObjectMetadataMaps',
      'flatFieldMetadataMaps',
      'flatIndexMaps',
    ]);
    const workspaceMember =
      flatWorkspaceMemberMaps.byId[principal.workspaceMemberId];
    const flatObjectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: plan.objectMetadataId,
      flatEntityMaps: flatObjectMetadataMaps,
    });
    const primaryPhoneFieldMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: plan.primaryPhoneFieldMetadataId,
      flatEntityMaps: flatFieldMetadataMaps,
    });
    const ownerFieldMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: plan.ownerFieldMetadataId,
      flatEntityMaps: flatFieldMetadataMaps,
    });

    if (
      !isDefined(workspaceMember) ||
      workspaceMember.id !== principal.workspaceMemberId ||
      workspaceMember.userId !== principal.userId ||
      workspaceMember.name.firstName !==
        INCONNECT_MESSAGING_AUTOMATION_PRINCIPAL_FIRST_NAME ||
      workspaceMember.name.lastName !==
        INCONNECT_MESSAGING_AUTOMATION_PRINCIPAL_LAST_NAME ||
      isDefined(workspaceMember.deletedAt) ||
      !isDefined(flatObjectMetadata) ||
      flatObjectMetadata.id !== plan.objectMetadataId ||
      flatObjectMetadata.workspaceId !== workspaceId ||
      flatObjectMetadata.nameSingular !== plan.objectMetadataNameSingular ||
      !isDefined(primaryPhoneFieldMetadata) ||
      primaryPhoneFieldMetadata.objectMetadataId !== plan.objectMetadataId ||
      primaryPhoneFieldMetadata.name !== plan.primaryPhoneFieldName ||
      primaryPhoneFieldMetadata.type !== FieldMetadataType.PHONES ||
      !isDefined(ownerFieldMetadata) ||
      ownerFieldMetadata.objectMetadataId !== plan.objectMetadataId ||
      ownerFieldMetadata.name !== plan.ownerFieldName ||
      ownerFieldMetadata.type !== FieldMetadataType.RELATION
    ) {
      return throwAuthorityDenied(
        'Messaging automation create metadata or WorkspaceMember context is unavailable',
      );
    }
    if (
      leadIntakeInitialFields(plan.intake).some((field) => {
        const metadata = findFlatEntityByIdInFlatEntityMaps({
          flatEntityId: field.id,
          flatEntityMaps: flatFieldMetadataMaps,
        });
        return (
          !metadata?.isActive ||
          metadata.objectMetadataId !== plan.objectMetadataId ||
          metadata.name !== field.name ||
          metadata.type !== field.fieldType
        );
      })
    )
      return throwAuthorityDenied(
        'Messaging intake field metadata is unavailable',
      );

    const userWorkspace = await this.resolveUserWorkspace({
      queryRunner,
      plan,
      workspaceId,
    });
    const authContext = buildUserAuthContext({
      workspace: fromWorkspaceEntityToFlat(userWorkspace.workspace),
      userWorkspaceId: userWorkspace.id,
      user: fromUserEntityToFlat(userWorkspace.user),
      workspaceMemberId: workspaceMember.id,
      workspaceMember,
    });
    const deliberatePayload = {
      [plan.primaryPhoneFieldName]: {
        primaryPhoneCountryCode: parsedPhone.countryCode,
        primaryPhoneCallingCode: parsedPhone.callingCode,
        primaryPhoneNumber: parsedPhone.nationalNumber,
        additionalPhones: null,
      },
      [plan.ownerFieldName]: {
        connect: { where: { id: plan.ownerWorkspaceMemberId } },
      },
      ...(plan.intake && intakeEvent
        ? {
            [plan.intake.date.name]: new Date(
              intakeEvent.occurredAt,
            ).toISOString(),
            [plan.intake.type.name]: plan.intake.type.value,
            [plan.intake.count.name]: 0,
            ...(plan.intake.source
              ? { [plan.intake.source.name]: plan.intake.source.value }
              : {}),
            ...(plan.intake.unit
              ? { [plan.intake.unit.name]: plan.intake.unit.value }
              : {}),
          }
        : {}),
    };

    if (
      Object.keys(deliberatePayload).length !==
        2 + leadIntakeInitialFields(plan.intake).length ||
      !Object.prototype.hasOwnProperty.call(
        deliberatePayload,
        plan.primaryPhoneFieldName,
      ) ||
      !Object.prototype.hasOwnProperty.call(
        deliberatePayload,
        plan.ownerFieldName,
      )
    ) {
      return throwAuthorityDenied(
        'Messaging automation create payload is not exactly PRIMARY plus Owner',
      );
    }

    await this.authorityService.assertCreateScope({
      authority,
      queryRunner,
      workspaceId,
      objectMetadataId: flatObjectMetadata.id,
      ownerWorkspaceMemberId: plan.ownerWorkspaceMemberId,
      fieldMetadataIds: [
        primaryPhoneFieldMetadata.id,
        ownerFieldMetadata.id,
        ...leadIntakeInitialFields(plan.intake).map(({ id }) => id),
      ],
    });

    const { idByNameSingular } = buildObjectIdByNameMaps(
      flatObjectMetadataMaps,
    );

    if (queryRunner.manager !== originalManager) {
      return throwAuthorityDenied(
        'Messaging automation create lost its original WorkspaceEntityManager',
      );
    }

    const create = () =>
      this.commonCreateOneQueryRunnerService.executeCreateOnlyForWriteReceiptWithQueryRunner(
        { data: deliberatePayload },
        {
          authContext,
          flatObjectMetadata,
          flatObjectMetadataMaps,
          flatFieldMetadataMaps,
          flatIndexMaps,
          objectIdByNameSingular: idByNameSingular,
        },
        queryRunner,
      );
    const receipt = intakeEvent
      ? await withFieldHistoryOrigin('COMMERCIAL_RULE', create)
      : await create();

    if (queryRunner.manager !== originalManager) {
      return throwAuthorityDenied(
        'Messaging automation create replaced its original WorkspaceEntityManager',
      );
    }

    const source = plan.intake?.source;

    if (intakeEvent)
      await appendLeadIntakeEvent(queryRunner, {
        workspaceId,
        objectMetadataId: receipt.objectMetadataId,
        recordId: receipt.recordId,
        event: intakeEvent,
        classification: 'NEW',
        profileApplied: true,
        attribution:
          source && folioAuthority
            ? Object.fromEntries(
                folioAuthority.fieldIds.map((id) => [
                  id,
                  id === source.id ? source.value : null,
                ]),
              )
            : null,
        attributionApplied: Boolean(source),
        attributionStatus: source ? 'AVAILABLE' : 'NOT_APPLICABLE',
      });
    return receipt;
  }

  private async resolveUserWorkspace({
    queryRunner,
    plan,
    workspaceId,
  }: {
    queryRunner: WorkspaceQueryRunner;
    plan: InconnectMessagingAutoCreateAuthorityPlan;
    workspaceId: string;
  }): Promise<UserWorkspaceEntity> {
    const userWorkspace = await this.coreQueryBuilderService
      .createCoreQueryBuilder({
        queryRunner,
        target: UserWorkspaceEntity,
        alias: 'userWorkspace',
      })
      .innerJoinAndSelect('userWorkspace.user', 'user')
      .innerJoinAndSelect('userWorkspace.workspace', 'workspace')
      .where('userWorkspace.id = :userWorkspaceId', {
        userWorkspaceId: plan.automationUserWorkspaceId,
      })
      .andWhere('userWorkspace.userId = :userId', {
        userId: plan.automationUserId,
      })
      .andWhere('userWorkspace.workspaceId = :workspaceId', { workspaceId })
      .andWhere('userWorkspace.deletedAt IS NULL')
      .andWhere('user.deletedAt IS NULL')
      .andWhere('workspace.deletedAt IS NULL')
      .getOne();

    if (
      userWorkspace === null ||
      !isDefined(userWorkspace.user) ||
      !isDefined(userWorkspace.workspace) ||
      userWorkspace.user.id !== plan.automationUserId ||
      userWorkspace.workspace.id !== workspaceId
    ) {
      return throwAuthorityDenied(
        'Messaging automation user auth context is unavailable',
      );
    }

    return userWorkspace;
  }
}
