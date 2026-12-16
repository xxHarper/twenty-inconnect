import { mergeInconnectMessagingEdges } from '@/inconnect-messaging/utils/mergeInconnectMessagingEdges';
import {
  fetchMessagingChannelPage,
  type MessagingChannelPage,
  type MessagingConversationFilters,
} from '@/inconnect-messaging/utils/messagingChannelsApi';
import { useEffect, useState } from 'react';

type Snapshot = { key: string; page?: MessagingChannelPage; error?: boolean };

export const useMessagingChannelPage = ({
  enabled,
  channelId,
  senderId,
  workState,
  search,
  refresh,
}: MessagingConversationFilters & { enabled: boolean; refresh: number }) => {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [pagination, setPagination] = useState<AbortController>();
  const key = JSON.stringify([channelId, senderId, workState, search, refresh]);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    void fetchMessagingChannelPage(
      { channelId, senderId, workState, search },
      controller.signal,
    )
      .then((page) => {
        if (!controller.signal.aborted) setSnapshot({ key, page });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ key, error: true });
      });

    return () => controller.abort();
  }, [enabled, key, channelId, senderId, workState, search]);

  useEffect(() => () => pagination?.abort(), [pagination, key]);

  const loadMore = async (after: string) => {
    const controller = new AbortController();
    setPagination(controller);

    try {
      const page = await fetchMessagingChannelPage(
        { channelId, senderId, workState, search, after },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setSnapshot((current) =>
          current?.key === key && current.page
            ? { key, page: mergeInconnectMessagingEdges(current.page, page) }
            : current,
        );
      }
    } finally {
      setPagination((current) =>
        current === controller ? undefined : current,
      );
    }
  };

  return {
    data: snapshot?.key === key ? snapshot.page : undefined,
    error: snapshot?.key === key && snapshot.error === true,
    loading: enabled && snapshot?.key !== key,
    loadMore,
  };
};
