import { type MessagingSender } from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useLingui } from '@lingui/react/macro';
import { Pill } from 'twenty-ui/data-display';
import { IconClock, IconStar } from 'twenty-ui/icon';

import type { InconnectMessagingConversationListItem as ConversationListItem } from '@/inconnect-messaging/types/InconnectMessagingRead';
import {
  StyledAddress,
  StyledConversationRecordLabel,
  StyledItem,
  StyledItemMetadata,
  StyledItemState,
  StyledItemTop,
  StyledSecondary,
  StyledUnreadIndicator,
} from '@/inconnect-messaging/components/InconnectMessagingInbox.styles';

type InconnectMessagingConversationListItemProps = {
  conversation: ConversationListItem;
  sender?: MessagingSender;
  recordLabel?: string;
  isSelected: boolean;
  onSelect: () => void;
};

export const InconnectMessagingConversationListItem = ({
  conversation,
  sender,
  recordLabel,
  isSelected,
  onSelect,
}: InconnectMessagingConversationListItemProps) => {
  const { t, i18n } = useLingui();

  return (
    <StyledItem
      type="button"
      isSelected={isSelected}
      isUnread={conversation.isUnread}
      aria-pressed={isSelected}
      onClick={onSelect}
    >
      <StyledItemTop>
        <StyledAddress isUnread={conversation.isUnread}>
          {conversation.externalAddress}
        </StyledAddress>
        <StyledItemState>
          {conversation.isUnread && (
            <StyledUnreadIndicator aria-label={t`Unread`} />
          )}
          {conversation.isFavorite && (
            <IconStar size={16} aria-label={t`Favorite`} />
          )}
          <StyledSecondary>
            {conversation.lastInboundAt &&
              new Intl.DateTimeFormat(i18n.locale, {
                dateStyle: 'short',
              }).format(new Date(conversation.lastInboundAt))}
          </StyledSecondary>
        </StyledItemState>
      </StyledItemTop>
      {conversation.isLinked && (
        <StyledConversationRecordLabel title={recordLabel}>
          {recordLabel ?? t`Linked conversation`}
        </StyledConversationRecordLabel>
      )}
      {(!conversation.isLinked || sender || conversation.isPending) && (
        <StyledItemMetadata>
          {!conversation.isLinked && (
            <StyledSecondary>{t`Unassigned`}</StyledSecondary>
          )}
          {sender && (
            <StyledSecondary>
              {sender.channelName} · {sender.name}
            </StyledSecondary>
          )}
          {conversation.isPending && (
            <Pill label={t`Pending`} Icon={IconClock} />
          )}
        </StyledItemMetadata>
      )}
    </StyledItem>
  );
};
