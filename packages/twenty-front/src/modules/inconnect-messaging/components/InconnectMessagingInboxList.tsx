import { useLingui } from '@lingui/react/macro';
import { IconChevronDown } from 'twenty-ui/icon';
import { SegmentedControl, type SegmentedControlOption } from 'twenty-ui/input';
import { useThemeColorScheme } from 'twenty-ui/theme-constants';

import { InconnectMessagingConversationListItem } from '@/inconnect-messaging/components/InconnectMessagingConversationListItem';
import {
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
} from '@/inconnect-messaging/components/InconnectMessagingInbox.styles';
import { type InconnectMessagingConversationListItem as ConversationItem } from '@/inconnect-messaging/types/InconnectMessagingRead';
import { type MessagingSender } from '@/inconnect-messaging/utils/messagingChannelsApi';
import { InconnectMessagingConversationWorkStateFilter } from '~/generated-metadata/graphql';

type InconnectMessagingInboxListProps = {
  compact: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  filters: {
    searchInput: string;
    setSearchInput: (value: string) => void;
    hasSearch: boolean;
    workState: InconnectMessagingConversationWorkStateFilter;
    setWorkState: (
      value: InconnectMessagingConversationWorkStateFilter,
    ) => void;
    channelId?: string;
    selectChannel: (value?: string) => void;
    senderId?: string;
    selectSender: (value?: string) => void;
  };
  directory: {
    channelsEnabled: boolean;
    senders: MessagingSender[];
    channels: [string, string][];
    filteredSenders: MessagingSender[];
  };
  results: {
    connection?: {
      edges: ReadonlyArray<{ node: ConversationItem & { senderId?: string } }>;
      pageInfo: { hasNextPage?: boolean | null };
    } | null;
    recordLabels: ReadonlyMap<string, string>;
    loading: boolean;
    loadingMore: boolean;
    hasListError: boolean;
    moreConversationsError: boolean;
    selectionUnavailable: boolean;
    realtimeUnavailable: boolean;
    loadMore: () => Promise<void>;
  };
};

export const InconnectMessagingInboxList = ({
  compact,
  selectedId,
  onSelect,
  filters: {
    searchInput,
    setSearchInput,
    hasSearch,
    workState,
    setWorkState,
    channelId,
    selectChannel,
    senderId,
    selectSender,
  },
  directory: { channelsEnabled, senders, channels, filteredSenders },
  results: {
    connection,
    recordLabels,
    loading,
    loadingMore,
    hasListError,
    moreConversationsError,
    selectionUnavailable,
    realtimeUnavailable,
    loadMore,
  },
}: InconnectMessagingInboxListProps) => {
  const { t } = useLingui();
  const colorScheme = useThemeColorScheme();
  const sendersById = new Map(senders.map((sender) => [sender.id, sender]));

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

  const emptyState = hasSearch
    ? t`No conversations match your search in this view.`
    : workState === InconnectMessagingConversationWorkStateFilter.UNREAD
      ? t`No unread conversations.`
      : workState === InconnectMessagingConversationWorkStateFilter.FAVORITES
        ? t`No favorite conversations.`
        : workState === InconnectMessagingConversationWorkStateFilter.PENDING
          ? t`No pending conversations.`
          : t`No conversations yet.`;

  return (
    <StyledList data-compact={compact} aria-label={t`Conversations`}>
      <StyledListHeader>
        <strong>{t`Conversations`}</strong>
        <StyledFilterScroll>
          <SegmentedControl
            ariaLabel={t`Conversation view`}
            itemWidth="content"
            onChange={setWorkState}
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
                onChange={(event) =>
                  selectChannel(event.target.value || undefined)
                }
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
                onChange={(event) =>
                  selectSender(event.target.value || undefined)
                }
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
        {realtimeUnavailable && (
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
                node.senderId ? sendersById.get(node.senderId) : undefined
              }
              isSelected={selectedId === node.id}
              onSelect={() => onSelect(node.id)}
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
  );
};
