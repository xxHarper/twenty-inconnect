import {
  CommercialActivityApiError,
  getCommercialActivity,
} from '@/inconnect-commercial-activity/commercialActivityApi';
import { subscribeToVoiceHistoryVisibility } from '@/inconnect-voice/utils/subscribeToVoiceHistoryVisibility';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { useEffect, useState } from 'react';
import { type z } from 'zod';

const REFRESH_INTERVAL_MS = 30_000;

type ActivityResult<Data> =
  | { state: 'loading' | 'denied' | 'error' }
  | { state: 'available'; data: Data };

export const useCommercialActivity = <Data>(
  path: string,
  schema: z.ZodType<Data>,
  revision: number,
): ActivityResult<Data> => {
  const [result, setResult] = useState<{
    path: string;
    response: ActivityResult<Data>;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    const load = async () => {
      if (pending || controller.signal.aborted || document.hidden) return;
      pending = true;

      try {
        const data = await getCommercialActivity(
          path,
          schema,
          AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
        );

        if (!controller.signal.aborted) {
          setResult({ path, response: { state: 'available', data } });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const denied =
            error instanceof CommercialActivityApiError &&
            [401, 403, 404].includes(error.status);
          setResult({ path, response: { state: denied ? 'denied' : 'error' } });
        }
      } finally {
        pending = false;
      }
    };

    const refresh = () => void load();
    const unsubscribe = subscribeToVoiceHistoryVisibility(refresh);
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener('online', refresh);
    window.addEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, refresh);
    refresh();

    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('online', refresh);
      window.removeEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, refresh);
      unsubscribe();
    };
  }, [path, revision, schema]);

  return result?.path === path ? result.response : { state: 'loading' };
};
