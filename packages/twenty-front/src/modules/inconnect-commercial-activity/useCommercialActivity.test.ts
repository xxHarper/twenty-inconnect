import {
  CommercialActivityApiError,
  getCommercialActivity,
} from '@/inconnect-commercial-activity/commercialActivityApi';
import { useCommercialActivity } from '@/inconnect-commercial-activity/useCommercialActivity';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { act, renderHook } from '@testing-library/react';
import { z } from 'zod';

jest.mock('@/inconnect-commercial-activity/commercialActivityApi', () => ({
  CommercialActivityApiError: class extends Error {
    constructor(readonly status: number) {
      super();
    }
  },
  getCommercialActivity: jest.fn(),
}));

const schema = z.number();

describe('Commercial Activity refresh', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    jest.mocked(getCommercialActivity).mockResolvedValue(3);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('refreshes on open, visible polling, manual request and SSE reconnect', async () => {
    const { result, rerender } = renderHook(
      ({ revision }) =>
        useCommercialActivity('object/record', schema, revision),
      { initialProps: { revision: 0 } },
    );

    await act(async () => {});
    expect(result.current).toEqual({ state: 'available', data: 3 });

    await act(async () => jest.advanceTimersByTime(30_000));
    rerender({ revision: 1 });
    await act(async () => {});

    await act(async () =>
      window.dispatchEvent(new Event(SSE_CLIENT_RECONNECTED_EVENT_NAME)),
    );
    expect(getCommercialActivity).toHaveBeenCalledTimes(4);
  });

  it('discards figures when a refreshed request is denied', async () => {
    const { result, rerender } = renderHook(
      ({ revision }) =>
        useCommercialActivity('object/record', schema, revision),
      { initialProps: { revision: 0 } },
    );
    await act(async () => {});
    expect(result.current.state).toBe('available');

    jest
      .mocked(getCommercialActivity)
      .mockRejectedValue(new CommercialActivityApiError(403));
    rerender({ revision: 1 });
    await act(async () => {});
    expect(result.current).toEqual({ state: 'denied' });
  });
});
