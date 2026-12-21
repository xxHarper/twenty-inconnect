import { act, renderHook, waitFor } from '@testing-library/react';

import { leadCaptureApi } from '@/settings/lead-capture/leadCaptureApi';
import { useLeadCaptureOAuth } from '@/settings/lead-capture/useLeadCaptureOAuth';

jest.mock('@/settings/lead-capture/leadCaptureApi', () => ({
  leadCaptureApi: {
    start: jest.fn(),
    complete: jest.fn(),
  },
  LeadCaptureRequestError: class extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

const state = 's'.repeat(48);
const key = 'inconnectLeadCaptureOAuth';
const oauthUrl = `https://www.facebook.com/v26.0/dialog/oauth?state=${state}`;

class TestChannel {
  static instances: TestChannel[] = [];
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  postMessage = jest.fn();
  close = jest.fn();

  constructor(readonly name: string) {
    TestChannel.instances.push(this);
  }
}

describe('Lead Capture OAuth', () => {
  const onConnected = jest.fn<Promise<void>, [string]>();
  const onError = jest.fn();
  const originalChannel = globalThis.BroadcastChannel;

  beforeEach(() => {
    jest.clearAllMocks();
    TestChannel.instances = [];
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: TestChannel,
    });
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState({}, '', '/settings/integrations/lead-capture');
    jest.mocked(leadCaptureApi.start).mockResolvedValue({ url: oauthUrl });
    jest.mocked(leadCaptureApi.complete).mockResolvedValue({ accountId: '42' });
    onConnected.mockResolvedValue(undefined);
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: originalChannel,
    });
    jest.restoreAllMocks();
  });

  it('opens synchronously, rejects mismatched messages and refreshes after confirmed linkage', async () => {
    const popup = {
      closed: false,
      sessionStorage: { setItem: jest.fn() },
      location: { replace: jest.fn() },
      close: jest.fn(),
    };
    const open = jest
      .spyOn(window, 'open')
      .mockReturnValue(popup as unknown as Window);
    const { result } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );

    act(() => result.current.connect());
    expect(open).toHaveBeenCalledWith(
      'about:blank',
      '_blank',
      expect.any(String),
    );
    await waitFor(() => expect(result.current.phase).toBe('WAITING'));
    expect(popup.location.replace).toHaveBeenCalledWith(oauthUrl);
    const channel = TestChannel.instances[0];
    const emit = (origin: string, messageState: string) =>
      act(() =>
        channel.onmessage?.(
          new MessageEvent('message', {
            origin,
            data: { state: messageState, kind: 'CONNECTED', accountId: '42' },
          }),
        ),
      );
    emit('https://unexpected.example', state);
    emit(window.location.origin, 'different-state');
    expect(onConnected).not.toHaveBeenCalled();
    emit(window.location.origin, state);
    expect(onConnected).toHaveBeenCalledWith('42');
    expect(result.current.phase).toBe('COMPLETED');
    expect(popup.close).toHaveBeenCalled();
  });

  it('offers the explicit same-tab fallback if pop-ups are blocked', () => {
    jest.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );

    act(() => result.current.connect());
    expect(result.current.phase).toBe('BLOCKED');
    expect(leadCaptureApi.start).not.toHaveBeenCalled();
  });

  it('completes the valid same-tab callback once and immediately removes the code from the URL', async () => {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ state, mode: 'THIS_TAB' }),
    );
    window.history.replaceState(
      {},
      '',
      `/settings/integrations/lead-capture?code=synthetic-code&state=${state}`,
    );
    const { result, rerender } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );

    await waitFor(() => expect(result.current.phase).toBe('COMPLETED'));
    rerender();
    expect(leadCaptureApi.complete).toHaveBeenCalledTimes(1);
    expect(leadCaptureApi.complete).toHaveBeenCalledWith(
      'synthetic-code',
      state,
    );
    expect(window.location.search).toBe('');
    expect(onConnected).toHaveBeenCalledWith('42');
  });

  it('automatically completes a correlated popup and sends only its outcome', async () => {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ state, mode: 'POPUP' }),
    );
    window.localStorage.setItem(`${key}:${state}`, 'pending');
    window.history.replaceState(
      {},
      '',
      `/settings/integrations/lead-capture?code=synthetic-code&state=${state}`,
    );
    const close = jest.spyOn(window, 'close').mockImplementation(() => {});
    const { result } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );

    await waitFor(() => expect(result.current.phase).toBe('COMPLETED'));
    const channel = TestChannel.instances[0];
    expect(channel.postMessage.mock.calls).toEqual([
      [{ state, kind: 'COMPLETING' }],
      [{ state, kind: 'CONNECTED', accountId: '42' }],
    ]);
    expect(window.location.search).toBe('');
    expect(onConnected).not.toHaveBeenCalled();
    await waitFor(() => expect(close).toHaveBeenCalled());
  });

  it('does not exchange an unsolicited OAuth callback', async () => {
    window.history.replaceState(
      {},
      '',
      `/settings/integrations/lead-capture?code=synthetic-code&state=${state}`,
    );
    const { result } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );
    await waitFor(() => expect(result.current.phase).toBe('FAILED'));
    expect(leadCaptureApi.complete).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('reports a provider cancellation without calling the exchange endpoint', async () => {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ state, mode: 'THIS_TAB' }),
    );
    window.history.replaceState(
      {},
      '',
      `/settings/integrations/lead-capture?error=access_denied&state=${state}`,
    );
    const { result } = renderHook(() =>
      useLeadCaptureOAuth({ onConnected, onError }),
    );
    await waitFor(() => expect(result.current.phase).toBe('CANCELLED'));
    expect(leadCaptureApi.complete).not.toHaveBeenCalled();
  });
});
