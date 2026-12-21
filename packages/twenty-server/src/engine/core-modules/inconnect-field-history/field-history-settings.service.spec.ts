import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { type DataSource } from 'typeorm';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { FieldHistorySettingsService } from 'src/engine/core-modules/inconnect-field-history/field-history-settings.service';
import { type InconnectRecordAccessAuthorizationService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-record-access-authorization.service';
import { type PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const objectId = '22222222-2222-4222-8222-222222222222';
const fieldId = '33333333-3333-4333-8333-333333333333';
const auth = {
  type: 'user',
  workspace: {
    id: workspaceId,
    databaseSchema: 'workspace_fixture',
    activationStatus: WorkspaceActivationStatus.ACTIVE,
  },
  userWorkspaceId: '44444444-4444-4444-8444-444444444444',
  application: { id: '55555555-5555-4555-8555-555555555555' },
} as UserWorkspaceAuthContext;

const setup = (revision: string | null = null) => {
  const object = {
    id: objectId,
    nameSingular: 'lead',
    isActive: true,
    isRemote: false,
    isSystem: false,
    applicationUniversalIdentifier: 'fixture',
  };
  const field = {
    id: fieldId,
    label: 'Stage',
    name: 'stage',
    column: 'stage',
    type: 'SELECT',
  };
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM "core"."objectMetadata" o')) return [object];
    if (sql.includes('SELECT enabled, revision::text'))
      return revision ? [{ revision, enabled: true }] : [];
    if (sql.includes('SELECT "fieldMetadataId"'))
      return revision ? [{ fieldMetadataId: fieldId }] : [];
    if (sql.includes('inconnectHistoryColumn')) return [field];
    if (sql.includes('pg_catalog.pg_attribute')) return [{ name: 'stage' }];
    if (sql.includes('pg_catalog.pg_trigger')) return [{ ready: true }];
    if (sql.includes('RETURNING enabled'))
      return [{ revision: revision ? '2' : '1', enabled: !revision }];
    return [];
  });
  const dataSource = {
    manager: { query },
    transaction: jest.fn(async (_isolation, execute) => execute({ query })),
  };
  const permissions = {
    userHasWorkspaceSettingPermission: jest.fn().mockResolvedValue(true),
  };
  const recordAccess = {
    isAuthenticatedWorkspaceMemberValid: jest.fn().mockResolvedValue(true),
  };
  const service = new FieldHistorySettingsService(
    dataSource as unknown as DataSource,
    permissions as unknown as PermissionsService,
    recordAccess as unknown as InconnectRecordAccessAuthorizationService,
  );
  return { service, dataSource, permissions, recordAccess, query };
};

describe('Field history administrative configuration', () => {
  it('installs the trigger only after locking live Lead storage and validating the selected field', async () => {
    const { service, query, permissions } = setup();
    await expect(
      service.replace(auth, objectId, {
        enabled: true,
        expectedRevision: null,
        fieldIds: [fieldId],
      }),
    ).resolves.toMatchObject({
      enabled: true,
      revision: '1',
      fieldIds: [fieldId],
    });
    const statements = query.mock.calls.map(([statement]) => statement);
    expect(
      statements.findIndex((statement) => statement.startsWith('LOCK TABLE')),
    ).toBeLessThan(
      statements.findIndex((statement) =>
        statement.includes(
          'INSERT INTO "core"."inconnectFieldHistoryConfiguration"',
        ),
      ),
    );
    expect(
      statements.some(
        (statement) =>
          statement.includes('CREATE TRIGGER') &&
          statement.includes('AFTER INSERT OR UPDATE'),
      ),
    ).toBe(true);
    expect(permissions.userHasWorkspaceSettingPermission).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: auth.application?.id,
        userWorkspaceId: auth.userWorkspaceId,
      }),
    );
  });

  it('disables tracking without deleting history or reinstalling the trigger', async () => {
    const { service, query } = setup('1');
    await service.replace(auth, objectId, {
      enabled: false,
      expectedRevision: '1',
      fieldIds: [],
    });
    expect(
      query.mock.calls.map(([statement]) => statement).join('\n'),
    ).not.toMatch(
      /DELETE FROM "core"\."inconnectFieldHistory"|DROP TRIGGER|CREATE TRIGGER/,
    );
  });

  it('rejects an outdated revision before configuration writes', async () => {
    const { service, query } = setup('1');
    await expect(
      service.replace(auth, objectId, {
        enabled: true,
        expectedRevision: null,
        fieldIds: [fieldId],
      }),
    ).rejects.toThrow();
    expect(
      query.mock.calls.map(([statement]) => statement).join('\n'),
    ).not.toContain('INSERT INTO');
  });

  it('rejects fields missing from current eligible metadata', async () => {
    const { service, query } = setup();
    await expect(
      service.replace(auth, objectId, {
        enabled: true,
        expectedRevision: null,
        fieldIds: [objectId],
      }),
    ).rejects.toThrow();
    expect(
      query.mock.calls.map(([statement]) => statement).join('\n'),
    ).not.toContain('INSERT INTO');
  });

  it('denies administration when either authenticated application or member loses settings authority', async () => {
    const { service, query, permissions } = setup();
    permissions.userHasWorkspaceSettingPermission
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(
      service.replace(auth, objectId, {
        enabled: true,
        expectedRevision: null,
        fieldIds: [fieldId],
      }),
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
