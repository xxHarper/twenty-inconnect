import { useLazyQuery } from '@apollo/client/react';
import { useEffect, useState } from 'react';

import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { METADATA_OPERATION_BROWSER_EVENT_NAME } from '@/browser-event/constants/MetadataOperationBrowserEventName';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { getInconnectMessagingErrorDetails } from '@/inconnect-messaging/utils/getInconnectMessagingErrorDetails';
import {
  InconnectMessagingConversationContextDocument,
  type InconnectMessagingConversationContextQuery,
} from '~/generated-metadata/graphql';

export type InconnectMessagingConversationContext = NonNullable<
  InconnectMessagingConversationContextQuery['inconnectMessagingConversationContext']
>;

type InconnectMessagingConversationContextRequestState = {
  conversationId: string | null;
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  context: InconnectMessagingConversationContext | null;
};

type StoredInconnectMessagingConversationContextRequestState =
  InconnectMessagingConversationContextRequestState & {
    refreshNonce: number;
    authorityNonce: number;
    session: string;
    permissions: ReturnType<typeof useAuthority>['permissions'];
  };

type UseInconnectMessagingConversationContextProps = {
  conversationId: string | null;
  refreshNonce: number;
  onUnavailable: () => void;
};

const UNAVAILABLE_ERROR_CODES = new Set([
  'NOT_FOUND',
  'FORBIDDEN',
  'UNAUTHENTICATED',
]);

const useAuthority = () => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);

  return {
    session: JSON.stringify([currentWorkspace?.id, currentWorkspaceMember?.id]),
    permissions: currentUserWorkspace,
  };
};

export const useInconnectMessagingConversationContext = ({
  conversationId,
  refreshNonce,
  onUnavailable,
}: UseInconnectMessagingConversationContextProps): InconnectMessagingConversationContextRequestState => {
  const { session, permissions } = useAuthority();
  const [authorityNonce, setAuthorityNonce] = useState(0);
  const [requestContext] = useLazyQuery(
    InconnectMessagingConversationContextDocument,
    {
      fetchPolicy: 'no-cache',
    },
  );
  const [requestState, setRequestState] =
    useState<StoredInconnectMessagingConversationContextRequestState>({
      conversationId: null,
      refreshNonce: -1,
      authorityNonce: -1,
      session,
      permissions,
      status: 'idle',
      context: null,
    });

  useEffect(() => {
    const requestController = new AbortController();
    const authority = { refreshNonce, authorityNonce, session, permissions };

    if (conversationId === null) {
      setRequestState({
        conversationId: null,
        ...authority,
        status: 'idle',
        context: null,
      });

      return;
    }

    setRequestState({
      conversationId,
      ...authority,
      status: 'loading',
      context: null,
    });

    void requestContext({
      variables: { conversationId },
      context: {
        queryDeduplication: false,
        fetchOptions: { signal: requestController.signal, cache: 'no-store' },
      },
    })
      .then((result) => {
        if (requestController.signal.aborted) {
          return;
        }

        if (result.error) {
          const { code } = getInconnectMessagingErrorDetails(result.error);

          setRequestState({
            conversationId,
            ...authority,
            status: UNAVAILABLE_ERROR_CODES.has(code ?? '')
              ? 'unavailable'
              : 'error',
            context: null,
          });

          if (UNAVAILABLE_ERROR_CODES.has(code ?? '')) {
            onUnavailable();
          }

          return;
        }

        const context = result.data?.inconnectMessagingConversationContext;

        if (context == null) {
          setRequestState({
            conversationId,
            ...authority,
            status: 'unavailable',
            context: null,
          });
          onUnavailable();

          return;
        }

        setRequestState({
          conversationId,
          ...authority,
          status: 'ready',
          context,
        });
      })
      .catch((error: unknown) => {
        if (requestController.signal.aborted) {
          return;
        }

        const { code } = getInconnectMessagingErrorDetails(error);
        const isUnavailable = UNAVAILABLE_ERROR_CODES.has(code ?? '');

        setRequestState({
          conversationId,
          ...authority,
          status: isUnavailable ? 'unavailable' : 'error',
          context: null,
        });

        if (isUnavailable) {
          onUnavailable();
        }
      });

    const invalidate = () => {
      requestController.abort();
      setAuthorityNonce((current) => current + 1);
    };
    window.addEventListener(METADATA_OPERATION_BROWSER_EVENT_NAME, invalidate);
    window.addEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, invalidate);

    return () => {
      requestController.abort();
      window.removeEventListener(
        METADATA_OPERATION_BROWSER_EVENT_NAME,
        invalidate,
      );
      window.removeEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, invalidate);
    };
  }, [
    authorityNonce,
    conversationId,
    onUnavailable,
    permissions,
    refreshNonce,
    requestContext,
    session,
  ]);

  if (conversationId === null) {
    return { conversationId: null, status: 'idle', context: null };
  }

  if (
    requestState.conversationId !== conversationId ||
    requestState.refreshNonce !== refreshNonce ||
    requestState.authorityNonce !== authorityNonce ||
    requestState.session !== session ||
    requestState.permissions !== permissions
  ) {
    return { conversationId, status: 'loading', context: null };
  }

  return {
    conversationId: requestState.conversationId,
    status: requestState.status,
    context: requestState.context,
  };
};
