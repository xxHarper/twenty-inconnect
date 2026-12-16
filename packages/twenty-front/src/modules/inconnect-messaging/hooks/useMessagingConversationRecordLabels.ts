import { useEffect, useState } from 'react';
import { useApolloClient } from '@apollo/client/react';

import {
  type CurrentUserWorkspace,
  currentUserWorkspaceState,
} from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { METADATA_OPERATION_BROWSER_EVENT_NAME } from '@/browser-event/constants/MetadataOperationBrowserEventName';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { InconnectMessagingConversationRecordLabelsDocument } from '~/generated-metadata/messaging-conversation-labels';

const BATCH_SIZE = 100;
const LABEL_FRESHNESS_MS = 20_000;
const EMPTY_RECORD_LABELS: ReadonlyMap<string, string> = new Map();

type InboxPage = {
  edges: readonly { node: { id: string; isLinked: boolean } }[];
};

type LabelSnapshot = {
  page: InboxPage;
  sessionKey: string;
  permissions: CurrentUserWorkspace;
  expiresAt: number;
  labels: ReadonlyMap<string, string>;
};

export const useMessagingConversationRecordLabels = (
  page: InboxPage | undefined,
  enabled: boolean,
) => {
  const client = useApolloClient();
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);
  const workspaceId = currentWorkspace?.id;
  const workspaceMemberId = currentWorkspaceMember?.id;
  const sessionKey = JSON.stringify([workspaceId, workspaceMemberId]);
  const [snapshot, setSnapshot] = useState<LabelSnapshot>();

  useEffect(() => {
    if (
      !enabled ||
      !page ||
      !workspaceId ||
      !workspaceMemberId ||
      !currentUserWorkspace
    ) {
      setSnapshot(undefined);
      return;
    }

    const ids = [
      ...new Set(
        page.edges.flatMap(({ node }) => (node.isLinked ? [node.id] : [])),
      ),
    ];
    if (ids.length === 0) return;

    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => {
      request?.abort();
      clearTimeout(timer);
      setSnapshot(undefined);
    };
    const refresh = () => {
      invalidate();
      if (document.hidden || !document.hasFocus()) return;

      const controller = new AbortController();
      const expiresAt = Date.now() + LABEL_FRESHNESS_MS;
      request = controller;
      // Expire the displayed labels even when a CRM ownership change produces
      // no event for an Inbox that no longer has access to the record.
      timer = setTimeout(refresh, LABEL_FRESHNESS_MS);
      const fetchLabels = async () => {
        const labels = new Map<string, string>();
        for (let start = 0; start < ids.length; start += BATCH_SIZE) {
          const conversationIds = ids.slice(start, start + BATCH_SIZE);
          const result = await client.query({
            query: InconnectMessagingConversationRecordLabelsDocument,
            variables: { conversationIds },
            fetchPolicy: 'no-cache',
            context: {
              queryDeduplication: false,
              fetchOptions: { signal: controller.signal, cache: 'no-store' },
            },
          });
          if (controller.signal.aborted || Date.now() >= expiresAt) return;

          for (const { conversationId, recordLabel } of result.data
            ?.inconnectMessagingConversationRecordLabels ?? []) {
            if (conversationIds.includes(conversationId)) {
              labels.set(conversationId, recordLabel);
            }
          }
        }

        setSnapshot({
          page,
          sessionKey,
          permissions: currentUserWorkspace,
          expiresAt,
          labels,
        });
      };

      void fetchLabels().catch(() => undefined);
    };

    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('blur', invalidate);
    window.addEventListener(METADATA_OPERATION_BROWSER_EVENT_NAME, refresh);
    window.addEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      request?.abort();
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('blur', invalidate);
      window.removeEventListener(
        METADATA_OPERATION_BROWSER_EVENT_NAME,
        refresh,
      );
      window.removeEventListener(SSE_CLIENT_RECONNECTED_EVENT_NAME, refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [
    client,
    currentUserWorkspace,
    enabled,
    page,
    sessionKey,
    workspaceId,
    workspaceMemberId,
  ]);

  return enabled &&
    snapshot &&
    snapshot.page === page &&
    snapshot.sessionKey === sessionKey &&
    snapshot.permissions === currentUserWorkspace &&
    Date.now() < snapshot.expiresAt
    ? snapshot.labels
    : EMPTY_RECORD_LABELS;
};
