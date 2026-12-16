import { useCallback, useLayoutEffect, useRef } from 'react';

const NEAR_BOTTOM = 80;

type ScrollSnapshot = {
  fromBottom: number;
  earliestId?: string;
  latestId?: string;
  anchor?: { element: HTMLElement; offset: number };
};

const getMessageRows = (element: HTMLElement) =>
  Array.from(element.querySelectorAll<HTMLElement>('[data-message-id]'));

const readScroll = (
  element: HTMLElement,
  rows: HTMLElement[],
): ScrollSnapshot => {
  const viewportTop = element.getBoundingClientRect().top;
  const anchor = rows.find(
    (row) => row.getBoundingClientRect().bottom > viewportTop,
  );

  return {
    fromBottom: element.scrollHeight - element.clientHeight - element.scrollTop,
    earliestId: rows[0]?.dataset.messageId,
    latestId: rows.at(-1)?.dataset.messageId,
    anchor: anchor && {
      element: anchor,
      offset: anchor.getBoundingClientRect().top - viewportTop,
    },
  };
};

export const useInconnectMessagingHistoryScroll = (
  isHistoryVisible: boolean,
) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // The previous layout must survive DOM changes without causing a render.
  // oxlint-disable-next-line twenty/no-state-useref
  const snapshotRef = useRef<ScrollSnapshot | undefined>(undefined);
  // A fulfilled send may precede its history row. Keep this scroll command local to the DOM.
  // oxlint-disable-next-line twenty/no-state-useref
  const sentMessageIdRef = useRef<string | undefined>(undefined);

  const reconcileScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const rows = getMessageRows(element);
    const before = snapshotRef.current;
    const sentMessageIsPresent = rows.some(
      (row) =>
        sentMessageIdRef.current !== undefined &&
        row.dataset.messageId === sentMessageIdRef.current,
    );
    const latestChanged = before?.latestId !== rows.at(-1)?.dataset.messageId;
    const prepended =
      before?.earliestId !== rows[0]?.dataset.messageId && !latestChanged;

    if (
      !before ||
      sentMessageIsPresent ||
      (latestChanged && before.fromBottom < NEAR_BOTTOM) ||
      (!prepended && before.fromBottom <= 1)
    ) {
      const bottom = Math.max(0, element.scrollHeight - element.clientHeight);
      if (element.scrollTop !== bottom) element.scrollTop = bottom;
      if (sentMessageIsPresent) sentMessageIdRef.current = undefined;
    } else if (before.anchor && element.contains(before.anchor.element)) {
      const currentOffset =
        before.anchor.element.getBoundingClientRect().top -
        element.getBoundingClientRect().top;
      const displacement = currentOffset - before.anchor.offset;
      if (Math.abs(displacement) >= 1) element.scrollTop += displacement;
    }

    snapshotRef.current = readScroll(element, rows);
  }, []);

  useLayoutEffect(() => {
    if (isHistoryVisible) reconcileScroll();
  });

  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    const content = contentRef.current;
    if (!isHistoryVisible || !viewport || !content) return;

    const observer = new ResizeObserver(reconcileScroll);
    observer.observe(viewport);
    observer.observe(content);

    return () => observer.disconnect();
  }, [isHistoryVisible, reconcileScroll]);

  const rememberScroll = (element: HTMLElement) => {
    snapshotRef.current = readScroll(element, getMessageRows(element));
  };

  const scrollToAcceptedMessage = (messageId: string) => {
    sentMessageIdRef.current = messageId;
    reconcileScroll();
  };

  return { scrollRef, contentRef, rememberScroll, scrollToAcceptedMessage };
};
