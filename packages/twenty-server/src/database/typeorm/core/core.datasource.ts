import { type TypeOrmModuleOptions } from '@nestjs/typeorm';

import { join } from 'node:path';

import { config } from 'dotenv';
import { DataSource, type DataSourceOptions, type LogLevel } from 'typeorm';
config({
  path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
  override: false,
});

const isRunningCommand = (): boolean => {
  const scriptPath = process.argv[1] || '';

  return scriptPath.includes('/command/command.');
};

const getLoggingConfig = (): LogLevel[] => {
  if (process.env.NODE_ENV === 'test') {
    return [];
  }
  const ormQueryLogging = process.env.ORM_QUERY_LOGGING || 'disabled';

  switch (ormQueryLogging) {
    case 'disabled':
      return ['error'];
    case 'server-only':
      if (isRunningCommand()) {
        return ['error'];
      }

      return ['query', 'error'];
    case 'always':
      return ['query', 'error'];
    default:
      return ['error'];
  }
};

// Repositories and discovered entities must use the same module instances.
const bundleRoot = join(__dirname, '../../..');

export const typeORMCoreModuleOptions: TypeOrmModuleOptions = {
  url: process.env.PG_DATABASE_URL,
  type: 'postgres',
  logging: getLoggingConfig(),
  schema: 'core',
  entities:
    process.env.IS_BILLING_ENABLED === 'true'
      ? [
          join(bundleRoot, 'engine/core-modules/**/*.entity{.ts,.js}'),
          join(bundleRoot, 'engine/metadata-modules/**/*.entity{.ts,.js}'),
          join(bundleRoot, 'modules/inconnect-messaging/**/*.entity{.ts,.js}'),
        ]
      : [
          join(
            bundleRoot,
            'engine/core-modules/**/!(billing-*).entity.{ts,js}',
          ),
          join(bundleRoot, 'engine/metadata-modules/**/*.entity{.ts,.js}'),
          join(bundleRoot, 'modules/inconnect-messaging/**/*.entity{.ts,.js}'),
        ],
  synchronize: false,
  migrationsRun: false,
  installExtensions: process.env.PG_INSTALL_EXTENSIONS !== 'false',
  poolSize: Number(process.env.PG_POOL_MAX_CONNECTIONS ?? 10),
  migrationsTableName: '_typeorm_migrations',
  metadataTableName: '_typeorm_generated_columns_and_materialized_views',
  // The TypeORM migration system is frozen — historical migrations live in
  // `legacy-typeorm-migrations-do-not-add/` and are loaded here only so the
  // `_typeorm_migrations` table stays consistent for older deployments.
  // Do NOT add new files there: write a fast/slow instance command instead.
  // See `packages/twenty-server/docs/UPGRADE_COMMANDS.md`.
  migrations:
    process.env.IS_BILLING_ENABLED === 'true'
      ? [
          join(
            bundleRoot,
            'database/typeorm/core/legacy-typeorm-migrations-do-not-add/common/*{.ts,.js}',
          ),
          join(
            bundleRoot,
            'database/typeorm/core/legacy-typeorm-migrations-do-not-add/billing/*{.ts,.js}',
          ),
        ]
      : [
          join(
            bundleRoot,
            'database/typeorm/core/legacy-typeorm-migrations-do-not-add/common/*{.ts,.js}',
          ),
        ],
  ssl:
    process.env.PG_SSL_ALLOW_SELF_SIGNED === 'true'
      ? {
          rejectUnauthorized: false,
        }
      : undefined,
  extra: {
    query_timeout: Number(process.env.PG_DATABASE_PRIMARY_TIMEOUT_MS ?? 10000),
    idleTimeoutMillis: Number(process.env.PG_POOL_IDLE_TIMEOUT_MS ?? 600000),
    allowExitOnIdle: process.env.PG_POOL_ALLOW_EXIT_ON_IDLE === 'true',
  },
};

export const connectionSource = new DataSource(
  typeORMCoreModuleOptions as DataSourceOptions,
);
