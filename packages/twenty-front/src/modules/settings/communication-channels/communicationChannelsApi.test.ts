/** @jest-environment node */

import {
  CommunicationChannelsApiError,
  fetchCommunicationChannels,
  saveCommunicationChannel,
} from '@/settings/communication-channels/communicationChannelsApi';

jest.mock('@/apollo/utils/getIsCookieAuthActive', () => ({
  getIsCookieAuthActive: () => false,
}));

jest.mock('@/apollo/utils/getTokenPair', () => ({
  getTokenPair: () => ({
    accessOrWorkspaceAgnosticToken: { token: 'test-session' },
  }),
}));

jest.mock('~/config', () => ({
  REACT_APP_SERVER_BASE_URL: 'http://localhost',
}));

const base = 'http://localhost/auth/inconnect-communication-channels';
const channelId = '10000000-0000-4000-8000-000000000001';
const memberId = '10000000-0000-4000-8000-000000000002';
const draft = {
  name: 'Channel',
  description: null,
  isActive: false,
  teamIds: [],
  workspaceMemberIds: [memberId],
};
const existing = {
  ...draft,
  id: channelId,
  revision: '9007199254740993',
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Communication Channels Settings API', () => {
  it('loads the backend-authorized settings with the current token and a no-store request', async () => {
    const response = { channels: [existing], teams: [], members: [] };
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(response));
    const signal = new AbortController().signal;

    await expect(fetchCommunicationChannels(signal)).resolves.toEqual(response);
    expect(fetch).toHaveBeenCalledWith(
      base,
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal,
      }),
    );
    expect(
      (fetch.mock.calls[0][1]?.headers as Headers).get('Authorization'),
    ).toBe('Bearer test-session');
  });

  it('creates and updates only the channel configuration, preserving the decimal revision', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => Response.json({ id: channelId }));
    const signal = new AbortController().signal;

    await saveCommunicationChannel(draft, null, signal);
    await saveCommunicationChannel(draft, existing, signal);

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      base,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(draft),
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      `${base}/${channelId}`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ ...draft, revision: existing.revision }),
      }),
    );
  });

  it('retains a conflict code for the editor to display', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json({ code: 'STALE_CHANNEL' }, { status: 409 }),
      );

    const operation = saveCommunicationChannel(
      draft,
      existing,
      new AbortController().signal,
    );

    await expect(operation).rejects.toBeInstanceOf(
      CommunicationChannelsApiError,
    );
    await expect(operation).rejects.toMatchObject({
      status: 409,
      code: 'STALE_CHANNEL',
    });
  });
});
