import { join } from 'node:path';

describe('typeORMCoreModuleOptions', () => {
  const originalPoolMaxConnections = process.env.PG_POOL_MAX_CONNECTIONS;

  afterEach(() => {
    if (originalPoolMaxConnections === undefined) {
      delete process.env.PG_POOL_MAX_CONNECTIONS;
    } else {
      process.env.PG_POOL_MAX_CONNECTIONS = originalPoolMaxConnections;
    }
    jest.resetModules();
  });

  it('uses the configured maximum pool size', async () => {
    process.env.PG_POOL_MAX_CONNECTIONS = '40';

    const { typeORMCoreModuleOptions } =
      await import('src/database/typeorm/core/core.datasource');

    expect(typeORMCoreModuleOptions.poolSize).toBe(40);
  });

  it('discovers entities and legacy migration files from the loaded tree', async () => {
    const { typeORMCoreModuleOptions } =
      await import('src/database/typeorm/core/core.datasource');
    const sourceRoot = join(__dirname, '../../..');

    expect(typeORMCoreModuleOptions.entities).toEqual(
      expect.arrayContaining([
        join(sourceRoot, 'engine/metadata-modules/**/*.entity{.ts,.js}'),
        join(sourceRoot, 'modules/inconnect-messaging/**/*.entity{.ts,.js}'),
      ]),
    );
    expect(typeORMCoreModuleOptions.migrations).toEqual(
      expect.arrayContaining([
        join(
          sourceRoot,
          'database/typeorm/core/legacy-typeorm-migrations-do-not-add/common/*{.ts,.js}',
        ),
      ]),
    );
  });
});
