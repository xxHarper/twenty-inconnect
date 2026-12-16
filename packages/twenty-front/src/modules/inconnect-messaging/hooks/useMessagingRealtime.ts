import { print } from 'graphql';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useListenToBrowserEvent } from '@/browser-event/hooks/useListenToBrowserEvent';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { sseClientState } from '@/sse-db-event/states/sseClientState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import {
  OnInconnectMessagingEventDocument,
  type OnInconnectMessagingEventSubscription,
} from '~/generated-metadata/graphql';

type RealtimeEvent =
  | { type: 'reconnected' }
  | {
      type: 'hint';
      hint: NonNullable<
        OnInconnectMessagingEventSubscription['onInconnectMessagingEvent']
      >;
    };

export type MessagingRealtime = {
  unavailable: boolean;
  listen: (listener: (event: RealtimeEvent) => void) => () => void;
};

export const useMessagingRealtime = (
  enabled: boolean,
  invalidateUnread?: () => void,
): MessagingRealtime => {
  const sseClient = useAtomStateValue(sseClientState);
  const [subscriptionError, setSubscriptionError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The visible inbox can attach or detach without reconnecting the transport.
  // oxlint-disable-next-line twenty/no-state-useref
  const inboxListener = useRef<((event: RealtimeEvent) => void) | null>(null);

  const listen = useCallback<MessagingRealtime['listen']>((listener) => {
    inboxListener.current = listener;
    return () => {
      inboxListener.current = null;
    };
  }, []);

  useEffect(() => {
    if (!enabled || !sseClient) return;

    let disposed = false;
    const markUnavailable = () => {
      if (disposed) return;
      setSubscriptionError(true);
      invalidateUnread?.();
    };

    setSubscriptionError(false);
    const dispose = sseClient.subscribe<OnInconnectMessagingEventSubscription>(
      { query: print(OnInconnectMessagingEventDocument) },
      {
        next: ({ data, errors }) => {
          if (disposed) return;
          if (errors?.length) {
            markUnavailable();
            return;
          }
          const hint = data?.onInconnectMessagingEvent;
          if (!hint) return;

          if (
            hint.eventType === 'MESSAGE_CREATED' ||
            hint.eventType === 'CONVERSATION_UPDATED'
          ) {
            invalidateUnread?.();
          }
          inboxListener.current?.({ type: 'hint', hint });
        },
        error: markUnavailable,
        complete: markUnavailable,
      },
    );

    return () => {
      disposed = true;
      dispose();
    };
  }, [attempt, enabled, invalidateUnread, sseClient]);

  const handleReconnect = useCallback(() => {
    if (!enabled) return;
    if (subscriptionError) setAttempt((current) => current + 1);
    invalidateUnread?.();
    inboxListener.current?.({ type: 'reconnected' });
  }, [enabled, invalidateUnread, subscriptionError]);

  useListenToBrowserEvent({
    eventName: SSE_CLIENT_RECONNECTED_EVENT_NAME,
    onBrowserEvent: handleReconnect,
  });

  return { unavailable: !sseClient || subscriptionError, listen };
};
