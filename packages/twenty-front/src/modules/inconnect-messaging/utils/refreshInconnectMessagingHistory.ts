import { mergeInconnectMessagingMessageConnections } from '@/inconnect-messaging/utils/mergeInconnectMessagingEdges';
import { type InconnectMessagingMessagesQuery } from '~/generated-metadata/graphql';

type History = NonNullable<
  InconnectMessagingMessagesQuery['inconnectMessagingMessages']
>;

export const refreshInconnectMessagingHistory = async ({
  current,
  pageSize,
  readPage,
}: {
  current: History;
  pageSize: number;
  readPage: (first: number, after?: string) => Promise<History | null>;
}): Promise<History | null> => {
  const oldest = current.edges.at(-1);
  let refreshed = await readPage(
    Math.min(100, Math.max(pageSize, current.edges.length)),
  );

  while (refreshed) {
    const { edges, pageInfo } = refreshed;
    const boundary = oldest
      ? edges.findIndex(
          ({ node }) =>
            node.id === oldest.node.id ||
            node.displayAt < oldest.node.displayAt,
        )
      : 0;
    const visibleCount = Math.max(boundary + 1, pageSize);

    if (boundary >= 0) {
      const visible = edges.slice(0, visibleCount);
      return {
        ...refreshed,
        edges: visible,
        pageInfo: {
          ...pageInfo,
          endCursor: visible.at(-1)?.cursor ?? null,
          hasNextPage: pageInfo.hasNextPage || visible.length < edges.length,
        },
        readThroughMessageId: visible.some(
          ({ node }) => node.id === refreshed?.readThroughMessageId,
        )
          ? refreshed.readThroughMessageId
          : null,
      };
    }
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) return refreshed;

    const next = await readPage(
      Math.min(100, Math.max(pageSize, current.edges.length - edges.length)),
      pageInfo.endCursor,
    );
    if (!next) return null;
    if (
      next.pageInfo.hasNextPage &&
      next.pageInfo.endCursor === pageInfo.endCursor
    ) {
      throw new Error('Message history cursor did not advance');
    }

    refreshed = mergeInconnectMessagingMessageConnections(refreshed, next);
  }

  return null;
};
