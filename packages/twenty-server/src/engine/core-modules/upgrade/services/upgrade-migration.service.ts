import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import chunk from 'lodash.chunk';
import groupBy from 'lodash.groupby';
import { isDefined } from 'twenty-shared/utils';
import { IsNull, type QueryRunner, Repository } from 'typeorm';

import {
  UpgradeMigrationEntity,
  UpgradeMigrationStatus,
} from 'src/engine/core-modules/upgrade/upgrade-migration.entity';
import { formatUpgradeErrorForStorage } from 'src/engine/core-modules/upgrade/utils/format-upgrade-error-for-storage.util';
import { buildInstanceUpgradeMigrationRows } from 'src/engine/core-modules/upgrade/utils/build-instance-upgrade-migration-rows.util';
import {
  VOICE_HISTORY_NAMED_CURSOR_CONDITION,
  VOICE_HISTORY_UPGRADE_NAME,
  VOICE_HISTORY_WORKSPACE_CURSOR_CONDITION,
  voiceHistoryCursorParameters,
} from 'src/engine/core-modules/upgrade/utils/voice-history-upgrade-order.util';

export type WorkspaceLastAttemptedCommand = {
  workspaceId: string;
  name: string;
  status: UpgradeMigrationStatus;
  executedByVersion: string;
  errorMessage: string | null;
  createdAt: Date;
  isInitial: boolean;
};

const UPGRADE_MIGRATION_SAVE_BATCH_SIZE = 1000;

@Injectable()
export class UpgradeMigrationService {
  constructor(
    @InjectRepository(UpgradeMigrationEntity)
    private readonly upgradeMigrationRepository: Repository<UpgradeMigrationEntity>,
  ) {}

  async isLastAttemptCompleted({
    name,
    workspaceId,
  }: {
    name: string;
    workspaceId: string | null;
  }): Promise<boolean> {
    const latestAttempt = await this.upgradeMigrationRepository.findOne({
      where: {
        name,
        workspaceId: workspaceId === null ? IsNull() : workspaceId,
      },
      order: { attempt: 'DESC' },
    });

    return isDefined(latestAttempt) && latestAttempt.status === 'completed';
  }

  async recordUpgradeMigration(
    params:
      | {
          name: string;
          workspaceIds: string[];
          isInstance: boolean;
          status: 'completed';
          executedByVersion: string;
          queryRunner?: QueryRunner;
        }
      | {
          name: string;
          workspaceIds: string[];
          isInstance: boolean;
          status: 'failed';
          executedByVersion: string;
          error: unknown;
          queryRunner?: QueryRunner;
        },
  ): Promise<void> {
    const { name, workspaceIds, isInstance, status, executedByVersion } =
      params;

    const repository = params.queryRunner
      ? params.queryRunner.manager.getRepository(UpgradeMigrationEntity)
      : this.upgradeMigrationRepository;

    const errorMessage =
      params.status === 'failed'
        ? formatUpgradeErrorForStorage(params.error)
        : null;

    if (isInstance) {
      const previousAttempts = await repository.count({
        where: { name, workspaceId: IsNull() },
      });

      const instanceRows = buildInstanceUpgradeMigrationRows({
        name,
        status,
        previousAttempts,
        executedByVersion,
        workspaceIds,
        errorMessage,
      });

      for (const batch of chunk(
        instanceRows,
        UPGRADE_MIGRATION_SAVE_BATCH_SIZE,
      )) {
        await repository.save(batch);
      }

      return;
    }

    const rows = [];

    for (const workspaceId of workspaceIds) {
      const previousAttempts = await repository.count({
        where: { name, workspaceId },
      });

      rows.push({
        name,
        status,
        attempt: previousAttempts + 1,
        executedByVersion,
        workspaceId,
        errorMessage,
      });
    }

    for (const batch of chunk(rows, UPGRADE_MIGRATION_SAVE_BATCH_SIZE)) {
      await repository.save(batch);
    }
  }

  async markAsWorkspaceInitial({
    name,
    workspaceId,
    executedByVersion,
    status,
    queryRunner,
  }: {
    name: string;
    workspaceId: string;
    executedByVersion: string;
    status: UpgradeMigrationStatus;
    queryRunner?: QueryRunner;
  }): Promise<void> {
    const repository = queryRunner
      ? queryRunner.manager.getRepository(UpgradeMigrationEntity)
      : this.upgradeMigrationRepository;

    const existingInitialMigration = await repository.findOne({
      where: { name, attempt: 1, workspaceId, isInitial: true },
    });

    if (isDefined(existingInitialMigration)) {
      return;
    }

    await repository.save({
      name,
      status,
      isInitial: true,
      attempt: 1,
      executedByVersion,
      workspaceId,
    });
  }

  // Returns the most recently attempted command (by createdAt)
  // across instance and active-workspace scopes, with its status.
  // isInitial records are excluded — they represent activation
  // state, not execution progress.
  async getLastAttemptedCommandNameOrThrow(
    allProvisionedWorkspaceIds: string[],
  ): Promise<{
    name: string;
    status: UpgradeMigrationStatus;
  }> {
    const queryBuilder = this.upgradeMigrationRepository
      .createQueryBuilder('migration')
      .select(['migration.name', 'migration.status'])
      .andWhere('migration."isInitial" = false')
      .andWhere(
        VOICE_HISTORY_NAMED_CURSOR_CONDITION,
        voiceHistoryCursorParameters,
      )
      .andWhere(
        `migration.attempt = (
          SELECT MAX(sub.attempt)
          FROM core."upgradeMigration" sub
          WHERE sub.name = migration.name
          AND (
            (sub."workspaceId" IS NULL AND migration."workspaceId" IS NULL)
            OR sub."workspaceId" = migration."workspaceId"
          )
        )`,
      );

    if (allProvisionedWorkspaceIds.length > 0) {
      queryBuilder.andWhere(
        '(migration."workspaceId" IS NULL OR migration."workspaceId" IN (:...allProvisionedWorkspaceIds))',
        { allProvisionedWorkspaceIds },
      );
    } else {
      queryBuilder.andWhere('migration."workspaceId" IS NULL');
    }

    const migration = await queryBuilder
      .orderBy('migration.createdAt', 'DESC')
      .getOne();

    if (!migration) {
      throw new Error(
        'No upgrade migration found — the database may not have been initialized',
      );
    }

    return { name: migration.name, status: migration.status };
  }

  async getWorkspaceLastAttemptedCommandName(
    workspaceIds: string[],
  ): Promise<Map<string, WorkspaceLastAttemptedCommand>> {
    if (workspaceIds.length === 0) {
      return new Map();
    }

    const rows = await this.upgradeMigrationRepository.manager.query<
      Array<{
        workspaceId: string;
        name: string;
        status: UpgradeMigrationStatus;
        executedByVersion: string;
        errorMessage: string | null;
        createdAt: Date;
        isInitial: boolean;
      }>
    >(
      `
        SELECT DISTINCT ON (latest_per_name."workspaceId")
          latest_per_name."workspaceId",
          latest_per_name.name,
          latest_per_name.status,
          latest_per_name."executedByVersion",
          latest_per_name."errorMessage",
          latest_per_name."createdAt",
          latest_per_name."isInitial"
        FROM (
          SELECT DISTINCT ON ("workspaceId", name)
            "workspaceId",
            name,
            status,
            "executedByVersion",
            "errorMessage",
            "createdAt",
            "isInitial"
          FROM core."upgradeMigration" candidate
          WHERE "workspaceId" = ANY($1) AND ${VOICE_HISTORY_WORKSPACE_CURSOR_CONDITION}
          ORDER BY "workspaceId", name, attempt DESC
        ) latest_per_name
        ORDER BY latest_per_name."workspaceId", latest_per_name."createdAt" DESC
      `,
      [
        workspaceIds,
        VOICE_HISTORY_UPGRADE_NAME,
        voiceHistoryCursorParameters.voiceHistoryFollowingSlow,
      ],
    );

    const cursors = new Map<string, WorkspaceLastAttemptedCommand>();

    for (const row of rows) {
      cursors.set(row.workspaceId, {
        workspaceId: row.workspaceId,
        name: row.name,
        status: row.status,
        executedByVersion: row.executedByVersion,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt,
        isInitial: row.isInitial,
      });
    }

    return cursors;
  }

  async getWorkspaceLastAttemptedCommandNameOrThrow(
    workspaceIds: string[],
  ): Promise<Map<string, WorkspaceLastAttemptedCommand>> {
    const cursors =
      await this.getWorkspaceLastAttemptedCommandName(workspaceIds);

    const missingWorkspaceIds = workspaceIds.filter(
      (workspaceId) => !cursors.has(workspaceId),
    );

    if (missingWorkspaceIds.length > 0) {
      throw new Error(
        `No upgrade migration found for workspace(s): ${missingWorkspaceIds.join(', ')}`,
      );
    }

    return cursors;
  }

  async areAllWorkspacesAtCommand({
    commandName,
    workspaceIds,
    laterProvisioningCursorNames,
  }: {
    commandName: string;
    workspaceIds: string[];
    laterProvisioningCursorNames: string[];
  }): Promise<boolean> {
    if (workspaceIds.length === 0) {
      return true;
    }

    const attempts = await this.upgradeMigrationRepository.manager.query<
      Pick<
        WorkspaceLastAttemptedCommand,
        'workspaceId' | 'name' | 'status' | 'isInitial'
      >[]
    >(
      `SELECT "workspaceId", name, status, "isInitial"
       FROM core."upgradeMigration"
       WHERE "workspaceId" = ANY($1) AND (name = $2 OR "isInitial")
       ORDER BY attempt DESC`,
      [workspaceIds, commandName],
    );
    const attemptsByWorkspace = groupBy(attempts, 'workspaceId');
    const laterProvisioningCursors = new Set(laterProvisioningCursorNames);

    return workspaceIds.every((workspaceId) => {
      const workspaceAttempts = attemptsByWorkspace[workspaceId] ?? [];
      const latestRequiredAttempt = workspaceAttempts.find(
        ({ name }) => name === commandName,
      );

      if (isDefined(latestRequiredAttempt)) {
        return latestRequiredAttempt.status === 'completed';
      }

      // A newly provisioned workspace starts from current metadata and records
      // its initial cursor without recording each earlier command as executed.
      const [initialCursor] = workspaceAttempts;

      return (
        workspaceAttempts.length === 1 &&
        initialCursor.isInitial &&
        initialCursor.status === 'completed' &&
        laterProvisioningCursors.has(initialCursor.name)
      );
    });
  }

  async getLastAttemptedInstanceCommand(): Promise<{
    name: string;
    status: UpgradeMigrationStatus;
    executedByVersion: string;
    errorMessage: string | null;
    createdAt: Date;
  } | null> {
    const migration = await this.upgradeMigrationRepository
      .createQueryBuilder('migration')
      .select([
        'migration.name',
        'migration.status',
        'migration.executedByVersion',
        'migration.errorMessage',
        'migration.createdAt',
      ])
      .where('migration."workspaceId" IS NULL')
      .andWhere('migration."isInitial" = false')
      .andWhere(
        VOICE_HISTORY_NAMED_CURSOR_CONDITION,
        voiceHistoryCursorParameters,
      )
      .andWhere(
        `migration.attempt = (
          SELECT MAX(sub.attempt)
          FROM core."upgradeMigration" sub
          WHERE sub.name = migration.name
          AND sub."workspaceId" IS NULL
        )`,
      )
      .orderBy('migration.createdAt', 'DESC')
      .getOne();

    if (!migration) {
      return null;
    }

    return {
      name: migration.name,
      status: migration.status,
      executedByVersion: migration.executedByVersion,
      errorMessage: migration.errorMessage,
      createdAt: migration.createdAt,
    };
  }

  async getLastAttemptedInstanceCommandOrThrow(): Promise<{
    name: string;
    status: UpgradeMigrationStatus;
  }> {
    const result = await this.getLastAttemptedInstanceCommand();

    if (!result) {
      throw new Error(
        'No instance command found — the database may not have been initialized',
      );
    }

    return result;
  }

  async getVoiceHistoryTrackingState(
    provisionedWorkspaceIds: string[],
  ): Promise<'completed' | 'pending' | 'failed'> {
    const [row] = await this.upgradeMigrationRepository.manager.query<
      { state: 'completed' | 'pending' | 'failed' }[]
    >(
      `WITH instance_attempt AS (
        SELECT status, attempt, "isInitial", "createdAt" FROM core."upgradeMigration"
        WHERE name = $1 AND "workspaceId" IS NULL ORDER BY attempt DESC LIMIT 1
      ), older_workspace_attempts AS (
        SELECT scoped.status, scoped.attempt, scoped."isInitial"
        FROM core.workspace w
        CROSS JOIN instance_attempt i
        LEFT JOIN LATERAL (
          SELECT status, attempt, "isInitial" FROM core."upgradeMigration"
          WHERE name = $1 AND "workspaceId" = w.id ORDER BY attempt DESC LIMIT 1
        ) scoped ON true
        WHERE w.id = ANY($2::uuid[]) AND w."createdAt" <= i."createdAt"
      )
      SELECT CASE
        WHEN (SELECT status FROM instance_attempt) = 'failed'
          OR EXISTS (SELECT 1 FROM older_workspace_attempts WHERE status = 'failed') THEN 'failed'
        WHEN (SELECT status = 'completed' AND NOT "isInitial" FROM instance_attempt) IS TRUE
          AND NOT EXISTS (SELECT 1 FROM older_workspace_attempts
            WHERE status IS DISTINCT FROM 'completed' OR "isInitial" IS DISTINCT FROM false
              OR attempt IS DISTINCT FROM (SELECT attempt FROM instance_attempt)) THEN 'completed'
        ELSE 'pending'
      END AS state`,
      [VOICE_HISTORY_UPGRADE_NAME, provisionedWorkspaceIds],
    );

    return row?.state ?? 'pending';
  }
}
