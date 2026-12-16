import { useLingui } from '@lingui/react/macro';
import { useMutation } from '@apollo/client/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getInconnectMessagingErrorDetails } from '@/inconnect-messaging/utils/getInconnectMessagingErrorDetails';
import {
  type InconnectMessagingConversationWorkState,
  MarkInconnectMessagingConversationReadDocument,
  MarkInconnectMessagingConversationUnreadDocument,
  SetInconnectMessagingConversationFavoriteDocument,
  SetInconnectMessagingConversationPendingDocument,
} from '~/generated-metadata/graphql';

export type InconnectMessagingWorkStateGate = {
  pending: boolean;
  acquire: () => (() => void) | undefined;
};

type UseInconnectMessagingConversationWorkStateParams = {
  conversationId: string;
  isFavorite: boolean;
  isPending: boolean;
  isUnread: boolean;
  messagesReady: boolean;
  canAutoRead?: () => boolean;
  readThroughMessageId: string | null;
  refetchConversation: () => Promise<unknown>;
  updateWorkState: (result: InconnectMessagingConversationWorkState) => void;
  onUnavailable: () => void;
  gate?: InconnectMessagingWorkStateGate;
  onWorkStateChanged: (
    refreshDetail?: boolean,
    unreadChanged?: boolean,
  ) => void;
};

export const useInconnectMessagingConversationWorkState = ({
  conversationId,
  isFavorite,
  isPending,
  isUnread,
  messagesReady,
  canAutoRead,
  readThroughMessageId,
  refetchConversation,
  updateWorkState,
  onUnavailable,
  gate,
  onWorkStateChanged,
}: UseInconnectMessagingConversationWorkStateParams) => {
  const { t } = useLingui();
  const [isLocalMutationPending, setIsLocalMutationPending] = useState(false);
  const isMutationPending = isLocalMutationPending || gate?.pending === true;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [visibilityState, setVisibilityState] = useState(
    document.visibilityState,
  );
  const [manualUnreadSuppressed, setManualUnreadSuppressed] = useState(false);
  const [autoReadTarget, setAutoReadTarget] = useState<string | null>(null);
  // This lock also prevents a second action in the same render before the
  // disabled state is committed. Each effect setup owns a fresh lifecycle.
  // oxlint-disable-next-line twenty/no-state-useref
  const lifecycleRef = useRef<{ busy: boolean } | null>(null);
  const [setFavorite] = useMutation(
    SetInconnectMessagingConversationFavoriteDocument,
  );
  const [setPending] = useMutation(
    SetInconnectMessagingConversationPendingDocument,
  );
  const [markRead] = useMutation(
    MarkInconnectMessagingConversationReadDocument,
  );
  const [markUnread] = useMutation(
    MarkInconnectMessagingConversationUnreadDocument,
  );

  useEffect(() => {
    lifecycleRef.current = { busy: false };
    return () => {
      lifecycleRef.current = null;
    };
  }, [conversationId]);

  useEffect(() => {
    const handleVisibilityChange = () =>
      setVisibilityState(document.visibilityState);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const runAction = useCallback(
    async (
      mutation: () => Promise<
        InconnectMessagingConversationWorkState | undefined
      >,
      {
        onStart,
        onError,
        unreadChanged,
      }: {
        onStart?: () => void;
        onError?: () => void;
        unreadChanged?: boolean;
      } = {},
    ) => {
      const lifecycle = lifecycleRef.current;
      if (!lifecycle || lifecycle.busy) return;

      const release = gate?.acquire();
      if (gate && !release) return;

      lifecycle.busy = true;
      setIsLocalMutationPending(true);
      setErrorMessage(null);
      onStart?.();

      try {
        const result = await mutation();
        if (result?.conversationId !== conversationId) {
          throw new Error('Missing authorized conversation work state');
        }
        if (lifecycleRef.current !== lifecycle) {
          // The selected detail belongs to another lifecycle, but a committed
          // personal change can still affect the authorized inbox filters.
          onWorkStateChanged(true, unreadChanged);
          return;
        }
        updateWorkState(result);
        onWorkStateChanged(undefined, unreadChanged);
        void refetchConversation().catch(() => undefined);
      } catch (error) {
        if (lifecycleRef.current !== lifecycle) return;
        onError?.();
        const { code } = getInconnectMessagingErrorDetails(error);
        if (
          ['NOT_FOUND', 'FORBIDDEN', 'UNAUTHENTICATED'].includes(code ?? '')
        ) {
          onUnavailable();
        } else {
          setErrorMessage(t`Could not update conversation. Try again.`);
        }
      } finally {
        release?.();
        if (lifecycleRef.current === lifecycle) {
          lifecycle.busy = false;
          setIsLocalMutationPending(false);
        }
      }
    },
    [
      conversationId,
      gate,
      onUnavailable,
      onWorkStateChanged,
      refetchConversation,
      t,
      updateWorkState,
    ],
  );

  const toggleFavorite = () => {
    void runAction(async () => {
      const { data } = await setFavorite({
        variables: { conversationId, favorite: !isFavorite },
      });
      return data?.setInconnectMessagingConversationFavorite;
    });
  };

  const togglePending = () => {
    void runAction(async () => {
      const { data } = await setPending({
        variables: { conversationId, pending: !isPending },
      });
      return data?.setInconnectMessagingConversationPending;
    });
  };

  const markConversationUnread = () => {
    void runAction(
      async () => {
        const { data } = await markUnread({ variables: { conversationId } });
        return data?.markInconnectMessagingConversationUnread;
      },
      {
        unreadChanged: true,
        onStart: () => setManualUnreadSuppressed(true),
        onError: () => setManualUnreadSuppressed(manualUnreadSuppressed),
      },
    );
  };

  const markConversationRead = () => {
    void runAction(
      async () => {
        const { data } = await markRead({ variables: { conversationId } });
        return data?.markInconnectMessagingConversationRead;
      },
      {
        unreadChanged: true,
        onStart: () => setManualUnreadSuppressed(false),
        onError: () => setManualUnreadSuppressed(manualUnreadSuppressed),
      },
    );
  };

  useEffect(() => {
    if (
      visibilityState !== 'visible' ||
      !messagesReady ||
      !isUnread ||
      isMutationPending ||
      manualUnreadSuppressed ||
      readThroughMessageId === null ||
      autoReadTarget === readThroughMessageId
    ) {
      return;
    }

    // Wait until effect setup has settled so StrictMode replay cannot submit
    // the same automatic read twice.
    let isCurrent = true;
    queueMicrotask(() => {
      if (
        !isCurrent ||
        document.visibilityState !== 'visible' ||
        canAutoRead?.() === false
      )
        return;
      void runAction(
        async () => {
          const { data } = await markRead({
            variables: {
              conversationId,
              throughMessageId: readThroughMessageId,
            },
          });
          return data?.markInconnectMessagingConversationRead;
        },
        {
          unreadChanged: true,
          onStart: () => setAutoReadTarget(readThroughMessageId),
        },
      );
    });

    return () => {
      isCurrent = false;
    };
  }, [
    autoReadTarget,
    canAutoRead,
    conversationId,
    isMutationPending,
    isUnread,
    manualUnreadSuppressed,
    markRead,
    messagesReady,
    readThroughMessageId,
    runAction,
    visibilityState,
  ]);

  return {
    errorMessage,
    isMutationPending,
    markConversationRead,
    markConversationUnread,
    toggleFavorite,
    togglePending,
  };
};
