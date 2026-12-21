import { msg } from '@lingui/core/macro';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { type ObjectsPermissions } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import {
  Brackets,
  UpdateQueryBuilder,
  type EntityTarget,
  type ObjectLiteral,
  type UpdateResult,
} from 'typeorm';
import { type QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { type ReturningType } from 'typeorm/driver/Driver';
import { type WhereClause } from 'typeorm/query-builder/WhereClause';

import { type FeatureFlagMap } from 'src/engine/core-modules/feature-flag/interfaces/feature-flag-map.interface';
import { type WorkspaceInternalContext } from 'src/engine/twenty-orm/interfaces/workspace-internal-context.interface';

import { DatabaseEventAction } from 'src/engine/api/graphql/graphql-query-runner/enums/database-event-action';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  isFieldHistoryLead,
  withFieldHistoryProvenance,
} from 'src/engine/core-modules/inconnect-field-history/field-history-provenance';
import { type InconnectRecordAccessDecision } from 'src/engine/core-modules/inconnect-record-access/types/inconnect-record-access-workspace-policy.type';
import { validateInconnectRecordAccessUpdateValues } from 'src/engine/core-modules/inconnect-record-access/utils/apply-inconnect-record-access-to-write-values.util';
import { resolveInconnectRecordAccessDecision } from 'src/engine/core-modules/inconnect-record-access/utils/resolve-inconnect-record-access-decision.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type QueryDeepPartialEntityWithNestedRelationFields } from 'src/engine/twenty-orm/entity-manager/types/query-deep-partial-entity-with-nested-relation-fields.type';
import { type RelationConnectQueryConfig } from 'src/engine/twenty-orm/entity-manager/types/relation-connect-query-config.type';
import { type RelationDisconnectQueryFieldsByEntityIndex } from 'src/engine/twenty-orm/entity-manager/types/relation-nested-query-fields-by-entity-index.type';
import { type WorkspaceEntityManager } from 'src/engine/twenty-orm/entity-manager/workspace-entity-manager';
import { computeTwentyORMException } from 'src/engine/twenty-orm/error-handling/compute-twenty-orm-exception';
import {
  TwentyORMException,
  TwentyORMExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { FilesFieldSync } from 'src/engine/twenty-orm/field-operations/files-field-sync/files-field-sync';
import { RelationNestedQueries } from 'src/engine/twenty-orm/field-operations/relation-nested-queries/relation-nested-queries';
import { validateQueryIsPermittedOrThrow } from 'src/engine/twenty-orm/repository/permissions.utils';
import { type WorkspaceDeleteQueryBuilder } from 'src/engine/twenty-orm/repository/workspace-delete-query-builder';
import { WorkspaceSelectQueryBuilder } from 'src/engine/twenty-orm/repository/workspace-select-query-builder';
import { type WorkspaceSoftDeleteQueryBuilder } from 'src/engine/twenty-orm/repository/workspace-soft-delete-query-builder';
import { applyInconnectRecordAccessToMutationQueryBuilder } from 'src/engine/twenty-orm/utils/apply-inconnect-record-access-to-mutation-query-builder.util';
import { applyRowLevelPermissionPredicates } from 'src/engine/twenty-orm/utils/apply-row-level-permission-predicates.util';
import { applyTableAliasOnWhereCondition } from 'src/engine/twenty-orm/utils/apply-table-alias-on-where-condition';
import { computeEventSelectQueryBuilder } from 'src/engine/twenty-orm/utils/compute-event-select-query-builder.util';
import { executeUpdateWithEventSnapshots } from 'src/engine/twenty-orm/utils/execute-update-with-event-snapshots.util';
import { formatData } from 'src/engine/twenty-orm/utils/format-data.util';
import { formatResult } from 'src/engine/twenty-orm/utils/format-result.util';
import { formatTwentyOrmEventToDatabaseBatchEvent } from 'src/engine/twenty-orm/utils/format-twenty-orm-event-to-database-batch-event.util';
import { getObjectMetadataFromEntityTarget } from 'src/engine/twenty-orm/utils/get-object-metadata-from-entity-target.util';
import { validateRLSPredicatesForRecords } from 'src/engine/twenty-orm/utils/validate-rls-predicates-for-records.util';
import { validateTextFieldsOnWrite } from 'src/engine/twenty-orm/utils/validate-text-fields-on-write.util';
import { withWorkspaceWriteTransaction } from 'src/engine/twenty-orm/utils/with-workspace-write-transaction.util';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';

export class WorkspaceUpdateQueryBuilder<
  T extends ObjectLiteral,
> extends UpdateQueryBuilder<T> {
  private objectRecordsPermissions: ObjectsPermissions;
  private shouldBypassPermissionChecks: boolean;
  private internalContext: WorkspaceInternalContext;
  private authContext: WorkspaceAuthContext;
  private featureFlagMap: FeatureFlagMap;
  private relationNestedConfig:
    | [RelationConnectQueryConfig[], RelationDisconnectQueryFieldsByEntityIndex]
    | null;
  private manyInputs: {
    criteria: string;
    partialEntity: QueryDeepPartialEntity<T>;
  }[];
  private internallyInjectedFieldNames: string[] = [];
  private eventSnapshotReturning?: string;

  private _relationNestedQueries?: RelationNestedQueries;
  private _filesFieldSync?: FilesFieldSync;

  private get relationNestedQueries(): RelationNestedQueries {
    return (this._relationNestedQueries ??= new RelationNestedQueries(
      this.internalContext,
    ));
  }

  private get filesFieldSync(): FilesFieldSync {
    return (this._filesFieldSync ??= new FilesFieldSync(this.internalContext));
  }

  constructor(
    queryBuilder: UpdateQueryBuilder<T>,
    objectRecordsPermissions: ObjectsPermissions,
    internalContext: WorkspaceInternalContext,
    shouldBypassPermissionChecks: boolean,
    authContext: WorkspaceAuthContext,
    featureFlagMap: FeatureFlagMap,
  ) {
    super(queryBuilder);
    this.objectRecordsPermissions = objectRecordsPermissions;
    this.internalContext = internalContext;
    this.shouldBypassPermissionChecks = shouldBypassPermissionChecks;
    this.authContext = authContext;
    this.featureFlagMap = featureFlagMap;
  }

  override clone(): this {
    const clonedQueryBuilder = super.clone();

    const workspaceUpdateQueryBuilder = new WorkspaceUpdateQueryBuilder(
      clonedQueryBuilder as UpdateQueryBuilder<T>,
      this.objectRecordsPermissions,
      this.internalContext,
      this.shouldBypassPermissionChecks,
      this.authContext,
      this.featureFlagMap,
    ) as this;

    workspaceUpdateQueryBuilder.internallyInjectedFieldNames = [
      ...this.internallyInjectedFieldNames,
    ];

    return workspaceUpdateQueryBuilder;
  }

  override async execute(): Promise<UpdateResult> {
    if (this.manyInputs) return this.executeMany();
    return this.withFieldHistory(() => this.executeStatement());
  }

  private async withFieldHistory(execute: () => Promise<UpdateResult>) {
    const object = getObjectMetadataFromEntityTarget(
      this.getMainAliasTarget(),
      this.internalContext,
    );
    if (!isFieldHistoryLead(object)) return execute();
    const existingRunner = this.queryRunner;
    const runner = this.obtainQueryRunner();
    this.queryRunner = runner;
    try {
      return await withFieldHistoryProvenance(
        runner,
        this.authContext,
        object.id,
        this.expressionMap.mainAlias!.metadata,
        execute,
      );
    } finally {
      this.queryRunner = existingRunner;
      if (!existingRunner) await runner.release();
    }
  }

  private async executeStatement(): Promise<UpdateResult> {
    try {
      validateQueryIsPermittedOrThrow({
        expressionMap: this.expressionMap,
        objectsPermissions: this.objectRecordsPermissions,
        flatObjectMetadataMaps: this.internalContext.flatObjectMetadataMaps,
        flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
        objectIdByNameSingular: this.internalContext.objectIdByNameSingular,
        shouldBypassPermissionChecks: this.shouldBypassPermissionChecks,
        internallyInjectedFieldNames: this.internallyInjectedFieldNames,
      });

      const mainAliasTarget = this.getMainAliasTarget();

      const objectMetadata = getObjectMetadataFromEntityTarget(
        mainAliasTarget,
        this.internalContext,
      );

      validateTextFieldsOnWrite({
        objectMetadata,
        flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
        records: Array.isArray(this.expressionMap.valuesSet)
          ? this.expressionMap.valuesSet
          : [this.expressionMap.valuesSet],
      });

      const eventSelectQueryBuilder = computeEventSelectQueryBuilder<T>({
        queryBuilder: this,
        authContext: this.authContext,
        internalContext: this.internalContext,
        featureFlagMap: this.featureFlagMap,
        expressionMap: this.expressionMap,
        objectRecordsPermissions: this.objectRecordsPermissions,
        selectAllColumns: true,
      });

      const tableName = computeObjectTargetTable(objectMetadata);

      const before = await eventSelectQueryBuilder
        .take(QUERY_MAX_RECORDS + 1)
        .getMany({
          noFormatting: true,
        });

      this.assertUpdateLimit(before.length);

      // Keep concurrent new matches out of this bounded snapshot batch, while
      // retaining the original filter and all mutation authorization predicates.
      const originalWheres = this.expressionMap.wheres;

      this.where(
        new Brackets((whereBuilder) => {
          (whereBuilder as UpdateQueryBuilder<T>).expressionMap.wheres =
            originalWheres;
        }),
      ).andWhereInIds(before.map((record) => record.id));

      this.expressionMap.wheres = applyTableAliasOnWhereCondition({
        condition: this.expressionMap.wheres,
        tableName,
        aliasName: objectMetadata.nameSingular,
      }) as WhereClause[];

      this.applyInconnectRecordAccess(objectMetadata, tableName);

      const nestedRelationQueryBuilder = new WorkspaceSelectQueryBuilder(
        this as unknown as WorkspaceSelectQueryBuilder<T>,
        this.objectRecordsPermissions,
        this.internalContext,
        this.shouldBypassPermissionChecks,
        this.authContext,
        this.featureFlagMap,
      );

      const formattedBefore = formatResult<T[]>(
        before,
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      let filesFieldDiffByEntityIndex = null;
      let filesFieldFileIds = null;

      const updatePayload = Array.isArray(this.expressionMap.valuesSet)
        ? (this.expressionMap.valuesSet[0] ?? {})
        : (this.expressionMap.valuesSet ?? {});

      filesFieldDiffByEntityIndex =
        this.filesFieldSync.computeFilesFieldDiffBeforeUpdateOne(
          updatePayload,
          mainAliasTarget,
          formattedBefore,
        );

      if (isDefined(filesFieldDiffByEntityIndex)) {
        const entities = formattedBefore.map(() => updatePayload);

        const result = await this.filesFieldSync.enrichFilesFields({
          entities,
          filesFieldDiffByEntityIndex,
          workspaceId: this.internalContext.workspaceId,
          target: mainAliasTarget,
        });

        filesFieldFileIds = result.fileIds;

        this.expressionMap.valuesSet = result.entities[0];
      }

      if (isDefined(this.relationNestedConfig)) {
        const updatedValues =
          await this.relationNestedQueries.processRelationNestedQueries({
            entities: this.expressionMap.valuesSet as
              | QueryDeepPartialEntityWithNestedRelationFields<T>
              | QueryDeepPartialEntityWithNestedRelationFields<T>[],
            relationNestedConfig: this.relationNestedConfig,
            queryBuilder: nestedRelationQueryBuilder,
          });

        this.expressionMap.valuesSet =
          updatedValues.length === 1 ? updatedValues[0] : updatedValues;
      }

      this.validateInconnectRecordAccessUpdateValues(objectMetadata);
      this.applyRowLevelPermissionPredicates();

      const valuesSet = this.expressionMap.valuesSet ?? {};
      const updatedRecords: T[] = before.map(
        (record, index) =>
          ({
            ...record,
            ...(Array.isArray(valuesSet)
              ? (valuesSet[index] ?? valuesSet[0] ?? {})
              : valuesSet),
          }) as T,
      );

      this.validateRLSPredicatesForUpdate({
        updatedRecords,
      });

      const { result, recordsAfter } =
        await this.executeWithEventSnapshots(before);

      if (isDefined(filesFieldFileIds)) {
        await this.filesFieldSync.updateFileEntityRecords(filesFieldFileIds);
      }

      const formattedAfter = formatResult<T[]>(
        recordsAfter,
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      this.internalContext.eventEmitterService.emitDatabaseBatchEvent(
        formatTwentyOrmEventToDatabaseBatchEvent({
          action: DatabaseEventAction.UPDATED,
          objectMetadataItem: objectMetadata,
          flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
          workspaceId: this.internalContext.workspaceId,
          recordsAfter: formattedAfter,
          recordsBefore: formattedBefore,
          authContext: this.authContext,
        }),
        this.queryRunner,
      );

      this.internalContext.eventEmitterService.emitDatabaseBatchEvent(
        formatTwentyOrmEventToDatabaseBatchEvent({
          action: DatabaseEventAction.UPSERTED,
          objectMetadataItem: objectMetadata,
          flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
          workspaceId: this.internalContext.workspaceId,
          recordsAfter: formattedAfter,
          recordsBefore: formattedBefore,
          authContext: this.authContext,
        }),
        this.queryRunner,
      );

      const formattedResult = formatResult<T[]>(
        result.raw,
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      return {
        raw: result.raw,
        generatedMaps: formattedResult,
        affected: result.affected,
      };
    } catch (error) {
      const objectMetadata = getObjectMetadataFromEntityTarget(
        this.getMainAliasTarget(),
        this.internalContext,
      );

      throw await computeTwentyORMException(
        error,
        objectMetadata,
        this.connection.manager as WorkspaceEntityManager,
        this.internalContext,
      );
    }
  }

  public async executeMany(): Promise<UpdateResult> {
    this.assertUpdateLimit(this.manyInputs.length);

    const object = getObjectMetadataFromEntityTarget(
      this.getMainAliasTarget(),
      this.internalContext,
    );
    if (isFieldHistoryLead(object)) {
      if (
        this.manyInputs.length >= 2 &&
        this.queryRunner &&
        !this.queryRunner.isTransactionActive
      ) {
        throw new TwentyORMException(
          'A transaction is required for a batch on a caller-owned connection',
          TwentyORMExceptionCode.INVALID_INPUT,
        );
      }
      return this.withFieldHistory(() => this.executeManyStatements());
    }

    if (this.manyInputs.length < 2 || this.queryRunner?.isTransactionActive) {
      return this.executeManyStatements();
    }

    const previousRunner = this.queryRunner;

    if (previousRunner) {
      // An explicitly bound connection belongs to the caller.
      throw new TwentyORMException(
        'A transaction is required for a batch on a caller-owned connection',
        TwentyORMExceptionCode.INVALID_INPUT,
      );
    }

    return withWorkspaceWriteTransaction(
      this.connection.createQueryRunner('master'),
      async (queryRunner) => {
        this.setQueryRunner(queryRunner);
        try {
          return await this.executeManyStatements();
        } finally {
          this.queryRunner = previousRunner;
        }
      },
    );
  }

  private async executeManyStatements(): Promise<UpdateResult> {
    try {
      this.manyInputs = this.manyInputs.map((input) => {
        // PostgreSQL UUID equality is case insensitive. Do not restrict UUID versions.
        if (
          typeof input.criteria !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            input.criteria,
          )
        ) {
          throw new TwentyORMException(
            'UPDATE identities must be UUIDs',
            TwentyORMExceptionCode.INVALID_INPUT,
          );
        }

        return { ...input, criteria: input.criteria.toLowerCase() };
      });

      if (
        new Set(this.manyInputs.map((input) => input.criteria)).size !==
        this.manyInputs.length
      ) {
        throw new TwentyORMException(
          'Duplicate UPDATE identities are not supported',
          TwentyORMExceptionCode.INVALID_INPUT,
        );
      }

      for (const input of this.manyInputs) {
        const fakeExpressionMapToValidatePermissions = Object.assign(
          {},
          this.expressionMap,
          {
            wheres: input.criteria,
            valuesSet: input.partialEntity,
          },
        );

        validateQueryIsPermittedOrThrow({
          expressionMap: fakeExpressionMapToValidatePermissions,
          objectsPermissions: this.objectRecordsPermissions,
          flatObjectMetadataMaps: this.internalContext.flatObjectMetadataMaps,
          flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
          objectIdByNameSingular: this.internalContext.objectIdByNameSingular,
          shouldBypassPermissionChecks: this.shouldBypassPermissionChecks,
          internallyInjectedFieldNames: this.internallyInjectedFieldNames,
        });
      }

      const mainAliasTarget = this.getMainAliasTarget();

      const objectMetadata = getObjectMetadataFromEntityTarget(
        mainAliasTarget,
        this.internalContext,
      );

      validateTextFieldsOnWrite({
        objectMetadata,
        flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
        records: this.manyInputs.map((input) => input.partialEntity),
      });

      const eventSelectQueryBuilder = computeEventSelectQueryBuilder<T>({
        queryBuilder: this,
        authContext: this.authContext,
        internalContext: this.internalContext,
        featureFlagMap: this.featureFlagMap,
        expressionMap: this.expressionMap,
        objectRecordsPermissions: this.objectRecordsPermissions,
        selectAllColumns: true,
      });

      eventSelectQueryBuilder.whereInIds(
        this.manyInputs.map((input) => input.criteria),
      );

      const beforeRecords = await eventSelectQueryBuilder
        .take(QUERY_MAX_RECORDS + 1)
        .getMany({
          noFormatting: true,
        });

      this.assertUpdateLimit(beforeRecords.length);

      const formattedBefore = formatResult<T[]>(
        beforeRecords,
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      const results: UpdateResult[] = [];
      const afterRecords: ObjectLiteral[] = [];

      const nestedRelationQueryBuilder = new WorkspaceSelectQueryBuilder(
        this as unknown as WorkspaceSelectQueryBuilder<T>,
        this.objectRecordsPermissions,
        this.internalContext,
        this.shouldBypassPermissionChecks,
        this.authContext,
        this.featureFlagMap,
      );

      this.relationNestedConfig =
        this.relationNestedQueries.prepareNestedRelationQueries(
          this.manyInputs.map(
            (input) => input.partialEntity,
          ) as QueryDeepPartialEntityWithNestedRelationFields<T>[],
          mainAliasTarget,
        );

      let filesFieldDiffByEntityIndex = null;
      let filesFieldFileIds = null;

      const entities = this.manyInputs.map((input) => input.partialEntity);

      filesFieldDiffByEntityIndex =
        this.filesFieldSync.computeFilesFieldDiffBeforeUpdate(
          entities,
          mainAliasTarget,
          formattedBefore,
        );

      if (isDefined(filesFieldDiffByEntityIndex)) {
        const result = await this.filesFieldSync.enrichFilesFields({
          entities,
          filesFieldDiffByEntityIndex,
          workspaceId: this.internalContext.workspaceId,
          target: mainAliasTarget,
        });

        filesFieldFileIds = result.fileIds;

        this.manyInputs = result.entities.map((updatedEntity, index) => ({
          criteria: this.manyInputs[index].criteria,
          partialEntity: updatedEntity,
        }));
      }

      if (isDefined(this.relationNestedConfig)) {
        const updatedValues =
          await this.relationNestedQueries.processRelationNestedQueries({
            entities: this.manyInputs.map((input) => input.partialEntity) as
              | QueryDeepPartialEntityWithNestedRelationFields<T>
              | QueryDeepPartialEntityWithNestedRelationFields<T>[],
            relationNestedConfig: this.relationNestedConfig,
            queryBuilder: nestedRelationQueryBuilder,
          });

        this.manyInputs = updatedValues.map((updatedValue, index) => ({
          criteria: this.manyInputs[index].criteria,
          partialEntity: updatedValue,
        }));
      }

      for (const input of this.manyInputs) {
        validateInconnectRecordAccessUpdateValues({
          decision: this.resolveInconnectRecordAccessDecision(objectMetadata),
          valuesSet: input.partialEntity,
        });
      }

      const beforeRecordById = new Map<string, T>();

      for (const beforeRecord of formattedBefore) {
        if (isDefined(beforeRecord.id)) {
          beforeRecordById.set(beforeRecord.id, beforeRecord);
        }
      }

      for (const input of this.manyInputs) {
        this.expressionMap.valuesSet = input.partialEntity;
        this.where({ id: input.criteria });

        this.applyInconnectRecordAccess(
          objectMetadata,
          computeObjectTargetTable(objectMetadata),
        );
        this.applyRowLevelPermissionPredicates();

        const beforeRecord = beforeRecordById.get(input.criteria);
        const updatedRecords = beforeRecord
          ? [
              {
                ...beforeRecord,
                ...input.partialEntity,
              } as T,
            ]
          : [];

        this.validateRLSPredicatesForUpdate({
          updatedRecords,
        });

        if (!beforeRecord) {
          continue;
        }

        const { result, recordsAfter } = await this.executeWithEventSnapshots([
          beforeRecord,
        ]);

        results.push(result);
        afterRecords.push(...recordsAfter);
      }

      if (isDefined(filesFieldFileIds)) {
        await this.filesFieldSync.updateFileEntityRecords(filesFieldFileIds);
      }

      const formattedAfter = formatResult<T[]>(
        afterRecords,
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      this.internalContext.eventEmitterService.emitDatabaseBatchEvent(
        formatTwentyOrmEventToDatabaseBatchEvent({
          action: DatabaseEventAction.UPDATED,
          objectMetadataItem: objectMetadata,
          flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
          workspaceId: this.internalContext.workspaceId,
          recordsAfter: formattedAfter,
          recordsBefore: formattedBefore,
          authContext: this.authContext,
        }),
        this.queryRunner,
      );

      this.internalContext.eventEmitterService.emitDatabaseBatchEvent(
        formatTwentyOrmEventToDatabaseBatchEvent({
          action: DatabaseEventAction.UPSERTED,
          objectMetadataItem: objectMetadata,
          flatFieldMetadataMaps: this.internalContext.flatFieldMetadataMaps,
          workspaceId: this.internalContext.workspaceId,
          recordsAfter: formattedAfter,
          recordsBefore: formattedBefore,
          authContext: this.authContext,
        }),
        this.queryRunner,
      );

      const formattedResults = formatResult<T[]>(
        results.flatMap((result) => result.raw),
        objectMetadata,
        this.internalContext.flatObjectMetadataMaps,
        this.internalContext.flatFieldMetadataMaps,
      );

      return {
        raw: results.flatMap((result) => result.raw),
        generatedMaps: formattedResults,
        affected: results.reduce(
          (affected, result) => affected + (result.affected ?? 0),
          0,
        ),
      };
    } catch (error) {
      const objectMetadata = getObjectMetadataFromEntityTarget(
        this.getMainAliasTarget(),
        this.internalContext,
      );

      throw await computeTwentyORMException(
        error,
        objectMetadata,
        this.connection.manager as WorkspaceEntityManager,
        this.internalContext,
      );
    }
  }

  private assertUpdateLimit(count: number): void {
    if (count > QUERY_MAX_RECORDS) {
      throw new TwentyORMException(
        `Cannot update more than ${QUERY_MAX_RECORDS} records at once`,
        TwentyORMExceptionCode.TOO_MANY_RECORDS_TO_UPDATE,
        {
          userFriendlyMessage: msg`You can only update up to ${QUERY_MAX_RECORDS} records at once.`,
        },
      );
    }
  }

  protected override createReturningExpression(
    returningType: ReturningType,
  ): string {
    return [
      super.createReturningExpression(returningType),
      this.eventSnapshotReturning,
    ]
      .filter(Boolean)
      .join(', ');
  }

  private executeWithEventSnapshots(before: ObjectLiteral[]) {
    return executeUpdateWithEventSnapshots({
      getReturningExpression: () => super.createReturningExpression('update'),
      entityMetadata: this.expressionMap.mainAlias!.metadata,
      driver: this.connection.driver,
      escape: (identifier) => this.escape(identifier),
      execute: async (snapshotReturning) => {
        this.eventSnapshotReturning = snapshotReturning;
        try {
          return await super.execute();
        } finally {
          this.eventSnapshotReturning = undefined;
        }
      },
      beforeIds: before.map((record) => record.id),
    });
  }

  override set(
    _values:
      | QueryDeepPartialEntityWithNestedRelationFields<T>
      | QueryDeepPartialEntityWithNestedRelationFields<T>[],
  ): this;

  override set(_values: QueryDeepPartialEntity<T>): this;

  override set(
    _values:
      | QueryDeepPartialEntityWithNestedRelationFields<T>
      | QueryDeepPartialEntityWithNestedRelationFields<T>[]
      | QueryDeepPartialEntity<T>
      | QueryDeepPartialEntity<T>[],
  ): this {
    const mainAliasTarget = this.getMainAliasTarget();

    const objectMetadata = getObjectMetadataFromEntityTarget(
      mainAliasTarget,
      this.internalContext,
    );

    const extendedValues = _values as
      | QueryDeepPartialEntityWithNestedRelationFields<T>
      | QueryDeepPartialEntityWithNestedRelationFields<T>[];

    this.relationNestedConfig =
      this.relationNestedQueries.prepareNestedRelationQueries(
        extendedValues,
        mainAliasTarget,
      );

    const formattedUpdateSet = formatData(
      _values,
      objectMetadata,
      this.internalContext.flatFieldMetadataMaps,
    );

    return super.set(formattedUpdateSet as QueryDeepPartialEntity<T>);
  }

  override select(): WorkspaceSelectQueryBuilder<T> {
    throw new TwentyORMException(
      'This builder cannot morph into a select builder',
      TwentyORMExceptionCode.METHOD_NOT_ALLOWED,
    );
  }

  override delete(): WorkspaceDeleteQueryBuilder<T> {
    throw new TwentyORMException(
      'This builder cannot morph into a delete builder',
      TwentyORMExceptionCode.METHOD_NOT_ALLOWED,
    );
  }

  override softDelete(): WorkspaceSoftDeleteQueryBuilder<T> {
    throw new TwentyORMException(
      'This builder cannot morph into a soft delete builder',
      TwentyORMExceptionCode.METHOD_NOT_ALLOWED,
    );
  }

  override restore(): WorkspaceSoftDeleteQueryBuilder<T> {
    throw new TwentyORMException(
      'This builder cannot morph into a soft delete builder',
      TwentyORMExceptionCode.METHOD_NOT_ALLOWED,
    );
  }

  private getMainAliasTarget(): EntityTarget<T> {
    const mainAliasTarget = this.expressionMap.mainAlias?.target;

    if (!mainAliasTarget) {
      throw new TwentyORMException(
        'Main alias target is missing',
        TwentyORMExceptionCode.MISSING_MAIN_ALIAS_TARGET,
      );
    }

    return mainAliasTarget;
  }

  public setManyInputs(
    inputs: {
      criteria: string;
      partialEntity: QueryDeepPartialEntity<T>;
    }[],
  ): this {
    const mainAliasTarget = this.getMainAliasTarget();

    const objectMetadata = getObjectMetadataFromEntityTarget(
      mainAliasTarget,
      this.internalContext,
    );

    this.manyInputs = inputs.map((input) => ({
      criteria: input.criteria,
      partialEntity: formatData(
        input.partialEntity,
        objectMetadata,
        this.internalContext.flatFieldMetadataMaps,
      ),
    }));

    return this;
  }

  public setInternallyInjectedFieldNames(fieldNames: string[]): this {
    this.internallyInjectedFieldNames = [...fieldNames];

    return this;
  }

  private applyRowLevelPermissionPredicates(): void {
    if (this.shouldBypassPermissionChecks) {
      return;
    }

    const mainAliasTarget = this.getMainAliasTarget();

    const objectMetadata = getObjectMetadataFromEntityTarget(
      mainAliasTarget,
      this.internalContext,
    );

    applyRowLevelPermissionPredicates({
      queryBuilder: this as unknown as WorkspaceSelectQueryBuilder<T>,
      objectMetadata,
      internalContext: this.internalContext,
      authContext: this.authContext,
      featureFlagMap: this.featureFlagMap,
    });
  }

  private resolveInconnectRecordAccessDecision(
    objectMetadata: FlatObjectMetadata,
  ): InconnectRecordAccessDecision {
    return resolveInconnectRecordAccessDecision({
      policy: this.internalContext.inconnectRecordAccessPolicy,
      authContext: this.authContext,
      objectMetadataId: objectMetadata.id,
      userWorkspaceRoleMap: this.internalContext.userWorkspaceRoleMap,
      apiKeyRoleMap: this.internalContext.apiKeyRoleMap,
      inconnectTeamAccessMaps: this.internalContext.inconnectTeamAccessMaps,
    });
  }

  private applyInconnectRecordAccess(
    objectMetadata: FlatObjectMetadata,
    tableAlias?: string,
  ): void {
    applyInconnectRecordAccessToMutationQueryBuilder({
      queryBuilder: this,
      objectMetadata,
      internalContext: this.internalContext,
      authContext: this.authContext,
      tableAlias,
    });
  }

  private validateInconnectRecordAccessUpdateValues(
    objectMetadata: FlatObjectMetadata,
  ): void {
    validateInconnectRecordAccessUpdateValues({
      decision: this.resolveInconnectRecordAccessDecision(objectMetadata),
      valuesSet: this.expressionMap.valuesSet,
    });
  }

  private validateRLSPredicatesForUpdate({
    updatedRecords,
  }: {
    updatedRecords: T[];
  }): void {
    const mainAliasTarget = this.getMainAliasTarget();
    const objectMetadata = getObjectMetadataFromEntityTarget(
      mainAliasTarget,
      this.internalContext,
    );

    const updatedRecordsFormatted = formatResult<T[]>(
      updatedRecords,
      objectMetadata,
      this.internalContext.flatObjectMetadataMaps,
      this.internalContext.flatFieldMetadataMaps,
    );

    validateRLSPredicatesForRecords({
      records: updatedRecordsFormatted,
      objectMetadata,
      internalContext: this.internalContext,
      authContext: this.authContext,
      shouldBypassPermissionChecks: this.shouldBypassPermissionChecks,
      errorMessage:
        'Updated record does not satisfy row-level security constraints of your current role',
    });
  }
}
