import { type MessagingSender } from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useCallback, useEffect } from 'react';
import { useMediaQuery } from 'react-responsive';

import { InconnectMessagingConversationContextPanel } from '@/inconnect-messaging/components/InconnectMessagingConversationContextPanel';
import { InconnectMessagingConversationView } from '@/inconnect-messaging/components/InconnectMessagingConversationView';
import { type InconnectMessagingWorkStateGate } from '@/inconnect-messaging/hooks/useInconnectMessagingConversationWorkState';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

const CONTEXT_PANEL_MINIMUM_VIEWPORT = 1100;

type InconnectMessagingConversationWorkspaceProps = {
  conversationId: string;
  sender?: MessagingSender;
  bindUploadToConversation?: boolean;
  refreshNonce: number;
  conversationRefreshNonce: number;
  contextRefreshNonce: number;
  isMobile: boolean;
  compact?: boolean;
  active?: boolean;
  resumeRevision?: number;
  realtimeUnavailable: boolean;
  onClose: () => void;
  onUnavailable: (conversationId: string) => void;
  onMessageAccepted: (conversationId: string) => void;
  workStateGate: InconnectMessagingWorkStateGate;
  onWorkStateChanged: (
    conversationId: string,
    refreshDetail?: boolean,
    unreadChanged?: boolean,
  ) => void;
  onConversationLinked: (conversationId: string) => void;
};

export const InconnectMessagingConversationWorkspace = ({
  conversationId,
  sender,
  bindUploadToConversation,
  refreshNonce,
  conversationRefreshNonce,
  contextRefreshNonce,
  isMobile,
  compact = false,
  active = true,
  resumeRevision = 0,
  realtimeUnavailable,
  onClose,
  onUnavailable,
  onMessageAccepted,
  workStateGate,
  onWorkStateChanged,
  onConversationLinked,
}: InconnectMessagingConversationWorkspaceProps) => {
  const isCompactContextViewport = useMediaQuery({
    query: `(max-width: ${CONTEXT_PANEL_MINIMUM_VIEWPORT}px)`,
  });
  const usesContextModal = isMobile || isCompactContextViewport;
  const { openModal, closeModal } = useModal();
  const modalInstanceId = `inconnect-messaging-context-${conversationId}`;

  const closeContext = useCallback(() => {
    closeModal(modalInstanceId);
  }, [closeModal, modalInstanceId]);

  useEffect(() => {
    if (!active) closeContext();
    return closeContext;
  }, [active, closeContext]);

  const handleClose = useCallback(() => {
    closeContext();
    onClose();
  }, [closeContext, onClose]);

  const handleUnavailable = useCallback(() => {
    closeContext();
    onUnavailable(conversationId);
  }, [closeContext, conversationId, onUnavailable]);

  return (
    <>
      <InconnectMessagingConversationView
        conversationId={conversationId}
        sender={sender}
        bindUploadToConversation={bindUploadToConversation}
        refreshNonce={refreshNonce}
        conversationRefreshNonce={conversationRefreshNonce}
        onClose={handleClose}
        onUnavailable={handleUnavailable}
        showBack={isMobile}
        active={active}
        compact={compact}
        resumeRevision={resumeRevision}
        realtimeUnavailable={realtimeUnavailable}
        onMessageAccepted={() => onMessageAccepted(conversationId)}
        workStateGate={workStateGate}
        onWorkStateChanged={(refreshDetail, unreadChanged) =>
          onWorkStateChanged(conversationId, refreshDetail, unreadChanged)
        }
        onShowContext={
          usesContextModal ? () => openModal(modalInstanceId) : undefined
        }
      />
      <InconnectMessagingConversationContextPanel
        conversationId={conversationId}
        refreshNonce={contextRefreshNonce}
        active={active}
        displayMode={usesContextModal ? 'modal' : 'desktop'}
        modalInstanceId={modalInstanceId}
        onUnavailable={handleUnavailable}
        onConversationLinked={onConversationLinked}
      />
    </>
  );
};
