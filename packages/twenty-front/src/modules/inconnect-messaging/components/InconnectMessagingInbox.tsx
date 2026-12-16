import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { useMessagingChannelPage } from '@/inconnect-messaging/hooks/useMessagingChannelPage';
import { useMessagingConversationRecordLabels } from '@/inconnect-messaging/hooks/useMessagingConversationRecordLabels';
import { type MessagingRealtime } from '@/inconnect-messaging/hooks/useMessagingRealtime';
import {
  fetchMessagingConversationSender,
  fetchMessagingSenderDirectory,
  type MessagingSender,
} from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useLingui } from '@lingui/react/macro';
import { useQuery } from '@apollo/client/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useDebounce, useDebouncedCallback } from 'use-debounce';

import { InconnectMessagingInboxList } from '@/inconnect-messaging/components/InconnectMessagingInboxList';
import { InconnectMessagingConversationWorkspace } from '@/inconnect-messaging/components/InconnectMessagingConversationWorkspace';
import { mergeInconnectMessagingEdges } from '@/inconnect-messaging/utils/mergeInconnectMessagingEdges';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import {
  InconnectMessagingConversationsDocument,
  InconnectMessagingConversationWorkStateFilter,
  PermissionFlagType,
} from '~/generated-metadata/graphql';

import {
  StyledBody,
  StyledCenter,
} from '@/inconnect-messaging/components/InconnectMessagingInbox.styles';

const PAGE_SIZE = 30;

type InconnectMessagingInboxProps = {
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  compact?: boolean;
  active?: boolean;
  resumeRevision?: number;
  realtime: MessagingRealtime;
  onUnreadInvalidated?: () => void;
};

export const InconnectMessagingInbox = ({
  selectedId,
  setSelectedId,
  compact = false,
  active = true,
  resumeRevision = 0,
  realtime: { listen, unavailable: realtimeUnavailable },
  onUnreadInvalidated,
}: InconnectMessagingInboxProps) => {
  const { t } = useLingui();
  const isMobile = useIsMobile();
  const singlePane = compact || isMobile;
  const hasMessagingPermission = useHasPermissionFlag(
    PermissionFlagType.INCONNECT_MESSAGING,
  );
  const [searchInput, setSearchInput] = useState('');
  const [search] = useDebounce(searchInput, 300);
  const [workState, setWorkState] =
    useState<InconnectMessagingConversationWorkStateFilter>(
      InconnectMessagingConversationWorkStateFilter.ALL,
    );
  const workspaceId = useAtomStateValue(currentWorkspaceState)?.id;
  // Retain the synchronous lock across selection changes until the server
  // settles the mutation. Other conversations remain interactive.
  // oxlint-disable-next-line twenty/no-state-useref
  const workStateRequests = useRef(new Set<string>());
  const [pendingWorkStateKeys, setPendingWorkStateKeys] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const workStateKey = JSON.stringify([workspaceId, selectedId]);
  const startWorkStateRequest = useCallback(() => {
    const requests = workStateRequests.current;
    if (requests.has(workStateKey)) return undefined;
    requests.add(workStateKey);
    setPendingWorkStateKeys(new Set(requests));

    return () => {
      requests.delete(workStateKey);
      setPendingWorkStateKeys(new Set(requests));
    };
  }, [workStateKey]);
  const [directory, setDirectory] = useState<{
    workspaceId: string | undefined;
    activated: boolean;
    senders: MessagingSender[];
  }>();
  const [channelId, setChannelId] = useState<string>();
  const [senderId, setSenderId] = useState<string>();
  const [selectionSender, setSelectionSender] = useState<{
    conversationId: string;
    senderId?: string;
  }>();
  const [channelRefresh, setChannelRefresh] = useState(0);
  const [directoryRefresh, setDirectoryRefresh] = useState(0);
  const channelsEnabled =
    directory?.workspaceId === workspaceId && directory?.activated === true;
  const senders = channelsEnabled ? directory.senders : [];
  const channels = [
    ...new Map(
      senders.map((sender) => [sender.channelId, sender.channelName]),
    ).entries(),
  ];
  const filteredSenders = senders.filter(
    (sender) => !channelId || sender.channelId === channelId,
  );
  const [selectionUnavailable, setSelectionUnavailable] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [conversationRefreshNonce, setConversationRefreshNonce] = useState(0);
  const [contextRefreshNonce, setContextRefreshNonce] = useState(0);
  const [moreConversationsError, setMoreConversationsError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Late link completions must compare against the selection at completion time.
  // oxlint-disable-next-line twenty/no-state-useref
  const selectedIdRef = useRef(selectedId);

  selectedIdRef.current = selectedId;

  // A pending work-state mutation can settle after the inbox has been hidden.
  // oxlint-disable-next-line twenty/no-state-useref
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    activeRef.current = active;
    return () => {
      activeRef.current = false;
    };
  }, [active]);

  useEffect(() => {
    if (!hasMessagingPermission || !active) return;

    const request = new AbortController();
    void fetchMessagingSenderDirectory(request.signal)
      .then((result) => {
        if (!request.signal.aborted) setDirectory({ ...result, workspaceId });
      })
      .catch(() => {
        if (!request.signal.aborted)
          setDirectory((current) =>
            current && current.workspaceId === workspaceId
              ? { workspaceId, activated: current.activated, senders: [] }
              : undefined,
          );
      });

    return () => request.abort();
  }, [workspaceId, hasMessagingPermission, directoryRefresh, active]);

  useEffect(() => {
    if (!active || !channelsEnabled || !selectedId) return;
    const request = new AbortController();
    void fetchMessagingConversationSender(selectedId, request.signal)
      .then((result) => {
        if (!request.signal.aborted)
          setSelectionSender({
            conversationId: selectedId,
            senderId: result?.senderId,
          });
      })
      .catch(() => {
        if (!request.signal.aborted)
          setSelectionSender({ conversationId: selectedId });
      });

    return () => request.abort();
  }, [
    active,
    channelsEnabled,
    selectedId,
    refreshNonce,
    conversationRefreshNonce,
    directoryRefresh,
  ]);

  const channelPage = useMessagingChannelPage({
    enabled: active && hasMessagingPermission && channelsEnabled,
    channelId,
    senderId,
    workState,
    search: search || undefined,
    refresh: channelRefresh + resumeRevision,
  });
  const {
    data,
    loading: legacyLoading,
    error: legacyError,
    fetchMore,
    refetch,
  } = useQuery(InconnectMessagingConversationsDocument, {
    variables: {
      search: search || null,
      workState,
      paging: { first: PAGE_SIZE },
    },
    skip: !active || !hasMessagingPermission || channelsEnabled,
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });

  const debouncedRefetchList = useDebouncedCallback(() => {
    if (channelsEnabled) setChannelRefresh((current) => current + 1);
    else void refetch().catch(() => undefined);
  }, 150);
  const debouncedRefreshSelected = useDebouncedCallback(() => {
    setRefreshNonce((current) => current + 1);
  }, 150);

  const scheduleRefresh = useCallback(
    (refreshList: boolean, refreshSelected: boolean) => {
      if (refreshList) debouncedRefetchList();
      if (refreshSelected) debouncedRefreshSelected();
    },
    [debouncedRefetchList, debouncedRefreshSelected],
  );

  useEffect(() => {
    if (!active || !hasMessagingPermission) return;

    return listen((event) => {
      if (!activeRef.current) return;
      const currentSelection = selectedIdRef.current;
      if (event.type === 'reconnected') {
        setDirectoryRefresh((current) => current + 1);
        scheduleRefresh(true, currentSelection !== null);
        if (currentSelection !== null) {
          setContextRefreshNonce((current) => current + 1);
        }
        return;
      }

      const { hint } = event;
      const isSelected = hint.conversationId === currentSelection;
      if (
        hint.eventType === 'MESSAGE_CREATED' ||
        hint.eventType === 'CONVERSATION_UPDATED'
      ) {
        scheduleRefresh(true, isSelected);
      } else if (
        isSelected &&
        (hint.eventType === 'MESSAGE_STATUS_CHANGED' ||
          hint.eventType === 'MESSAGE_UPDATED')
      ) {
        scheduleRefresh(false, true);
      }
    });
  }, [active, hasMessagingPermission, listen, scheduleRefresh]);

  useEffect(
    () => () => {
      debouncedRefetchList.cancel();
      debouncedRefreshSelected.cancel();
    },
    [active, debouncedRefetchList, debouncedRefreshSelected],
  );

  // A restored list waits for the current authorized page before showing names
  // and addresses kept by the previous observable query.
  const connection = channelsEnabled
    ? channelPage.data
    : resumeRevision > 0 && legacyLoading && !loadingMore
      ? undefined
      : data?.inconnectMessagingConversations;
  const loading = channelsEnabled ? channelPage.loading : legacyLoading;
  const hasListError = channelsEnabled
    ? channelPage.error
    : legacyError !== undefined;
  const recordLabels = useMessagingConversationRecordLabels(
    connection,
    active && hasMessagingPermission && !loading && !hasListError,
  );
  const selectedSender =
    selectionSender?.conversationId === selectedId
      ? senders.find((sender) => sender.id === selectionSender?.senderId)
      : undefined;
  const loadMore = async () => {
    if (
      !connection?.pageInfo.hasNextPage ||
      !connection.pageInfo.endCursor ||
      loading ||
      loadingMore
    )
      return;
    setLoadingMore(true);
    setMoreConversationsError(false);
    try {
      if (channelsEnabled) {
        await channelPage.loadMore(connection.pageInfo.endCursor);
        return;
      }
      await fetchMore({
        variables: {
          search: search || null,
          workState,
          paging: { first: PAGE_SIZE, after: connection.pageInfo.endCursor },
        },
        updateQuery: (previous, { fetchMoreResult }) => ({
          inconnectMessagingConversations: mergeInconnectMessagingEdges(
            previous.inconnectMessagingConversations,
            fetchMoreResult.inconnectMessagingConversations,
          ),
        }),
      });
    } catch {
      setMoreConversationsError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const closeSelection = useCallback(
    () => setSelectedId(null),
    [setSelectedId],
  );
  const handleUnavailable = useCallback(
    (conversationId: string) => {
      if (selectedIdRef.current !== conversationId) return;
      setSelectedId(null);
      setSelectionUnavailable(true);
      onUnreadInvalidated?.();
    },
    [onUnreadInvalidated, setSelectedId],
  );
  const handleMessageAccepted = useCallback(
    (conversationId: string) => {
      if (active)
        scheduleRefresh(true, selectedIdRef.current === conversationId);
    },
    [active, scheduleRefresh],
  );
  const handleWorkStateChanged = useCallback(
    (
      conversationId: string,
      refreshDetail?: boolean,
      unreadChanged?: boolean,
    ) => {
      if (unreadChanged) onUnreadInvalidated?.();
      if (!activeRef.current) return;
      scheduleRefresh(true, false);
      if (refreshDetail && selectedIdRef.current === conversationId) {
        setConversationRefreshNonce((current) => current + 1);
      }
    },
    [onUnreadInvalidated, scheduleRefresh],
  );
  const handleConversationLinked = useCallback(
    (linkedConversationId: string) => {
      onUnreadInvalidated?.();
      if (!activeRef.current) return;
      if (channelsEnabled) setChannelRefresh((current) => current + 1);
      else void refetch().catch(() => undefined);

      if (selectedIdRef.current === linkedConversationId) {
        setConversationRefreshNonce((current) => current + 1);
      }
    },
    [channelsEnabled, onUnreadInvalidated, refetch],
  );

  if (!hasMessagingPermission) {
    return (
      <StyledCenter role="alert">{t`Messaging is unavailable.`}</StyledCenter>
    );
  }

  return (
    <StyledBody>
      {(!singlePane || !selectedId) && (
        <InconnectMessagingInboxList
          compact={compact}
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectionUnavailable(false);
            setSelectedId(id);
          }}
          filters={{
            searchInput,
            setSearchInput,
            hasSearch: Boolean(search),
            workState,
            setWorkState: (value) => {
              setMoreConversationsError(false);
              setWorkState(value);
            },
            channelId,
            selectChannel: (value) => {
              setChannelId(value);
              setSenderId(undefined);
              setMoreConversationsError(false);
            },
            senderId,
            selectSender: (value) => {
              setSenderId(value);
              setMoreConversationsError(false);
            },
          }}
          directory={{ channelsEnabled, senders, channels, filteredSenders }}
          results={{
            connection,
            recordLabels,
            loading,
            loadingMore,
            hasListError,
            moreConversationsError,
            selectionUnavailable,
            realtimeUnavailable,
            loadMore,
          }}
        />
      )}
      {selectedId ? (
        <InconnectMessagingConversationWorkspace
          key={selectedId}
          conversationId={selectedId}
          sender={selectedSender}
          bindUploadToConversation={channelsEnabled}
          refreshNonce={refreshNonce + resumeRevision}
          conversationRefreshNonce={conversationRefreshNonce}
          contextRefreshNonce={contextRefreshNonce}
          isMobile={singlePane}
          compact={compact}
          active={active}
          resumeRevision={resumeRevision}
          onClose={closeSelection}
          onUnavailable={handleUnavailable}
          realtimeUnavailable={realtimeUnavailable}
          onMessageAccepted={handleMessageAccepted}
          workStateGate={{
            pending: pendingWorkStateKeys.has(workStateKey),
            acquire: startWorkStateRequest,
          }}
          onWorkStateChanged={handleWorkStateChanged}
          onConversationLinked={handleConversationLinked}
        />
      ) : (
        !singlePane && (
          <StyledCenter>
            {selectionUnavailable
              ? t`Conversation is unavailable or you no longer have access.`
              : t`Select a conversation to read its messages.`}
          </StyledCenter>
        )
      )}
    </StyledBody>
  );
};
