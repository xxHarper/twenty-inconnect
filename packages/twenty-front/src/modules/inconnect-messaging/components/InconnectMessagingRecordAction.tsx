import { INCONNECT_MESSAGING_PATH } from '@/inconnect-messaging/constants/InconnectMessagingPath';
import {
  fetchContextualMessagingSenders,
  openContextualMessagingConversation,
  type MessagingSender,
} from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconMessageCircle } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';
import { PermissionFlagType } from '~/generated-metadata/graphql';

export const InconnectMessagingRecordAction = ({
  objectMetadataId,
  recordId,
}: {
  objectMetadataId: string;
  recordId: string;
}) => {
  const { t } = useLingui();
  const navigate = useNavigate();
  const canUseMessaging = useHasPermissionFlag(
    PermissionFlagType.INCONNECT_MESSAGING,
  );
  const canSend = useHasPermissionFlag(
    PermissionFlagType.SEND_INCONNECT_MESSAGING,
  );
  const [senders, setSenders] = useState<MessagingSender[]>();
  const [choosing, setChoosing] = useState(false);
  const [selectedSender, setSelectedSender] = useState('');
  const [confirmSender, setConfirmSender] = useState<string>();
  const [pending, setPending] = useState<AbortController>();
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!canUseMessaging || !canSend) return;

    const controller = new AbortController();
    void fetchContextualMessagingSenders(
      { objectMetadataId, recordId },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setSenders(result);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [canUseMessaging, canSend, objectMetadataId, recordId]);

  useEffect(() => () => pending?.abort(), [pending]);

  if (!canUseMessaging || !canSend || senders === undefined) return null;

  const open = async (senderId: string, confirmLinkExisting?: true) => {
    if (pending) return;
    const controller = new AbortController();
    setPending(controller);
    setError(false);
    try {
      const result = await openContextualMessagingConversation(
        { objectMetadataId, recordId },
        senderId,
        controller.signal,
        confirmLinkExisting,
      );
      if (controller.signal.aborted) return;
      if ('requiresLinkConfirmation' in result) {
        setConfirmSender(senderId);
        setChoosing(false);
        return;
      }
      navigate(
        `${INCONNECT_MESSAGING_PATH}?conversation=${result.conversationId}`,
      );
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setPending(undefined);
    }
  };

  return (
    <div>
      <Button
        title={t`WhatsApp`}
        Icon={IconMessageCircle}
        variant="secondary"
        size="small"
        disabled={pending !== undefined || confirmSender !== undefined}
        onClick={() => {
          if (senders.length === 1) {
            void open(senders[0].id);
            return;
          }
          setChoosing(true);
        }}
      />
      {choosing && senders.length === 0 && (
        <p role="status">{t`There are no WhatsApp senders available for your account.`}</p>
      )}
      {choosing && senders.length > 1 && (
        <>
          <select
            aria-label={t`WhatsApp sender`}
            value={selectedSender}
            onChange={(event) => setSelectedSender(event.target.value)}
          >
            <option value="">{t`Select a WhatsApp sender`}</option>
            {senders.map((sender) => (
              <option key={sender.id} value={sender.id}>
                {sender.channelName} · {sender.name} · {sender.number}
              </option>
            ))}
          </select>
          <Button
            title={t`Open conversation`}
            disabled={!selectedSender || pending !== undefined}
            onClick={() => void open(selectedSender)}
          />
        </>
      )}
      {confirmSender && (
        <div>
          <p>{t`Link the existing unassigned conversation to this record?`}</p>
          <Button
            title={t`Link and open`}
            disabled={pending !== undefined}
            onClick={() => void open(confirmSender, true)}
          />
          <Button
            title={t`Cancel`}
            variant="tertiary"
            disabled={pending !== undefined}
            onClick={() => setConfirmSender(undefined)}
          />
        </div>
      )}
      {error && (
        <p role="alert">{t`The conversation could not be opened. Check the sender and the record, or review the existing conversation in Messaging.`}</p>
      )}
    </div>
  );
};
