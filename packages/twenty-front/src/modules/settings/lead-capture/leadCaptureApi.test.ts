import { leadCaptureApi } from '@/settings/lead-capture/leadCaptureApi';

jest.mock('@/apollo/utils/getIsCookieAuthActive', () => ({
  getIsCookieAuthActive: () => true,
}));
jest.mock('@/apollo/utils/getTokenPair', () => ({
  getTokenPair: () => undefined,
}));
jest.mock('~/config', () => ({
  REACT_APP_SERVER_BASE_URL: 'http://127.0.0.1:33000',
}));

describe('Lead Capture identity publication request', () => {
  const fetchMock = jest.fn();
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requires explicit confirmation and the currently authenticated cookie session', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ published: true }),
    });
    await expect(leadCaptureApi.publishIdentity(true)).resolves.toEqual({
      published: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:33000/auth/inconnect-lead-capture/identity/publish',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ confirmed: true }),
      }),
    );
  });

  it('propagates authorization denial without claiming publication', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ code: 'FORBIDDEN' }),
    });
    await expect(leadCaptureApi.publishIdentity(true)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
