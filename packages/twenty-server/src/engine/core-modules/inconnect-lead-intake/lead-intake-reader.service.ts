import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  ForbiddenError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { getObjectsPermissionsFromRolePermissionConfig } from 'src/engine/twenty-orm/utils/get-objects-permissions-from-role-permission-config.util';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

import { readInstalledLeadIdentityConfiguration } from './lead-identity-store';

const PAGE_SIZE = 30;
const cursorSchema = z
  .object({
    occurredAt: z.string().datetime({ offset: true }),
    receivedAt: z.string().datetime({ offset: true }),
    source: z.enum(['META', 'WHATSAPP']),
    eventId: z.string().uuid(),
  })
  .strict();

type IntakeHistoryRow = z.infer<typeof cursorSchema> & {
  classification: 'NEW' | 'REENTRY';
  profileApplied: boolean;
  completedAtIntake: boolean;
  timestampSource: 'SUBMITTED_AT' | 'RECEIVED_AT';
  attributionStatus: 'AVAILABLE' | 'INCOMPLETE' | 'NOT_APPLICABLE';
  attribution: Record<string, unknown>;
};

@Injectable()
export class LeadIntakeReaderService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cache: WorkspaceCacheService,
    private readonly recordAccess: InconnectRecordAccessAuthorizationService,
  ) {}

  private async readableFields(
    auth: UserWorkspaceAuthContext,
    objectId: string,
  ) {
    const workspaceId = auth.workspace.id;
    const maps = await this.cache.getOrRecompute(workspaceId, [
      'flatObjectMetadataMaps',
      'flatFieldMetadataMaps',
      'userWorkspaceRoleMap',
      'apiKeyRoleMap',
      'rolesPermissions',
    ]);
    const role = resolveRolePermissionConfig({ authContext: auth, ...maps });
    if (!role || 'shouldBypassPermissionChecks' in role) return null;
    const permissions = getObjectsPermissionsFromRolePermissionConfig({
      rolePermissionConfig: role,
      rolesPermissions: maps.rolesPermissions,
    })[objectId];
    const object = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectId,
      flatEntityMaps: maps.flatObjectMetadataMaps,
    });
    const fields = Object.values(
      maps.flatFieldMetadataMaps.byUniversalIdentifier,
    ).filter(
      (field) =>
        field?.workspaceId === workspaceId &&
        field.objectMetadataId === objectId &&
        field.isActive,
    );
    const idField = fields.find((field) => field?.name === 'id');
    if (
      !object?.isActive ||
      object.workspaceId !== workspaceId ||
      !idField ||
      !permissions?.canReadObjectRecords ||
      permissions.restrictedFields[idField.id]?.canRead === false
    ) {
      return null;
    }
    return fields.flatMap((field) =>
      field && permissions.restrictedFields[field.id]?.canRead !== false
        ? [field.id]
        : [],
    );
  }

  async recent(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
  ) {
    const page = await this.page(auth, objectId, recordId, undefined, true);
    return page?.rows ?? null;
  }

  async page(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
    before: unknown,
    optional = false,
  ) {
    const parsed = cursorSchema.optional().safeParse(before ?? undefined);
    if (!parsed.success)
      throw new UserInputError('Invalid intake history cursor.');
    const workspaceId = auth.workspace.id;
    const config = await readInstalledLeadIdentityConfiguration(
      this.dataSource.manager,
      workspaceId,
      objectId,
    );
    if (!config) return null;
    const readable = await this.readableFields(auth, objectId);
    const scope = await this.recordAccess.buildAuthorizedRecordExistsCondition({
      workspaceId,
      objectMetadataId: objectId,
      authContext: auth,
      recordIdReference: { tableAlias: 'intake', columnName: 'recordId' },
    });
    if (
      !readable ||
      [config.dateFieldId, config.typeFieldId, config.countFieldId].some(
        (id) => !readable.includes(id),
      ) ||
      !['all-records', 'owner-scoped'].includes(scope.scope.kind)
    ) {
      if (optional) return null;
      throw new ForbiddenError('Lead intake history is unavailable.');
    }
    const stageRows: { stageFieldId: string }[] = await this.dataSource.query(
      `SELECT definition->>'stageFieldId' AS "stageFieldId" FROM "core"."inconnectCommercialProcess" WHERE "workspaceId"=$1 AND "objectMetadataId"=$2`,
      [workspaceId, objectId],
    );
    const canReadStage =
      stageRows.length === 1 && readable.includes(stageRows[0].stageFieldId);
    const query = this.dataSource
      .createQueryBuilder()
      .select([
        'intake.source',
        'intake."eventId"',
        'intake.classification',
        'intake."profileApplied"',
        canReadStage
          ? 'intake."completedAtIntake"'
          : 'false AS "completedAtIntake"',
        `to_char(intake."occurredAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"`,
        `to_char(intake."receivedAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "receivedAt"`,
        'intake."timestampSource"',
        'intake."attributionStatus"',
        `(SELECT coalesce(jsonb_object_agg(a.key,a.value),'{}'::jsonb)
        FROM jsonb_each(intake.attribution) a JOIN "core"."fieldMetadata" f
          ON f.id::text=a.key AND f."workspaceId"=intake."workspaceId" AND f."objectMetadataId"=intake."objectMetadataId"
        WHERE f."isActive" AND NOT f."isSystem" AND a.key IN (:...readable)) AS attribution`,
      ])
      .from('core.inconnectLeadIntakeEvent', 'intake')
      .where(
        'intake."workspaceId"=:workspaceId AND intake."objectMetadataId"=:objectId AND intake."recordId"=:recordId',
        { workspaceId, objectId, recordId, readable },
      )
      .andWhere(scope.sql, scope.parameters);
    if (parsed.data) {
      const cursor = parsed.data;
      query.andWhere(
        `(intake."occurredAt", intake."receivedAt", intake.source, intake."eventId") <
        (CAST(:occurredAt AS timestamptz), CAST(:receivedAt AS timestamptz), :source, CAST(:eventId AS uuid))`,
        cursor,
      );
    }
    // The ledger is a raw Core table. Fully qualified SQL identifiers keep
    // TypeORM from resolving these order expressions as entity properties.
    const fetched = await query
      .orderBy('"intake"."occurredAt"', 'DESC')
      .addOrderBy('"intake"."receivedAt"', 'DESC')
      .addOrderBy('"intake"."source"', 'DESC')
      .addOrderBy('"intake"."eventId"', 'DESC')
      .limit(PAGE_SIZE + 1)
      .getRawMany<IntakeHistoryRow>();
    const rows = fetched.slice(0, PAGE_SIZE);
    const last = rows[rows.length - 1];
    return {
      rows,
      nextCursor:
        fetched.length > PAGE_SIZE && last
          ? {
              occurredAt: last.occurredAt,
              receivedAt: last.receivedAt,
              source: last.source,
              eventId: last.eventId,
            }
          : null,
    };
  }

  async folioAttribution(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
  ) {
    const workspaceId = auth.workspace.id;
    const available: { exists: boolean }[] = await this.dataSource.query(
      `SELECT pg_catalog.to_regclass('"core"."inconnectFolioAttributionConfiguration"') IS NOT NULL AS "exists"`,
    );
    if (available.length !== 1 || available[0].exists !== true) return null;
    const folioFields = await this.readableFields(auth, objectId);
    if (!folioFields) return null;
    const configs: { leadObjectId: string; relationFieldId: string }[] =
      await this.dataSource.query(
        `SELECT "leadObjectId","relationFieldId" FROM "core"."inconnectFolioAttributionConfiguration" WHERE "workspaceId"=$1 AND "folioObjectId"=$2`,
        [workspaceId, objectId],
      );
    if (configs.length !== 1) return null;
    const config = configs[0];
    const folioScope =
      await this.recordAccess.buildAuthorizedRecordExistsCondition({
        workspaceId,
        objectMetadataId: objectId,
        authContext: auth,
        recordIdReference: {
          tableAlias: 'snapshot',
          columnName: 'folioRecordId',
        },
      });
    if (
      !['all-records', 'owner-scoped', 'not-managed'].includes(
        folioScope.scope.kind,
      )
    )
      return null;
    const leadFields = await this.readableFields(auth, config.leadObjectId);
    const leadScope =
      await this.recordAccess.buildAuthorizedRecordExistsCondition({
        workspaceId,
        objectMetadataId: config.leadObjectId,
        authContext: auth,
        recordIdReference: {
          tableAlias: 'snapshot',
          columnName: 'leadRecordId',
        },
      });
    const leadAllowed = Boolean(
      leadFields &&
      folioFields.includes(config.relationFieldId) &&
      ['all-records', 'owner-scoped', 'not-managed'].includes(
        leadScope.scope.kind,
      ),
    );
    let leadSql = leadScope.sql;
    const leadParameters: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(leadScope.parameters)) {
      const renamed = `lead_${key}`;
      leadSql = leadSql.replace(
        new RegExp(`(:\\.\\.\\.|:)${key}\\b`, 'g'),
        `$1${renamed}`,
      );
      leadParameters[renamed] = value;
    }
    const leadConfig = leadAllowed
      ? await readInstalledLeadIdentityConfiguration(
          this.dataSource.manager,
          workspaceId,
          config.leadObjectId,
        )
      : null;
    const canReadDate =
      leadConfig && leadFields?.includes(leadConfig.dateFieldId);
    const projection = leadFields?.length
      ? `(SELECT coalesce(jsonb_object_agg(a.key,a.value),'{}'::jsonb)
          FROM jsonb_each(snapshot.attribution) a JOIN "core"."fieldMetadata" f ON f.id::text=a.key
            AND f."workspaceId"=snapshot."workspaceId" AND f."objectMetadataId"=snapshot."leadObjectId"
          WHERE f."isActive" AND NOT f."isSystem" AND a.key IN (:...readable)) AS attribution`
      : "'{}'::jsonb AS attribution";
    return this.dataSource
      .createQueryBuilder()
      .select([
        'snapshot."capturedAt"',
        projection,
        ...(canReadDate
          ? [
              'snapshot."observedIntakeAt"',
              'snapshot."attributedAt"',
              'snapshot."attributedEventId"',
              'snapshot."attributedSource"',
            ]
          : []),
      ])
      .from('core.inconnectFolioAttribution', 'snapshot')
      .where(
        'snapshot."workspaceId"=:workspaceId AND snapshot."folioObjectId"=:objectId AND snapshot."folioRecordId"=:recordId AND snapshot."leadObjectId"=:leadObjectId',
        {
          workspaceId,
          objectId,
          recordId,
          leadObjectId: config.leadObjectId,
          ...(leadFields?.length ? { readable: leadFields } : {}),
        },
      )
      .andWhere(folioScope.sql, folioScope.parameters)
      .andWhere(
        leadAllowed
          ? `(snapshot."leadRecordId" IS NULL OR (${leadSql}))`
          : 'snapshot."leadRecordId" IS NULL',
        leadAllowed ? leadParameters : {},
      )
      .getRawOne();
  }
}
