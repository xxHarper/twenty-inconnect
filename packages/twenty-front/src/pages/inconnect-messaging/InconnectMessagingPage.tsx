import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { useMessagingChannelPage } from '@/inconnect-messaging/hooks/useMessagingChannelPage';
import { useMessagingConversationRecordLabels } from '@/inconnect-messaging/hooks/useMessagingConversationRecordLabels';
import {
  fetchMessagingConversationSender,
  fetchMessagingSenderDirectory,
  type MessagingSender,
} from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { useLingui } from '@lingui/react/macro';
import { useQuery } from '@apollo/client/react';
import { print, type ExecutionResult } from 'graphql';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconChevronDown, IconMessageCircle } from 'twenty-ui/icon';
import { SegmentedControl, type SegmentedControlOption } from 'twenty-ui/input';
import { useThemeColorScheme } from 'twenty-ui/theme-constants';
import { useDebounce, useDebouncedCallback } from 'use-debounce';

import { InconnectMessagingConversationListItem } from '@/inconnect-messaging/components/InconnectMessagingConversationListItem';
import { useListenToBrowserEvent } from '@/browser-event/hooks/useListenToBrowserEvent';
import { InconnectMessagingConversationWorkspace } from '@/inconnect-messaging/components/InconnectMessagingConversationWorkspace';
import { mergeInconnectMessagingEdges } from '@/inconnect-messaging/utils/mergeInconnectMessagingEdges';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { SSE_CLIENT_RECONNECTED_EVENT_NAME } from '@/sse-db-event/constants/SseClientReconnectedEventName';
import { sseClientState } from '@/sse-db-event/states/sseClientState';
import { PageHeader } from '@/ui/layout/page/components/PageHeader';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import {
  InconnectMessagingConversationsDocument,
  InconnectMessagingConversationWorkStateFilter,
  OnInconnectMessagingEventDocument,
  PermissionFlagType,
  type OnInconnectMessagingEventSubscription,
} from '~/generated-metadata/graphql';

import {
  StyledPage,
  StyledBody,
  StyledList,
  StyledListHeader,
  StyledFilterScroll,
  StyledFilterSelect,
  StyledFilterSelectField,
  StyledSearch,
  StyledListScroll,
  StyledSecondary,
  StyledCenter,
  StyledButton,
} from '~/pages/inconnect-messaging/InconnectMessagingPage.styles';

const PAGE_SIZE = 30;

export const InconnectMessagingPage = () => {
  const { t } = useLingui();
  const colorScheme = useThemeColorScheme();
  const isMobile = useIsMobile();
  const hasMessagingPermission = useHasPermissionFlag(
    PermissionFlagType.INCONNECT_MESSAGING,
  );
  const sseClient = useAtomStateValue(sseClientState);
  const [searchInput, setSearchInput] = useState('');
  const [search] = useDebounce(searchInput, 300);
  const [workState, setWorkState] =
    useState<InconnectMessagingConversationWorkStateFilter>(
      InconnectMessagingConversationWorkStateFilter.ALL,
    );
  const [searchParams, setSearchParams] = useSearchParams();
  const idFromUrl = z.uuid().safeParse(searchParams.get('conversation'));
  const selectedId = idFromUrl.success ? idFromUrl.data : null;
  const setSelectedId = useCallback(
    (id: string | null) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id === null) next.delete('conversation');
          else next.set('conversation', id);

          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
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
  const [subscriptionError, setSubscriptionError] = useState(false);
  const [moreConversationsError, setMoreConversationsError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Late link completions must compare against the selection at completion time.
  // oxlint-disable-next-line twenty/no-state-useref
  const selectedIdRef = useRef(selectedId);

  selectedIdRef.current = selectedId;

  useEffect(() => {
    if (!hasMessagingPermission) return;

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
  }, [workspaceId, hasMessagingPermission, directoryRefresh]);

  useEffect(() => {
    if (!channelsEnabled || !selectedId) return;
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
    channelsEnabled,
    selectedId,
    refreshNonce,
    conversationRefreshNonce,
    directoryRefresh,
  ]);

  const channelPage = useMessagingChannelPage({
    enabled: hasMessagingPermission && channelsEnabled,
    channelId,
    senderId,
    workState,
    search: search || undefined,
    refresh: channelRefresh,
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
    skip: !hasMessagingPermission || channelsEnabled,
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
    if (!sseClient || !hasMessagingPermission) return;

    let disposed = false;
    const markSubscriptionUnavailable = () => {
      if (!disposed) setSubscriptionError(true);
    };

    setSubscriptionError(false);
    const dispose = sseClient.subscribe<OnInconnectMessagingEventSubscription>(
      { query: print(OnInconnectMessagingEventDocument) },
      {
        next: (
          result: ExecutionResult<OnInconnectMessagingEventSubscription>,
        ) => {
          if (disposed) return;

          const hint = result.data?.onInconnectMessagingEvent;
          if (!hint) return;
          if (hint.eventType === 'MESSAGE_CREATED') {
            scheduleRefresh(true, hint.conversationId === selectedId);
          } else if (hint.eventType === 'CONVERSATION_UPDATED') {
            scheduleRefresh(true, hint.conversationId === selectedId);
          } else if (
            (hint.eventType === 'MESSAGE_STATUS_CHANGED' ||
              hint.eventType === 'MESSAGE_UPDATED') &&
            hint.conversationId === selectedId
          ) {
            scheduleRefresh(false, true);
          }
        },
        error: markSubscriptionUnavailable,
        complete: markSubscriptionUnavailable,
      },
    );

    return () => {
      // graphql-sse can call complete after cancellation.
      disposed = true;
      dispose();
    };
  }, [sseClient, hasMessagingPermission, scheduleRefresh, selectedId]);

  const handleReconnect = useCallback(() => {
    setSubscriptionError(false);
    setDirectoryRefresh((current) => current + 1);
    scheduleRefresh(true, selectedId !== null);
    if (selectedId !== null) {
      setContextRefreshNonce((current) => current + 1);
    }
  }, [scheduleRefresh, selectedId]);
  useListenToBrowserEvent({
    eventName: SSE_CLIENT_RECONNECTED_EVENT_NAME,
    onBrowserEvent: handleReconnect,
  });

  useEffect(
    () => () => {
      debouncedRefetchList.cancel();
      debouncedRefreshSelected.cancel();
    },
    [debouncedRefetchList, debouncedRefreshSelected],
  );

  const connection = channelsEnabled
    ? channelPage.data
    : data?.inconnectMessagingConversations;
  const loading = channelsEnabled ? channelPage.loading : legacyLoading;
  const hasListError = channelsEnabled
    ? channelPage.error
    : legacyError !== undefined;
  const recordLabels = useMessagingConversationRecordLabels(
    connection,
    hasMessagingPermission && !loading && !hasListError,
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
    },
    [setSelectedId],
  );
  const handleMessageAccepted = useCallback(
    (conversationId: string) =>
      scheduleRefresh(true, selectedIdRef.current === conversationId),
    [scheduleRefresh],
  );
  const handleWorkStateChanged = useCallback(
    (conversationId: string, refreshDetail?: boolean) => {
      scheduleRefresh(true, false);
      if (refreshDetail && selectedIdRef.current === conversationId) {
        setConversationRefreshNonce((current) => current + 1);
      }
    },
    [scheduleRefresh],
  );
  const handleConversationLinked = useCallback(
    (linkedConversationId: string) => {
      if (channelsEnabled) setChannelRefresh((current) => current + 1);
      else void refetch().catch(() => undefined);

      if (selectedIdRef.current === linkedConversationId) {
        setConversationRefreshNonce((current) => current + 1);
      }
    },
    [channelsEnabled, refetch],
  );

  const workStateOptions = [
    {
      label: t`All`,
      value: InconnectMessagingConversationWorkStateFilter.ALL,
    },
    {
      label: t`Unread`,
      value: InconnectMessagingConversationWorkStateFilter.UNREAD,
    },
    {
      label: t`Favorites`,
      value: InconnectMessagingConversationWorkStateFilter.FAVORITES,
    },
    {
      label: t`Pending`,
      value: InconnectMessagingConversationWorkStateFilter.PENDING,
    },
  ] satisfies SegmentedControlOption<InconnectMessagingConversationWorkStateFilter>[];

  const emptyState = search
    ? t`No conversations match your search in this view.`
    : workState === InconnectMessagingConversationWorkStateFilter.UNREAD
      ? t`No unread conversations.`
      : workState === InconnectMessagingConversationWorkStateFilter.FAVORITES
        ? t`No favorite conversations.`
        : workState === InconnectMessagingConversationWorkStateFilter.PENDING
          ? t`No pending conversations.`
          : t`No conversations yet.`;

  if (!hasMessagingPermission) {
    return (
      <StyledCenter role="alert">{t`Messaging is unavailable.`}</StyledCenter>
    );
  }

  return (
    <StyledPage>
      <PageHeader title={t`Messaging`} Icon={IconMessageCircle} />
      <StyledBody>
        {(!isMobile || !selectedId) && (
          <StyledList aria-label={t`Conversations`}>
            <StyledListHeader>
              <strong>{t`Conversations`}</strong>
              <StyledFilterScroll>
                <SegmentedControl
                  ariaLabel={t`Conversation view`}
                  itemWidth="content"
                  onChange={(nextWorkState) => {
                    setMoreConversationsError(false);
                    setWorkState(nextWorkState);
                  }}
                  options={workStateOptions}
                  role="tablist"
                  value={workState}
                />
              </StyledFilterScroll>
              {channelsEnabled && (
                <>
                  <StyledFilterSelectField>
                    <StyledFilterSelect
                      aria-label={t`Filter by channel`}
                      style={{ colorScheme }}
                      value={channelId ?? ''}
                      onChange={(event) => {
                        setChannelId(event.target.value || undefined);
                        setSenderId(undefined);
                        setMoreConversationsError(false);
                      }}
                    >
                      <option value="">{t`All channels`}</option>
                      {channels.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </StyledFilterSelect>
                    <IconChevronDown aria-hidden size={16} />
                  </StyledFilterSelectField>
                  <StyledFilterSelectField>
                    <StyledFilterSelect
                      aria-label={t`Filter by sender`}
                      style={{ colorScheme }}
                      value={senderId ?? ''}
                      onChange={(event) => {
                        setSenderId(event.target.value || undefined);
                        setMoreConversationsError(false);
                      }}
                    >
                      <option value="">{t`All senders`}</option>
                      {filteredSenders.map((sender) => (
                        <option key={sender.id} value={sender.id}>
                          {sender.name} · {sender.number}
                        </option>
                      ))}
                    </StyledFilterSelect>
                    <IconChevronDown aria-hidden size={16} />
                  </StyledFilterSelectField>
                </>
              )}
              <StyledSearch
                type="search"
                aria-label={t`Search conversations`}
                placeholder={t`Search conversations`}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              {(!sseClient || subscriptionError) && (
                <StyledSecondary role="status">{t`Live updates are temporarily unavailable. Reopen this page to refresh.`}</StyledSecondary>
              )}
              {selectionUnavailable && (
                <StyledSecondary role="alert">{t`Conversation is unavailable or you no longer have access.`}</StyledSecondary>
              )}
            </StyledListHeader>
            <StyledListScroll>
              {loading && !connection ? (
                <StyledCenter role="status">{t`Loading conversations…`}</StyledCenter>
              ) : hasListError ? (
                <StyledCenter role="alert">{t`Could not load conversations.`}</StyledCenter>
              ) : connection?.edges.length === 0 ? (
                <StyledCenter>{emptyState}</StyledCenter>
              ) : (
                connection?.edges.map(({ node }) => (
                  <InconnectMessagingConversationListItem
                    key={node.id}
                    conversation={node}
                    recordLabel={recordLabels.get(node.id)}
                    sender={
                      'senderId' in node
                        ? senders.find((sender) => sender.id === node.senderId)
                        : undefined
                    }
                    isSelected={selectedId === node.id}
                    onSelect={() => {
                      setSelectionUnavailable(false);
                      setSelectedId(node.id);
                    }}
                  />
                ))
              )}
              {connection?.pageInfo.hasNextPage && (
                <StyledButton
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loading || loadingMore}
                >{t`Load more conversations`}</StyledButton>
              )}
              {moreConversationsError && (
                <StyledCenter role="alert">{t`Could not load more conversations. Try again.`}</StyledCenter>
              )}
            </StyledListScroll>
          </StyledList>
        )}
        {selectedId ? (
          <InconnectMessagingConversationWorkspace
            key={selectedId}
            conversationId={selectedId}
            sender={selectedSender}
            bindUploadToConversation={channelsEnabled}
            refreshNonce={refreshNonce}
            conversationRefreshNonce={conversationRefreshNonce}
            contextRefreshNonce={contextRefreshNonce}
            isMobile={isMobile}
            onClose={closeSelection}
            onUnavailable={handleUnavailable}
            realtimeUnavailable={!sseClient || subscriptionError}
            onMessageAccepted={handleMessageAccepted}
            workStateGate={{
              pending: pendingWorkStateKeys.has(workStateKey),
              acquire: startWorkStateRequest,
            }}
            onWorkStateChanged={handleWorkStateChanged}
            onConversationLinked={handleConversationLinked}
          />
        ) : (
          !isMobile && (
            <StyledCenter>
              {selectionUnavailable
                ? t`Conversation is unavailable or you no longer have access.`
                : t`Select a conversation to read its messages.`}
            </StyledCenter>
          )
        )}
      </StyledBody>
    </StyledPage>
  );
};
