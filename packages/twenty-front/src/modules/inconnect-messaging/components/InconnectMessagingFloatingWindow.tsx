import { useLingui } from '@lingui/react/macro';
import { useEffect, useRef } from 'react';
import {
  IconChevronDown,
  IconChevronUp,
  IconExternalLink,
  IconMessageCircle,
  IconX,
} from 'twenty-ui/icon';
import { IconButton } from 'twenty-ui/input';

import {
  StyledMessagingDock,
  StyledMessagingDockHeader,
  StyledMessagingOutlet,
  StyledMessagingUnreadDot,
  StyledMessagingUnreadStatus,
} from '@/inconnect-messaging/components/InconnectMessagingFloatingWindow.styles';

export type MessagingFloatingMode = 'closed' | 'minimized' | 'expanded';

type InconnectMessagingFloatingWindowProps = {
  mode: MessagingFloatingMode;
  hidden: boolean;
  hasUnread: boolean;
  setOutlet: (element: HTMLDivElement | null) => void;
  onOpen: () => void;
  onMinimize: () => void;
  onClose: () => void;
  onOpenInbox: () => void;
};

export const InconnectMessagingFloatingWindow = ({
  mode,
  hidden,
  hasUnread,
  setOutlet,
  onOpen,
  onMinimize,
  onClose,
  onOpenInbox,
}: InconnectMessagingFloatingWindowProps) => {
  const { t } = useLingui();
  const dockRef = useRef<HTMLElement>(null);
  const expanded = mode === 'expanded';
  const unreadLabel = t`Unread WhatsApp conversations`;
  const openLabel =
    mode === 'minimized' ? t`Restore WhatsApp` : t`Open floating WhatsApp`;

  useEffect(() => {
    if (expanded && !hidden) dockRef.current?.focus({ preventScroll: true });
  }, [expanded, hidden]);

  const handleCollapse = (action: () => void) => {
    dockRef.current?.focus({ preventScroll: true });
    action();
  };

  return (
    <StyledMessagingDock
      aria-label={t`Floating WhatsApp`}
      data-messaging-dock={mode}
      hidden={hidden}
      ref={dockRef}
      tabIndex={-1}
    >
      <StyledMessagingDockHeader>
        {mode !== 'closed' && <strong>{t`WhatsApp`}</strong>}
        {hasUnread && (
          <StyledMessagingUnreadDot aria-hidden title={unreadLabel} />
        )}
        {!expanded && (
          <span title={hasUnread ? `${openLabel}. ${unreadLabel}` : openLabel}>
            <IconButton
              Icon={mode === 'closed' ? IconMessageCircle : IconChevronUp}
              ariaLabel={hasUnread ? `${openLabel}. ${unreadLabel}` : openLabel}
              onClick={onOpen}
            />
          </span>
        )}
        {expanded && (
          <>
            <IconButton
              Icon={IconExternalLink}
              ariaLabel={t`Open in full Inbox`}
              onClick={onOpenInbox}
            />
            <IconButton
              Icon={IconChevronDown}
              ariaLabel={t`Minimize WhatsApp`}
              onClick={() => handleCollapse(onMinimize)}
            />
          </>
        )}
        {mode !== 'closed' && (
          <IconButton
            Icon={IconX}
            ariaLabel={t`Close WhatsApp`}
            onClick={() => handleCollapse(onClose)}
          />
        )}
      </StyledMessagingDockHeader>
      <StyledMessagingUnreadStatus role="status">
        {hasUnread ? unreadLabel : ''}
      </StyledMessagingUnreadStatus>
      <StyledMessagingOutlet ref={setOutlet} hidden={!expanded} />
    </StyledMessagingDock>
  );
};
