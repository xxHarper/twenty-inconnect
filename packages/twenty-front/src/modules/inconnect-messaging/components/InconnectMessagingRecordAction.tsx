import { InconnectMessagingWorkspaceContext } from '@/inconnect-messaging/components/InconnectMessagingWorkspaceContext';
import {
  fetchContextualMessagingSenders,
  resolveExistingContextualMessagingConversation,
  type MessagingSender,
} from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { IconMessageCircle } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { PermissionFlagType } from '~/generated-metadata/graphql';

const StyledSenderSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  padding: ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledDialogActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
`;

type InconnectMessagingRecordActionProps = {
  objectMetadataId: string;
  recordId: string;
};

const AuthorizedMessagingRecordAction = ({
  objectMetadataId,
  recordId,
  onOpenFloating,
}: InconnectMessagingRecordActionProps & {
  onOpenFloating: (conversationId: string) => void;
}) => {
  const { t } = useLingui();
  const modalId = useId();
  const confirmButtonId = `${modalId}-open`;
  const cancelButtonId = `${modalId}-cancel`;
  const { openModal, closeModal } = useModal();
  const [senders, setSenders] = useState<MessagingSender[]>();
  const [dialog, setDialog] = useState<
    'sender' | 'no-senders' | 'unavailable'
  >();
  const [selectedSender, setSelectedSender] = useState('');
  const [pending, setPending] = useState(false);
  // Lock synchronously and cancel an outstanding resolver on close or removal.
  // oxlint-disable-next-line twenty/no-state-useref
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchContextualMessagingSenders(
      { objectMetadataId, recordId },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setSenders(result);
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
      requestRef.current?.abort();
      requestRef.current = null;
      closeModal(modalId);
    };
  }, [closeModal, modalId, objectMetadataId, recordId]);

  if (senders === undefined) return null;

  const closeDialog = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    setPending(false);
    setDialog(undefined);
    closeModal(modalId);
  };

  const open = async (senderId: string) => {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(true);

    try {
      const { conversationId } =
        await resolveExistingContextualMessagingConversation(
          { objectMetadataId, recordId },
          senderId,
          controller.signal,
        );
      if (controller.signal.aborted) return;
      setDialog(undefined);
      closeModal(modalId);
      onOpenFloating(conversationId);
    } catch {
      if (controller.signal.aborted) return;
      setDialog('unavailable');
      openModal(modalId);
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending(false);
      }
    }
  };

  const handleClick = () => {
    if (senders.length === 1) {
      void open(senders[0].id);
      return;
    }

    setSelectedSender('');
    setDialog(senders.length === 0 ? 'no-senders' : 'sender');
    openModal(modalId);
  };

  const handleDialogEnter = () => {
    const focusedId = document.activeElement?.id;
    if (dialog !== 'sender' || focusedId === cancelButtonId) {
      closeDialog();
    } else if (focusedId === confirmButtonId && selectedSender) {
      void open(selectedSender);
    }
  };

  return (
    <>
      <Button
        title={t`WhatsApp`}
        ariaLabel={t`WhatsApp`}
        Icon={IconMessageCircle}
        variant="secondary"
        size="small"
        disabled={pending}
        onClick={handleClick}
      />
      {dialog && (
        <ModalStatefulWrapper
          modalInstanceId={modalId}
          ariaLabel={t`WhatsApp`}
          onClose={closeDialog}
          onEnter={handleDialogEnter}
          trapFocus
          isClosable
          renderInDocumentBody
          autoHeight
          width="min(400px, 92vw)"
        >
          {dialog === 'sender' ? (
            <>
              <label
                htmlFor={`${modalId}-sender`}
              >{t`Select a WhatsApp sender`}</label>
              <StyledSenderSelect
                id={`${modalId}-sender`}
                aria-label={t`WhatsApp sender`}
                value={selectedSender}
                disabled={pending}
                onChange={(event) =>
                  setSelectedSender(event.currentTarget.value)
                }
              >
                <option value="">{t`Select a WhatsApp sender`}</option>
                {senders.map((sender) => (
                  <option key={sender.id} value={sender.id}>
                    {sender.channelName} · {sender.name} · {sender.number}
                  </option>
                ))}
              </StyledSenderSelect>
              <StyledDialogActions>
                <Button
                  id={cancelButtonId}
                  title={t`Cancel`}
                  variant="secondary"
                  onClick={closeDialog}
                />
                <Button
                  id={confirmButtonId}
                  title={t`Open conversation`}
                  disabled={!selectedSender || pending}
                  onClick={() => void open(selectedSender)}
                />
              </StyledDialogActions>
            </>
          ) : (
            <>
              {dialog === 'no-senders' ? (
                <p role="status">{t`There are no WhatsApp senders available for your account.`}</p>
              ) : (
                <p role="alert">{t`No existing WhatsApp conversation is available for this record and sender.`}</p>
              )}
              <StyledDialogActions>
                <Button
                  title={t`Close`}
                  variant="secondary"
                  onClick={closeDialog}
                />
              </StyledDialogActions>
            </>
          )}
        </ModalStatefulWrapper>
      )}
    </>
  );
};

export const InconnectMessagingRecordAction = ({
  objectMetadataId,
  recordId,
}: InconnectMessagingRecordActionProps) => {
  const workspace = useContext(InconnectMessagingWorkspaceContext);
  const canUseMessaging = useHasPermissionFlag(
    PermissionFlagType.INCONNECT_MESSAGING,
  );
  const canSend = useHasPermissionFlag(
    PermissionFlagType.SEND_INCONNECT_MESSAGING,
  );

  if (!workspace || !canUseMessaging || !canSend) return null;

  return (
    <AuthorizedMessagingRecordAction
      key={JSON.stringify([objectMetadataId, recordId])}
      objectMetadataId={objectMetadataId}
      recordId={recordId}
      onOpenFloating={workspace.openFloating}
    />
  );
};
