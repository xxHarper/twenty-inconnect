import {
  leadCaptureApi,
  LeadCaptureRequestError,
} from '@/settings/lead-capture/leadCaptureApi';
import { useCallback, useEffect, useRef, useState } from 'react';

const SESSION_KEY = 'inconnectLeadCaptureOAuth';
const attemptKey = (state: string) => `${SESSION_KEY}:${state}`;
const OAUTH_TIMEOUT_MS = 300_000;

type OAuthMode = 'POPUP' | 'THIS_TAB';
type OAuthPhase =
  | 'IDLE'
  | 'STARTING'
  | 'WAITING'
  | 'BLOCKED'
  | 'COMPLETING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

type OAuthResult =
  | { state: string; kind: 'COMPLETING' }
  | { state: string; kind: 'CONNECTED'; accountId: string }
  | { state: string; kind: 'CANCELLED' }
  | { state: string; kind: 'FAILED'; code: string };

type OAuthAttempt = {
  popup: Window;
  state?: string;
  channel?: BroadcastChannel;
  timer?: number;
};

const hasExpectedState = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{20,1024}$/.test(value);

const parseResult = (
  value: unknown,
  state: string,
): OAuthResult | undefined => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('kind' in value) ||
    !('state' in value) ||
    value.state !== state
  )
    return undefined;
  switch (value.kind) {
    case 'COMPLETING':
    case 'CANCELLED':
      return { state, kind: value.kind };
    case 'CONNECTED':
      return 'accountId' in value &&
        typeof value.accountId === 'string' &&
        /^\d{1,32}$/.test(value.accountId)
        ? { state, kind: value.kind, accountId: value.accountId }
        : undefined;
    case 'FAILED':
      return 'code' in value &&
        typeof value.code === 'string' &&
        /^[A-Z_]{1,80}$/.test(value.code)
        ? { state, kind: value.kind, code: value.code }
        : undefined;
    default:
      return undefined;
  }
};

const readCallback = () => {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  const error = params.get('error');
  return code || error || state ? { code, state, error } : undefined;
};

const takePending = (state: string | null): OAuthMode | undefined => {
  const raw = window.sessionStorage.getItem(SESSION_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
  if (!raw || !hasExpectedState(state)) return undefined;
  try {
    const pending: unknown = JSON.parse(raw);
    if (
      typeof pending !== 'object' ||
      pending === null ||
      !('state' in pending) ||
      pending.state !== state ||
      !('mode' in pending)
    )
      return undefined;
    if (pending.mode === 'THIS_TAB') return pending.mode;
    if (
      pending.mode === 'POPUP' &&
      window.localStorage.getItem(attemptKey(state)) === 'pending'
    ) {
      return pending.mode;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const useLeadCaptureOAuth = ({
  onConnected,
  onError,
}: {
  onConnected: (accountId: string) => Promise<void>;
  onError: (error: unknown) => void;
}) => {
  const [phase, setPhase] = useState<OAuthPhase>('IDLE');
  const [callback] = useState(readCallback);
  const [isPopupCallback, setIsPopupCallback] = useState(false);
  const callbackHandled = useRef(false);
  const attempt = useRef<OAuthAttempt | undefined>(undefined);

  const clearAttempt = useCallback((current: OAuthAttempt) => {
    if (current.timer !== undefined) window.clearTimeout(current.timer);
    current.channel?.close();
    if (current.state)
      window.localStorage.removeItem(attemptKey(current.state));
    if (!current.popup.closed) current.popup.close();
    if (attempt.current === current) attempt.current = undefined;
  }, []);

  useEffect(
    () => () => {
      if (attempt.current) clearAttempt(attempt.current);
    },
    [clearAttempt],
  );

  useEffect(() => {
    if (!callback || callbackHandled.current) return;
    callbackHandled.current = true;
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname,
    );
    const mode = takePending(callback.state);
    if (!mode || !hasExpectedState(callback.state)) {
      setPhase('FAILED');
      onError(new LeadCaptureRequestError('OAUTH_INVALID_STATE'));
      return;
    }
    const state = callback.state;
    const channel =
      mode === 'POPUP' ? new BroadcastChannel(attemptKey(state)) : undefined;
    setIsPopupCallback(mode === 'POPUP');
    const publish = (message: OAuthResult) => channel?.postMessage(message);

    const finish = async () => {
      try {
        if (callback.error) {
          const cancelled = callback.error === 'access_denied';
          setPhase(cancelled ? 'CANCELLED' : 'FAILED');
          if (cancelled) {
            publish({ state, kind: 'CANCELLED' });
          } else {
            const code = 'OAUTH_PROVIDER_ERROR';
            publish({ state, kind: 'FAILED', code });
            onError(new LeadCaptureRequestError(code));
          }
          return;
        }
        if (!callback.code || callback.code.length > 4096) {
          throw new LeadCaptureRequestError('OAUTH_INVALID_STATE');
        }
        setPhase('COMPLETING');
        publish({ state, kind: 'COMPLETING' });
        const linked = await leadCaptureApi.complete(callback.code, state);
        setPhase('COMPLETED');
        if (mode === 'POPUP') {
          publish({ state, kind: 'CONNECTED', accountId: linked.accountId });
          window.setTimeout(() => window.close(), 100);
        } else {
          await onConnected(linked.accountId);
        }
      } catch (error) {
        const code =
          error instanceof LeadCaptureRequestError
            ? error.code
            : 'OAUTH_CONNECTION_FAILED';
        setPhase('FAILED');
        publish({ state, kind: 'FAILED', code });
        onError(new LeadCaptureRequestError(code));
      } finally {
        channel?.close();
        if (mode === 'POPUP') window.localStorage.removeItem(attemptKey(state));
      }
    };
    void finish();
  }, [callback, onConnected, onError]);

  const start = async (mode: OAuthMode, popup?: Window) => {
    let current: OAuthAttempt | undefined;
    try {
      setPhase('STARTING');
      if (mode === 'POPUP' && popup) {
        current = { popup };
        attempt.current = current;
      }
      const { url } = await leadCaptureApi.start();
      const destination = new URL(url);
      const state = destination.searchParams.get('state');
      if (
        destination.origin !== 'https://www.facebook.com' ||
        !/^\/v\d{1,2}\.0\/dialog\/oauth$/.test(destination.pathname) ||
        !hasExpectedState(state)
      ) {
        throw new LeadCaptureRequestError('OAUTH_INVALID_STATE');
      }
      const pending = JSON.stringify({ state, mode });
      if (mode === 'THIS_TAB') {
        window.sessionStorage.setItem(SESSION_KEY, pending);
        window.location.assign(destination.href);
        return;
      }
      if (!current || current !== attempt.current || !popup || popup.closed) {
        if (current) clearAttempt(current);
        setPhase('CANCELLED');
        return;
      }
      current.state = state;
      window.localStorage.setItem(attemptKey(state), 'pending');
      popup.sessionStorage.setItem(SESSION_KEY, pending);
      // The provider has no access to the CRM opener. Results use the same-origin channel.
      popup.opener = null;
      const channel = new BroadcastChannel(attemptKey(state));
      current.channel = channel;
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (
          !current ||
          event.origin !== window.location.origin ||
          current !== attempt.current
        )
          return;
        const result = parseResult(event.data, state);
        if (!result) return;
        if (result.kind === 'COMPLETING') {
          setPhase('COMPLETING');
          return;
        }
        clearAttempt(current);
        if (result.kind === 'CONNECTED') {
          setPhase('COMPLETED');
          void onConnected(result.accountId);
        } else if (result.kind === 'CANCELLED') {
          setPhase('CANCELLED');
        } else {
          setPhase('FAILED');
          onError(new LeadCaptureRequestError(result.code));
        }
      };
      current.timer = window.setTimeout(() => {
        if (!current || current !== attempt.current) return;
        clearAttempt(current);
        setPhase('FAILED');
        onError(new LeadCaptureRequestError('OAUTH_CONNECTION_TIMEOUT'));
      }, OAUTH_TIMEOUT_MS);
      setPhase('WAITING');
      popup.location.replace(destination.href);
    } catch (error) {
      if (current) clearAttempt(current);
      setPhase('FAILED');
      onError(error);
    }
  };

  const connect = () => {
    if (attempt.current) return;
    if (typeof BroadcastChannel === 'undefined') {
      setPhase('BLOCKED');
      return;
    }
    const popup = window.open(
      'about:blank',
      '_blank',
      'popup,width=720,height=780',
    );
    if (!popup) {
      setPhase('BLOCKED');
      return;
    }
    void start('POPUP', popup);
  };

  return {
    phase,
    isPopupCallback,
    pending: ['STARTING', 'WAITING', 'COMPLETING'].includes(phase),
    connect,
    continueInThisTab: () => void start('THIS_TAB'),
    cancel: () => {
      if (attempt.current) clearAttempt(attempt.current);
      setPhase('CANCELLED');
    },
  };
};
