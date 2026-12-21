import { LeadCaptureMeta } from './lead-capture-meta';

const scopes = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'ads_management',
  'pages_manage_ads',
  'leads_retrieval',
];

describe('Lead Capture Meta page authorization', () => {
  const originalEnv = process.env;
  const token = 'synthetic-user-token';

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      INCONNECT_LEAD_CAPTURE_META_APP_ID: '1234',
      INCONNECT_LEAD_CAPTURE_META_APP_SECRET: 'synthetic-app-secret',
      INCONNECT_LEAD_CAPTURE_META_REDIRECT_URI:
        'https://example.com/settings/integrations/lead-capture',
      INCONNECT_LEAD_CAPTURE_META_GRAPH_VERSION: 'v26.0',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  const response = (data: object[]) =>
    new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  const grants = scopes.map((permission) => ({
    permission,
    status: 'granted',
  }));

  const debugResponse = (
    targets: string[],
    excludedFromLeads: string[] = targets,
  ) =>
    new Response(
      JSON.stringify([
        {
          code: 200,
          body: JSON.stringify({
            data: {
              app_id: '1234',
              is_valid: true,
              granular_scopes: scopes
                .filter((scope) => scope !== 'ads_management')
                .map((scope) => ({
                  scope,
                  target_ids:
                    scope === 'leads_retrieval' ? excludedFromLeads : targets,
                })),
            },
          }),
        },
      ]),
      { status: 200 },
    );

  it('requests declined scopes again and keeps the state and code response', () => {
    const url = new URL(new LeadCaptureMeta().authorize('synthetic-state'));

    expect(url.origin).toBe('https://www.facebook.com');
    expect(url.searchParams.get('auth_type')).toBe('rerequest');
    expect(url.searchParams.get('display')).toBe('popup');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('state')).toBe('synthetic-state');
    expect(url.searchParams.get('scope')?.split(',')).toEqual(scopes);
  });

  it('reports a missing permission before listing any pages', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(grants.slice(1)));

    await expect(new LeadCaptureMeta().pages(token)).rejects.toThrow(
      'META_PERMISSIONS_REQUIRED',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('distinguishes successful permission checks from no authorized page', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(grants))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(debugResponse([]));

    await expect(new LeadCaptureMeta().pages(token)).rejects.toThrow(
      'META_NO_AUTHORIZED_PAGES',
    );
  });

  it('discovers only the intersection of authorized granular pages when me/accounts is empty', async () => {
    const authorized = {
      id: '42',
      name: 'Test page',
      access_token: 'synthetic-page-token',
    };
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(grants))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(debugResponse(['42', '77'], ['42']))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(authorized), { status: 200 }),
      );

    await expect(new LeadCaptureMeta().pages(token)).resolves.toEqual([
      authorized,
    ]);

    expect(fetch).toHaveBeenCalledTimes(4);
    expect(String(fetch.mock.calls[2][0])).toBe(
      'https://graph.facebook.com/v26.0/',
    );
    expect(fetch.mock.calls[2][1]?.method).toBe('POST');
    expect(String(fetch.mock.calls[3][0])).toContain('/42?');
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/77?'))).toBe(
      false,
    );
  });

  it('fails closed if the direct page returned by Graph has a different ID', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(grants))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(debugResponse(['42']))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: '77',
            name: 'Unexpected page',
            access_token: 'synthetic-page-token',
          }),
          { status: 200 },
        ),
      );

    await expect(new LeadCaptureMeta().pages(token)).rejects.toThrow(
      'META_RESPONSE_INVALID',
    );
  });

  it('returns only the authorized pages from Graph', async () => {
    const authorized = {
      id: '42',
      name: 'Test page',
      access_token: 'synthetic-page-token',
    };
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(grants))
      .mockResolvedValueOnce(response([authorized]));

    await expect(new LeadCaptureMeta().pages(token)).resolves.toEqual([
      authorized,
    ]);
    expect(String(fetch.mock.calls[1][0])).toContain('/me/accounts?');
    expect(fetch.mock.calls[1][1]?.headers).toEqual({
      Authorization: 'Bearer synthetic-user-token',
    });
  });
});
