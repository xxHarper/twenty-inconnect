import { useLingui } from '@lingui/react/macro';
import { useCallback, useEffect, useRef, useState } from 'react';
import { skipToken, useQuery } from '@apollo/client/react';
import { Pill } from 'twenty-ui/data-display';
import {
  IconArrowLeft,
  IconClock,
  IconCurrencyDollar,
  IconEye,
  IconEyeOff,
  IconInfoCircle,
  IconStar,
} from 'twenty-ui/icon';
import { IconButton } from 'twenty-ui/input';

import { InconnectMessagingMessageBubble } from '@/inconnect-messaging/components/InconnectMessagingMessageBubble';
import {
  MessagingConversationFinance,
  MessagingCostIndicator,
  MessagingFinancialDialog,
  MessagingMessageFinance,
} from '@/inconnect-messaging/components/financial/MessagingConversationFinance';
import { useMessagingFinancialAccess } from '@/inconnect-messaging/hooks/useMessagingFinancialAccess';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { InconnectFinancialMessagesDocument } from '~/generated-metadata/messaging-finance';
import { type MessagingSender } from '@/inconnect-messaging/utils/messagingChannelsApi';
import { InconnectMessagingComposer } from '@/inconnect-messaging/components/InconnectMessagingComposer';
import { useInconnectMessagingHistoryScroll } from '@/inconnect-messaging/hooks/useInconnectMessagingHistoryScroll';
import { getInconnectMessagingErrorDetails } from '@/inconnect-messaging/utils/getInconnectMessagingErrorDetails';
import { refreshInconnectMessagingHistory } from '@/inconnect-messaging/utils/refreshInconnectMessagingHistory';
import {
  type InconnectMessagingWorkStateGate,
  useInconnectMessagingConversationWorkState,
} from '@/inconnect-messaging/hooks/useInconnectMessagingConversationWorkState';
import { mergeInconnectMessagingMessageConnections } from '@/inconnect-messaging/utils/mergeInconnectMessagingEdges';
import {
  InconnectMessagingConversationDocument,
  type InconnectMessagingConversationWorkState,
  InconnectMessagingMessagesDocument,
} from '~/generated-metadata/graphql';

import {
  StyledView,
  StyledHeader,
  StyledHeading,
  StyledHeadingMetadata,
  StyledHeaderActions,
  StyledSubtle,
  StyledScroll,
  StyledHistoryContent,
  StyledCenter,
  StyledDate,
  StyledFooter,
  StyledRealtimeStatus,
  StyledButton,
  StyledWorkStateError,
} from '@/inconnect-messaging/components/InconnectMessagingConversationView.styles';

const PAGE_SIZE = 30;

const isConversationAccessError = (error: unknown) => {
  const { code } = getInconnectMessagingErrorDetails(error);
  return ['NOT_FOUND', 'FORBIDDEN', 'UNAUTHENTICATED'].includes(code ?? '');
};

type InconnectMessagingConversationViewProps = {
  conversationId: string;
  sender?: MessagingSender;
  bindUploadToConversation?: boolean;
  refreshNonce: number;
  active?: boolean;
  compact?: boolean;
  resumeRevision?: number;
  conversationRefreshNonce?: number;
  onClose: () => void;
  onUnavailable: () => void;
  showBack: boolean;
  realtimeUnavailable: boolean;
  onMessageAccepted: () => void;
  workStateGate?: InconnectMessagingWorkStateGate;
  onWorkStateChanged: (
    refreshDetail?: boolean,
    unreadChanged?: boolean,
  ) => void;
  onShowContext?: () => void;
};

export const InconnectMessagingConversationView = ({
  conversationId,
  sender,
  bindUploadToConversation,
  refreshNonce,
  active = true,
  compact = false,
  resumeRevision = 0,
  conversationRefreshNonce = 0,
  onClose,
  onUnavailable,
  showBack,
  realtimeUnavailable,
  onMessageAccepted,
  workStateGate,
  onWorkStateChanged,
  onShowContext,
}: InconnectMessagingConversationViewProps) => {
  const { t, i18n } = useLingui();
  // Abort and serialize imperative history reads independently of render state.
  // oxlint-disable-next-line twenty/no-state-useref
  const historyRefreshRef = useRef<AbortController | null>(null);
  const [validatedResume, setValidatedResume] = useState(resumeRevision);
  const isResuming = validatedResume !== resumeRevision;
  const [refreshingHistory, setRefreshingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderMessagesError, setOlderMessagesError] = useState(false);
  const [previousRefreshNonce, setPreviousRefreshNonce] =
    useState(refreshNonce);
  const [
    previousConversationRefreshNonce,
    setPreviousConversationRefreshNonce,
  ] = useState(conversationRefreshNonce);
  const {
    data: conversationData,
    loading: conversationLoading,
    error: conversationError,
    refetch: refetchConversation,
    updateQuery: updateConversationQuery,
  } = useQuery(InconnectMessagingConversationDocument, {
    variables: { id: conversationId },
    fetchPolicy: 'network-only',
  });
  const {
    data: messageData,
    loading: messagesLoading,
    error: messagesError,
    fetchMore,
    refetch: refetchMessages,
    client,
    updateQuery: updateMessagesQuery,
  } = useQuery(InconnectMessagingMessagesDocument, {
    variables: { conversationId, paging: { first: PAGE_SIZE } },
    fetchPolicy: 'network-only',
  });

  const connection = messageData?.inconnectMessagingMessages;
  const conversation = conversationData?.inconnectMessagingConversation;

  useEffect(() => () => historyRefreshRef.current?.abort(), []);

  useEffect(() => {
    if (!active || previousRefreshNonce === refreshNonce || loadingOlder)
      return;
    setPreviousRefreshNonce(refreshNonce);
    if (conversation === null || connection === null) return;

    const conversationRequest = refetchConversation();

    if (!connection) {
      void Promise.all([conversationRequest, refetchMessages()])
        .then(() => setValidatedResume(resumeRevision))
        .catch(() => setHistoryError(true));
      return;
    }

    historyRefreshRef.current?.abort();
    const request = new AbortController();
    historyRefreshRef.current = request;
    setRefreshingHistory(true);

    const historyRequest = refreshInconnectMessagingHistory({
      current: connection,
      pageSize: PAGE_SIZE,
      readPage: async (first, after) => {
        const result = await client.query({
          query: InconnectMessagingMessagesDocument,
          variables: { conversationId, paging: { first, after } },
          fetchPolicy: 'no-cache',
          context: {
            queryDeduplication: false,
            fetchOptions: { signal: request.signal },
          },
        });

        if (request.signal.aborted) return null;

        const page = result.data?.inconnectMessagingMessages;
        if (page === undefined) throw new Error('Missing authorized history');
        return page;
      },
    });
    void Promise.all([historyRequest, conversationRequest])
      .then(([next]) => {
        if (request.signal.aborted) return;
        if (next === null) {
          setHistoryError(true);
          onUnavailable();
          return;
        }
        updateMessagesQuery(() => ({ inconnectMessagingMessages: next }));
        setHistoryError(false);
        setValidatedResume(resumeRevision);
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        setHistoryError(true);
        if (isConversationAccessError(error)) onUnavailable();
      })
      .finally(() => {
        if (request.signal.aborted) return;
        historyRefreshRef.current = null;
        setRefreshingHistory(false);
      });
  }, [
    active,
    resumeRevision,
    refreshNonce,
    previousRefreshNonce,
    connection,
    conversation,
    loadingOlder,
    conversationId,
    client,
    onUnavailable,
    refetchConversation,
    refetchMessages,
    updateMessagesQuery,
  ]);

  useEffect(() => {
    if (
      !active ||
      previousConversationRefreshNonce === conversationRefreshNonce
    )
      return;
    setPreviousConversationRefreshNonce(conversationRefreshNonce);
    void refetchConversation().catch(() => undefined);
  }, [
    active,
    conversationRefreshNonce,
    previousConversationRefreshNonce,
    refetchConversation,
  ]);

  useEffect(() => {
    if (
      conversationData?.inconnectMessagingConversation === null ||
      messageData?.inconnectMessagingMessages === null ||
      isConversationAccessError(conversationError) ||
      isConversationAccessError(messagesError)
    ) {
      onUnavailable();
    }
  }, [
    conversationData,
    conversationError,
    messageData,
    messagesError,
    onUnavailable,
  ]);

  const messages = connection?.edges.map(({ node }) => node).reverse() ?? [];
  const { canView, canManage } = useMessagingFinancialAccess();
  const { openModal, closeModal } = useModal();
  const financeModalId = `inconnect-messaging-costs-${conversationId}`;
  const [financeSelection, setFinanceSelection] = useState<{
    conversationId: string;
    messageId?: string;
  }>();
  const canReadFinance =
    active &&
    !isResuming &&
    canView &&
    conversation?.id === conversationId &&
    !conversationError &&
    !messagesError &&
    !historyError;
  const activeFinanceSelection =
    canReadFinance && financeSelection?.conversationId === conversationId
      ? financeSelection
      : undefined;
  const closeFinance = useCallback(() => {
    closeModal(financeModalId);
    setFinanceSelection(undefined);
  }, [closeModal, financeModalId]);

  useEffect(() => {
    if (!canReadFinance) closeFinance();

    return () => closeModal(financeModalId);
  }, [canReadFinance, closeFinance, closeModal, financeModalId]);

  const openFinance = (messageId?: string) => {
    setFinanceSelection({ conversationId, messageId });
    openModal(financeModalId);
  };

  const financialMessageIds = messages.slice(-50).map(({ id }) => id);
  const financialMessages = useQuery(
    InconnectFinancialMessagesDocument,
    canReadFinance && financialMessageIds.length > 0
      ? {
          variables: { conversationId, messageIds: financialMessageIds },
          fetchPolicy: 'no-cache',
          context: { fetchOptions: { cache: 'no-store' } },
        }
      : skipToken,
  );
  const displayedCosts =
    canReadFinance && !financialMessages.loading && !financialMessages.error
      ? financialMessages.data?.inconnectMessagingConversationMessageCosts
      : undefined;
  const costsByMessage = new Map(
    displayedCosts?.map((item) => [item.messageId, item]),
  );
  const refreshFinancialMessages = () => {
    if (canReadFinance && financialMessageIds.length > 0)
      void financialMessages.refetch().catch(() => undefined);
  };
  const updateWorkState = useCallback(
    ({
      conversationId: id,
      isFavorite,
      isPending,
      isUnread,
    }: InconnectMessagingConversationWorkState) => {
      updateConversationQuery((_, snapshot) => {
        if (!snapshot.complete) return;
        const selected = snapshot.previousData.inconnectMessagingConversation;
        if (!selected || selected.id !== id || id !== conversationId) return;
        return {
          inconnectMessagingConversation: {
            ...selected,
            isFavorite,
            isPending,
            isUnread,
          },
        };
      });
    },
    [conversationId, updateConversationQuery],
  );
  const isUnavailable =
    Boolean(conversationError) ||
    Boolean(messagesError) ||
    historyError ||
    conversation === null ||
    connection === null ||
    (!conversation && !conversationLoading) ||
    (!connection && !messagesLoading);
  const isHistoryVisible = !isUnavailable && !!conversation && !!connection;
  const { scrollRef, contentRef, rememberScroll, scrollToAcceptedMessage } =
    useInconnectMessagingHistoryScroll(
      active && isHistoryVisible && !isResuming,
    );
  const canAutoRead = useCallback(() => {
    const viewport = scrollRef.current;
    return Boolean(
      viewport?.isConnected &&
      !viewport.closest('[hidden], [inert]') &&
      (viewport.checkVisibility?.({ visibilityProperty: true }) ?? true),
    );
  }, [scrollRef]);
  const workState = useInconnectMessagingConversationWorkState({
    conversationId,
    isFavorite: conversation?.isFavorite ?? false,
    isPending: conversation?.isPending ?? false,
    isUnread: conversation?.isUnread ?? false,
    canAutoRead,
    messagesReady:
      active &&
      !isResuming &&
      !conversationLoading &&
      !messagesLoading &&
      !refreshingHistory &&
      !historyError &&
      !messagesError &&
      !conversationError &&
      !!conversation &&
      !!connection,
    readThroughMessageId: connection?.readThroughMessageId ?? null,
    refetchConversation,
    updateWorkState,
    gate: workStateGate,
    onUnavailable,
    onWorkStateChanged,
  });

  const loadOlder = async () => {
    if (
      !active ||
      isResuming ||
      !connection?.pageInfo.hasNextPage ||
      !connection.pageInfo.endCursor ||
      messagesLoading ||
      historyRefreshRef.current !== null ||
      loadingOlder
    )
      return;
    setLoadingOlder(true);
    setOlderMessagesError(false);
    try {
      await fetchMore({
        variables: {
          conversationId,
          paging: { first: PAGE_SIZE, after: connection.pageInfo.endCursor },
        },
        updateQuery: (previous, { fetchMoreResult }) => ({
          inconnectMessagingMessages:
            previous.inconnectMessagingMessages &&
            fetchMoreResult?.inconnectMessagingMessages
              ? mergeInconnectMessagingMessageConnections(
                  previous.inconnectMessagingMessages,
                  fetchMoreResult.inconnectMessagingMessages,
                )
              : null,
        }),
      });
    } catch (error) {
      if (isConversationAccessError(error)) {
        setHistoryError(true);
        onUnavailable();
      } else {
        setOlderMessagesError(true);
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <StyledView data-compact={compact} aria-label={t`Conversation`}>
      <StyledHeader>
        {showBack && (
          <StyledButton
            type="button"
            onClick={onClose}
            aria-label={t`Back to conversations`}
          >
            <IconArrowLeft size={18} />
          </StyledButton>
        )}
        {conversation && !isUnavailable && !isResuming && (
          <StyledHeading>
            <strong>{conversation.externalAddress}</strong>
            <StyledHeadingMetadata>
              <StyledSubtle>
                {conversation.isLinked ? t`Linked conversation` : t`Unassigned`}
              </StyledSubtle>
              {sender && (
                <StyledSubtle>
                  {sender.channelName} · {sender.name} · {sender.number} ·{' '}
                  {sender.outboundReady
                    ? t`Outbound ready`
                    : t`Outbound unavailable`}
                </StyledSubtle>
              )}
              {conversation.isPending && (
                <Pill label={t`Pending`} Icon={IconClock} />
              )}
            </StyledHeadingMetadata>
          </StyledHeading>
        )}
        {conversation && !isUnavailable && !isResuming && (
          <StyledHeaderActions
            aria-label={t`Conversation actions`}
            aria-busy={workState.isMutationPending}
          >
            {canReadFinance && (
              <IconButton
                size={compact ? 'small' : 'medium'}
                Icon={IconCurrencyDollar}
                ariaLabel={t`Show conversation costs`}
                onClick={() => openFinance()}
              />
            )}
            {onShowContext && (
              <IconButton
                size={compact ? 'small' : 'medium'}
                Icon={IconInfoCircle}
                ariaLabel={t`Show CRM context`}
                onClick={onShowContext}
              />
            )}
            <IconButton
              size={compact ? 'small' : 'medium'}
              Icon={IconStar}
              accent={conversation.isFavorite ? 'blue' : 'default'}
              ariaLabel={
                conversation.isFavorite
                  ? t`Remove from favorites`
                  : t`Add to favorites`
              }
              disabled={workState.isMutationPending}
              onClick={workState.toggleFavorite}
            />
            <IconButton
              size={compact ? 'small' : 'medium'}
              Icon={IconClock}
              accent={conversation.isPending ? 'blue' : 'default'}
              ariaLabel={
                conversation.isPending ? t`Clear pending` : t`Mark pending`
              }
              disabled={workState.isMutationPending}
              onClick={workState.togglePending}
            />
            <IconButton
              size={compact ? 'small' : 'medium'}
              Icon={conversation.isUnread ? IconEye : IconEyeOff}
              ariaLabel={
                conversation.isUnread ? t`Mark as read` : t`Mark as unread`
              }
              disabled={workState.isMutationPending}
              onClick={
                conversation.isUnread
                  ? workState.markConversationRead
                  : workState.markConversationUnread
              }
            />
          </StyledHeaderActions>
        )}
      </StyledHeader>
      {activeFinanceSelection && (
        <MessagingFinancialDialog
          modalInstanceId={financeModalId}
          title={
            activeFinanceSelection.messageId
              ? t`Message cost detail`
              : t`Conversation costs`
          }
          onClose={closeFinance}
        >
          {activeFinanceSelection.messageId ? (
            <MessagingMessageFinance
              key={activeFinanceSelection.messageId}
              messageId={activeFinanceSelection.messageId}
              canManage={canManage}
              onRefresh={refreshFinancialMessages}
            />
          ) : (
            <MessagingConversationFinance
              key={conversationId}
              conversationId={conversationId}
              canManage={canManage}
              onRefresh={refreshFinancialMessages}
            />
          )}
        </MessagingFinancialDialog>
      )}
      {workState.errorMessage && (
        <StyledWorkStateError role="alert">
          {workState.errorMessage}
        </StyledWorkStateError>
      )}
      {isUnavailable ? (
        <StyledCenter role="alert">{t`Conversation is unavailable or you no longer have access.`}</StyledCenter>
      ) : !isHistoryVisible ? (
        <StyledCenter role="status">{t`Loading conversation…`}</StyledCenter>
      ) : (
        <StyledScroll
          data-messaging-history
          hidden={isResuming}
          ref={scrollRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            rememberScroll(element);
            if (element.scrollTop < 80 && !olderMessagesError) void loadOlder();
          }}
        >
          <StyledHistoryContent ref={contentRef}>
            {olderMessagesError && (
              <StyledCenter role="alert">{t`Could not load older messages. Try again.`}</StyledCenter>
            )}
            {connection?.pageInfo.hasNextPage && (
              <StyledButton
                type="button"
                onClick={() => void loadOlder()}
                disabled={loadingOlder || refreshingHistory}
              >{t`Load older messages`}</StyledButton>
            )}
            {messages.length === 0 && (
              <StyledCenter>{t`No messages yet`}</StyledCenter>
            )}
            {messages.map((message, index) => {
              const date = new Date(message.displayAt);
              const previousDate =
                index > 0 ? new Date(messages[index - 1].displayAt) : null;
              const showDate =
                !previousDate ||
                date.toDateString() !== previousDate.toDateString();
              return (
                <div key={message.id} data-message-id={message.id}>
                  {showDate && (
                    <StyledDate>
                      <time dateTime={message.displayAt}>
                        {new Intl.DateTimeFormat(i18n.locale, {
                          dateStyle: 'medium',
                        }).format(date)}
                      </time>
                    </StyledDate>
                  )}
                  <InconnectMessagingMessageBubble
                    message={message}
                    costIndicator={
                      canReadFinance && (
                        <MessagingCostIndicator
                          cost={costsByMessage.get(message.id)}
                          onOpen={() => openFinance(message.id)}
                        />
                      )
                    }
                  />
                </div>
              );
            })}
          </StyledHistoryContent>
        </StyledScroll>
      )}
      {isResuming && !isUnavailable && (
        <StyledCenter role="status">{t`Loading conversation…`}</StyledCenter>
      )}
      {conversation?.id === conversationId && (
        <StyledFooter hidden={isResuming || isUnavailable}>
          {realtimeUnavailable && (
            <StyledRealtimeStatus role="status">{t`Live updates are temporarily unavailable.`}</StyledRealtimeStatus>
          )}
          <InconnectMessagingComposer
            active={active && !isResuming && !isUnavailable}
            bindUploadToConversation={bindUploadToConversation}
            senderId={sender?.id}
            channelId={sender?.channelId}
            key={conversationId}
            conversationId={conversationId}
            refreshNonce={refreshNonce}
            onAccepted={(messageId) => {
              scrollToAcceptedMessage(messageId);
              onMessageAccepted();
            }}
            onUnavailable={onUnavailable}
          />
        </StyledFooter>
      )}
    </StyledView>
  );
};
