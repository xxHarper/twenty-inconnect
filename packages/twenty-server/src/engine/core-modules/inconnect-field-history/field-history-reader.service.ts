import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource } from 'typeorm';
import { z } from 'zod';

import { CommonFindManyQueryRunnerService } from 'src/engine/api/common/common-query-runners/common-find-many-query-runner.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  ForbiddenError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  loadHistoryFields,
  loadHistoryLead,
} from 'src/engine/core-modules/inconnect-field-history/field-history-settings.service';
import { InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import { getObjectsPermissionsFromRolePermissionConfig } from 'src/engine/twenty-orm/utils/get-objects-permissions-from-role-permission-config.util';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

const PAGE_SIZE = 30;
const historyFilter = z
  .object({
    fieldId: z.string().uuid().optional(),
    actor: z.string().trim().min(1).max(150).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    beforeId: z
      .string()
      .refine(
        (value) =>
          /^[1-9][0-9]{0,18}$/.test(value) &&
          BigInt(value) <= BigInt('9223372036854775807'),
      )
      .optional(),
  })
  .strict();

type HistoryRow = {
  id: string;
  fieldMetadataId: string;
  fieldType: string;
  fieldLabel: string;
  fieldLabelAtChange: string;
  changeKind: 'INSERT' | 'UPDATE';
  oldValue: string | null;
  newValue: string | null;
  oldLabel: string | null;
  newLabel: string | null;
  actorKind: string;
  actorId: string;
  actorName: string;
  source: string;
  operationId: string;
  occurredAt: string;
};

@Injectable()
export class FieldHistoryReaderService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cache: WorkspaceCacheService,
    private readonly recordAccess: InconnectRecordAccessAuthorizationService,
    private readonly findMany: CommonFindManyQueryRunnerService,
  ) {}

  async read(
    auth: UserWorkspaceAuthContext,
    objectId: string,
    recordId: string,
    rawFilter: unknown,
  ) {
    const parsed = historyFilter.safeParse(rawFilter ?? {});
    if (!parsed.success)
      throw new UserInputError('Invalid field history filters.');
    const filter = {
      ...parsed.data,
      fieldId: parsed.data.fieldId?.toLowerCase(),
    };
    const workspaceId = auth.workspace.id;
    const object = await loadHistoryLead(
      this.dataSource.manager,
      workspaceId,
      objectId,
    );
    const maps = await this.cache.getOrRecompute(workspaceId, [
      'flatObjectMetadataMaps',
      'flatFieldMetadataMaps',
      'userWorkspaceRoleMap',
      'apiKeyRoleMap',
      'rolesPermissions',
    ]);
    const role = resolveRolePermissionConfig({ authContext: auth, ...maps });
    if (!role || 'shouldBypassPermissionChecks' in role)
      throw new ForbiddenError('Field history is unavailable.');
    const permissions = getObjectsPermissionsFromRolePermissionConfig({
      rolePermissionConfig: role,
      rolesPermissions: maps.rolesPermissions,
    });
    const permission = permissions[objectId];
    const cachedObject = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectId,
      flatEntityMaps: maps.flatObjectMetadataMaps,
    });
    const cachedFields = Object.values(
      maps.flatFieldMetadataMaps.byUniversalIdentifier,
    ).filter(
      (field) =>
        field?.workspaceId === workspaceId &&
        field.objectMetadataId === objectId,
    );
    const identityField = cachedFields.find((field) => field?.name === 'id');
    if (
      !cachedObject?.isActive ||
      cachedObject.workspaceId !== workspaceId ||
      cachedObject.nameSingular !== object.nameSingular ||
      permission?.canReadObjectRecords !== true ||
      !identityField?.isActive ||
      permission.restrictedFields[identityField.id]?.canRead === false
    ) {
      throw new ForbiddenError('Field history is unavailable.');
    }
    const scope = await this.recordAccess.buildAuthorizedRecordExistsCondition({
      workspaceId,
      objectMetadataId: objectId,
      authContext: auth,
      recordIdReference: { tableAlias: 'history', columnName: 'recordId' },
    });
    if (
      scope.scope.kind !== 'all-records' &&
      scope.scope.kind !== 'owner-scoped'
    )
      throw new ForbiddenError('Field history is unavailable.');
    if (
      !(await this.recordAccess.isRecordReadable({
        workspaceId,
        objectMetadataId: objectId,
        recordId,
        authContext: auth,
      }))
    ) {
      throw new ForbiddenError('Field history is unavailable.');
    }
    const fields = (
      await loadHistoryFields(this.dataSource.manager, workspaceId, objectId)
    ).filter((field) => {
      const cached = cachedFields.find(
        (candidate) => candidate?.id === field.id,
      );
      return (
        cached?.isActive &&
        cached.type === field.type &&
        cached.name === field.name &&
        permission.restrictedFields[field.id]?.canRead !== false
      );
    });
    const availableFields = fields.map(({ id, label }) => ({ id, label }));
    const readableIds = fields.map(({ id }) => id);
    if (
      !readableIds.length ||
      (filter.fieldId && !readableIds.includes(filter.fieldId))
    )
      return { rows: [], availableFields, nextCursor: null };

    const query = this.dataSource
      .createQueryBuilder()
      .select([
        'history.id::text AS id',
        'history."fieldMetadataId"',
        'history."fieldType"',
        'field.label AS "fieldLabel"',
        'history."fieldLabel" AS "fieldLabelAtChange"',
        'history."changeKind"',
        'history."oldValue"',
        'history."newValue"',
        'history."oldLabel"',
        'history."newLabel"',
        'history."actorKind"',
        'history."actorId"',
        'history."actorName"',
        'history.source',
        'history."operationId"',
        `to_char(history."occurredAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"`,
      ])
      .from('core.inconnectFieldHistory', 'history')
      .innerJoin(
        FieldMetadataEntity,
        'field',
        `field.id = history."fieldMetadataId"
        AND field."workspaceId" = history."workspaceId" AND field."objectMetadataId" = history."objectMetadataId"
        AND field.type::text = history."fieldType" AND "core"."inconnectHistoryColumn"(field) IS NOT NULL`,
      )
      .where(
        'history."workspaceId" = :workspaceId AND history."objectMetadataId" = :objectId AND history."recordId" = :recordId',
        { workspaceId, objectId, recordId },
      )
      .andWhere('history."fieldMetadataId" IN (:...readableIds)', {
        readableIds,
      })
      .andWhere(scope.sql, scope.parameters);
    if (filter.fieldId)
      query.andWhere('history."fieldMetadataId" = :fieldId', {
        fieldId: filter.fieldId,
      });
    if (filter.actor) {
      if (z.string().uuid().safeParse(filter.actor).success) {
        query.andWhere('history."actorId" = :actorId', {
          actorId: filter.actor.toLowerCase(),
        });
      } else {
        query.andWhere(
          'strpos(lower(history."actorName"), lower(:actor)) > 0',
          { actor: filter.actor },
        );
      }
    }
    if (filter.from)
      query.andWhere('history."occurredAt" >= CAST(:from AS timestamptz)', {
        from: filter.from,
      });
    if (filter.to)
      query.andWhere('history."occurredAt" < CAST(:to AS timestamptz)', {
        to: filter.to,
      });
    if (filter.beforeId)
      query.andWhere('history.id < CAST(:beforeId AS bigint)', {
        beforeId: filter.beforeId,
      });
    const fetched = await query
      .orderBy('history.id', 'DESC')
      .limit(PAGE_SIZE + 1)
      .getRawMany<HistoryRow>();
    const rows = fetched.slice(0, PAGE_SIZE);
    const memberIds = rows
      .filter(({ fieldType }) => fieldType === 'RELATION')
      .flatMap(({ oldValue, newValue }) => [oldValue, newValue]);
    const names = await this.memberNames(auth, maps, memberIds);
    return {
      rows: rows.map((row) =>
        row.fieldType === 'RELATION'
          ? {
              ...row,
              oldLabel: row.oldValue ? (names.get(row.oldValue) ?? null) : null,
              newLabel: row.newValue ? (names.get(row.newValue) ?? null) : null,
            }
          : row,
      ),
      availableFields,
      nextCursor:
        fetched.length > PAGE_SIZE ? (rows[rows.length - 1]?.id ?? null) : null,
    };
  }

  private async memberNames(
    auth: UserWorkspaceAuthContext,
    maps: Pick<
      Awaited<ReturnType<WorkspaceCacheService['getOrRecompute']>>,
      'flatObjectMetadataMaps' | 'flatFieldMetadataMaps'
    >,
    memberIds: (string | null)[],
  ) {
    const names = new Map<string, string>();
    const ids = [
      ...new Set(
        memberIds.filter(
          (id): id is string =>
            typeof id === 'string' && z.string().uuid().safeParse(id).success,
        ),
      ),
    ];
    if (!ids.length) return names;
    try {
      const { flatObjectMetadataMaps, flatFieldMetadataMaps } = maps;
      const { idByNameSingular } = buildObjectIdByNameMaps(
        flatObjectMetadataMaps,
      );
      const object = findFlatEntityByIdInFlatEntityMaps({
        flatEntityId: idByNameSingular.workspaceMember ?? '',
        flatEntityMaps: flatObjectMetadataMaps,
      });
      if (!object?.isActive || object.workspaceId !== auth.workspace.id)
        return names;
      const {
        results: { records },
      } = await this.findMany.execute(
        {
          filter: { id: { in: ids } },
          first: ids.length,
          selectedFields: {
            id: true,
            name: { firstName: true, lastName: true },
          },
        },
        {
          authContext: auth,
          flatObjectMetadata: object,
          flatObjectMetadataMaps,
          flatFieldMetadataMaps,
          objectIdByNameSingular: idByNameSingular,
        },
      );
      const member = z.object({
        id: z.string().uuid(),
        name: z.object({
          firstName: z.string().nullish(),
          lastName: z.string().nullish(),
        }),
      });
      for (const record of records) {
        const parsed = member.safeParse(record);
        if (parsed.success && ids.includes(parsed.data.id)) {
          const name = [parsed.data.name.firstName, parsed.data.name.lastName]
            .filter(Boolean)
            .join(' ');
          if (name) names.set(parsed.data.id, name);
        }
      }
    } catch {
      // Relation display labels use normal current member read authorization.
    }
    return names;
  }
}
