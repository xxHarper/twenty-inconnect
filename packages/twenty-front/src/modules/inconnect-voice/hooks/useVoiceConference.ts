import {
  getVoiceConference,
  sendVoiceConferenceCommand,
  type VoiceConferenceCommand,
  type VoiceConferenceState,
  VoiceApiError,
} from '@/inconnect-voice/utils/voiceApi';
import { atom, useStore } from 'jotai';
import { useEffect, useState } from 'react';

export const useVoiceConference = (
  callId: string | null,
  busy: boolean,
  participant?: string,
) => {
  const key = callId && `${callId}:${participant ?? ''}`;
  const [response, setResponse] = useState<{
    key: string;
    state: VoiceConferenceState;
  }>();
  const [request, setRequest] = useState<{
    key: string;
    pending: boolean;
    error: boolean;
  }>();
  const [controller] = useState(() => atom<AbortController | null>(null));
  const store = useStore();
  const state = response?.key === key ? response.state : undefined;

  useEffect(() => {
    if (!callId || !key || !busy) return;
    const abort = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const conference = await getVoiceConference(
          callId,
          AbortSignal.any([abort.signal, AbortSignal.timeout(8_000)]),
        );
        if (abort.signal.aborted) return;
        if (conference) {
          setResponse((previous) =>
            previous?.key === key &&
            previous.state.observedAt > conference.observedAt
              ? previous
              : { key, state: conference },
          );
          if (conference.ended) return;
        }
      } catch (error) {
        if (
          abort.signal.aborted ||
          (error instanceof VoiceApiError &&
            [401, 403, 404].includes(error.status))
        )
          return;
      }
      timer = window.setTimeout(() => void refresh(), 2_000);
    };
    void refresh();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
      store.get(controller)?.abort();
      store.set(controller, null);
    };
  }, [busy, callId, controller, key, store]);

  const send = async (command: VoiceConferenceCommand) => {
    if (!callId || !key || !busy || store.get(controller)) return false;
    const abort = new AbortController();
    store.set(controller, abort);
    setRequest({ key, pending: true, error: false });
    try {
      const confirmed = await sendVoiceConferenceCommand(
        callId,
        command,
        AbortSignal.any([abort.signal, AbortSignal.timeout(12_000)]),
      );
      if (abort.signal.aborted) return false;
      setResponse((previous) =>
        previous?.key === key &&
        previous.state.observedAt > confirmed.observedAt
          ? previous
          : { key, state: confirmed },
      );
      setRequest({ key, pending: false, error: false });
      return true;
    } catch {
      if (!abort.signal.aborted)
        setRequest({ key, pending: false, error: true });
      return false;
    } finally {
      if (store.get(controller) === abort) store.set(controller, null);
    }
  };

  return {
    state,
    send,
    pending: request?.key === key && request.pending,
    error: request?.key === key && request.error,
  };
};
