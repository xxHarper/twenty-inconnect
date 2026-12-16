import { type ApolloClient, gql } from '@apollo/client';
import { ServerError } from '@apollo/client/errors';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { getInconnectMessagingErrorDetails } from '@/inconnect-messaging/utils/getInconnectMessagingErrorDetails';

const unreadConversationQuery = gql`
  query InconnectMessagingUnreadIndicator {
    inconnectMessagingConversations(workState: UNREAD, paging: { first: 1 }) {
      edges {
        __typename
      }
    }
  }
`;

type UnreadConversationResult = {
  inconnectMessagingConversations: { edges: { __typename: string }[] };
};

const isAccessDenied = (error: unknown) => {
  const { code } = getInconnectMessagingErrorDetails(error);

  return (
    code === 'FORBIDDEN' ||
    code === 'UNAUTHENTICATED' ||
    (ServerError.is(error) && [401, 403].includes(error.statusCode))
  );
};

export const useMessagingUnreadIndicator = (
  client: ApolloClient,
  authorityRevision?: string,
) => {
  const [snapshot, setSnapshot] = useState<{
    authorityRevision: string | undefined;
    unread: boolean;
  }>();
  // Each session/authority lifecycle owns its requests and queued invalidations.
  // oxlint-disable-next-line twenty/no-state-useref
  const refreshRef = useRef<(() => void) | null>(null);
  const invalidateUnread = useCallback(() => refreshRef.current?.(), []);

  useLayoutEffect(() => {
    const lifecycle = new AbortController();
    let generation = 0;
    let running = false;
    let timer: number | undefined;

    const schedule = () => {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void refresh();
      }, 150);
    };

    const refresh = async () => {
      if (running || lifecycle.signal.aborted) return;

      running = true;
      const requestedGeneration = generation;
      const isCurrent = () =>
        !lifecycle.signal.aborted && requestedGeneration === generation;

      try {
        const { data } = await client.query<UnreadConversationResult>({
          query: unreadConversationQuery,
          fetchPolicy: 'no-cache',
          context: {
            queryDeduplication: false,
            fetchOptions: {
              signal: AbortSignal.any([
                lifecycle.signal,
                AbortSignal.timeout(10_000),
              ]),
            },
          },
        });
        const edges = data?.inconnectMessagingConversations?.edges;

        if (isCurrent() && Array.isArray(edges)) {
          setSnapshot({ authorityRevision, unread: edges.length > 0 });
        }
      } catch (error) {
        if (isCurrent() && isAccessDenied(error)) setSnapshot(undefined);
      } finally {
        running = false;
        if (!lifecycle.signal.aborted && requestedGeneration !== generation) {
          schedule();
        }
      }
    };

    const invalidate = () => {
      generation += 1;
      if (!running) schedule();
    };
    const handleFocus = () => {
      if (document.visibilityState === 'visible') invalidate();
    };

    refreshRef.current = invalidate;
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    setSnapshot(undefined);
    void refresh();

    return () => {
      lifecycle.abort();
      refreshRef.current = null;
      window.clearTimeout(timer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [client, authorityRevision]);

  return {
    hasUnread:
      snapshot !== undefined &&
      snapshot.authorityRevision === authorityRevision &&
      snapshot.unread,
    invalidateUnread,
  };
};
