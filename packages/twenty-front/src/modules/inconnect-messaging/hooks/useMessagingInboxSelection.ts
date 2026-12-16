import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';

export const useMessagingInboxSelection = () => {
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
  return { selectedId, setSelectedId };
};
