import { type DataSource } from 'typeorm';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { MetaBillingEvidenceService } from 'src/modules/inconnect-messaging/accounting/meta-billing-evidence.service';
import { type MetaGraphClient } from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import { type InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

const workspaceId = '00000000-0000-4000-8000-000000000001';
const connectionId = '00000000-0000-4000-8000-000000000002';
const memberId = '00000000-0000-4000-8000-000000000003';
const auth = {
  workspace: { id: workspaceId },
  workspaceMemberId: memberId,
} as UserWorkspaceAuthContext;
const target = {
  appId: '100',
  wabaId: '101',
  phoneNumberId: '102',
  graphVersion: 'v25.0',
  workspaceId,
  revision: '1',
  encryptedCredentials: 'fixture-ciphertext',
  billing: null,
};

const setup = () => {
  const manager = { query: jest.fn().mockResolvedValueOnce([target]) };
  const locked = {
    query: jest
      .fn()
      .mockResolvedValueOnce([target])
      .mockResolvedValueOnce([{ id: connectionId }]),
  };
  const source = {
    manager,
    transaction: jest.fn(async (_level, callback) => callback(locked)),
  };
  const permissions = {
    canManageMessagingPricing: jest.fn().mockResolvedValue(true),
  };
  const encryption = {
    decryptVersionedOrThrow: jest.fn(() =>
      JSON.stringify({
        accessToken: 'synthetic_token_for_unit_test',
        appSecret: 'a'.repeat(32),
        verifyToken: 'synthetic_verify_token',
      }),
    ),
  };
  const graph = {
    request: jest.fn().mockImplementation(async () => {
      expect(source.transaction).not.toHaveBeenCalled();

      return Response.json({ id: '101', currency: 'MXN' });
    }),
  };
  const service = new MetaBillingEvidenceService(
    source as unknown as DataSource,
    permissions as unknown as InconnectMessagingAuthorizationService,
    encryption as unknown as SecretEncryptionService,
    graph as unknown as MetaGraphClient,
  );

  return { service, manager, locked, source, permissions, graph };
};

describe('Meta billing currency accreditation', () => {
  it('persists only a verified same-account currency after a GET outside the transaction', async () => {
    const { service, locked, graph, permissions } = setup();

    await expect(
      service.attestCurrency(auth, connectionId),
    ).resolves.toMatchObject({ status: 'VERIFIED', currency: 'MXN' });
    expect(graph.request).toHaveBeenCalledWith(
      new URL('https://graph.facebook.com/v25.0/101?fields=currency'),
      expect.objectContaining({ wabaId: '101' }),
      { method: 'GET' },
    );
    const [sql, values] = locked.query.mock.calls[1];
    expect(sql).toContain(
      'WHERE "workspaceId"=$1 AND id=$2 AND "externalAccountIdentifier"=$3',
    );
    expect(values.slice(0, 3)).toEqual([workspaceId, connectionId, '101']);
    expect(JSON.parse(values[3])).toMatchObject({
      kind: 'META_GRAPH_WABA_CURRENCY',
      accountId: '101',
      currency: 'MXN',
      graphVersion: 'v25.0',
      recordedByWorkspaceMemberId: memberId,
    });
    expect(permissions.canManageMessagingPricing).toHaveBeenCalledTimes(2);
  });

  it('rejects a provider response for another account without opening a transaction', async () => {
    const { service, source, graph } = setup();
    graph.request.mockResolvedValueOnce(
      Response.json({ id: '999', currency: 'USD' }),
    );

    await expect(service.attestCurrency(auth, connectionId)).rejects.toThrow(
      'could not be accredited',
    );
    expect(source.transaction).not.toHaveBeenCalled();
  });

  it('rejects a replacement connection binding or a permission revocation before writing', async () => {
    const changed = setup();
    changed.locked.query
      .mockReset()
      .mockResolvedValueOnce([{ ...target, revision: '2' }]);

    await expect(
      changed.service.attestCurrency(auth, connectionId),
    ).rejects.toThrow('billing target changed');
    expect(changed.locked.query).toHaveBeenCalledTimes(1);

    const revoked = setup();
    revoked.permissions.canManageMessagingPricing
      .mockReset()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(
      revoked.service.attestCurrency(auth, connectionId),
    ).rejects.toThrow('Forbidden');
    expect(revoked.locked.query).toHaveBeenCalledTimes(1);
  });
});
