import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { StrictMode, useReducer } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { InconnectMessagingConversationView } from '@/inconnect-messaging/components/InconnectMessagingConversationView';
import {
  InconnectMessagingConversationDocument,
  MarkInconnectMessagingConversationReadDocument,
  MarkInconnectMessagingConversationUnreadDocument,
  SetInconnectMessagingConversationFavoriteDocument,
  SetInconnectMessagingConversationPendingDocument,
} from '~/generated-metadata/graphql';
import { messages } from '~/locales/generated/en';

const mockUseQuery = jest.fn();
const mockUseMutation = jest.fn();
const mockFetchMore = jest.fn();
const mockRefetchConversation = jest.fn();
const mockRefetchMessages = jest.fn();
const mockReadHistory = jest.fn();
const mockHistoryClient = { query: mockReadHistory };
let mockConversationLoading = false;

const mockOnUnavailable = jest.fn();
const mockOnWorkStateChanged = jest.fn();
const mockSetFavorite = jest.fn();
const mockSetPending = jest.fn();
const mockMarkRead = jest.fn();
const mockMarkUnread = jest.fn();
let mockConversation: {
  id: string;
  externalAddress: string;
  isLinked: boolean;
  isFavorite: boolean;
  isUnread: boolean;
  isPending: boolean;
  lastInboundAt: null;
  createdAt: string;
} | null = {
  id: 'conversation-1',
  externalAddress: '+15550001111',
  isLinked: true,
  isFavorite: false,
  isUnread: false,
  isPending: false,
  lastInboundAt: null,
  createdAt: '2026-09-14T12:00:00.000Z',
};
let mockMessages: {
  edges: {
    cursor: string;
    node: {
      id: string;
      direction: string;
      type: string;
      body: string;
      outboundState: string | null;
      displayAt: string;
      location: null;
      media: never[];
    };
  }[];
  pageInfo: { hasNextPage: boolean; endCursor: string };
  readThroughMessageId: string | null;
} | null;

jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
  useMutation: (...args: unknown[]) => mockUseMutation(...args),
}));
jest.mock(
  '@/inconnect-messaging/components/InconnectMessagingComposer',
  () => ({
    InconnectMessagingComposer: ({
      onAccepted,
    }: {
      onAccepted: (messageId: string) => void;
    }) => (
      <div>
        Composer
        <button onClick={() => onAccepted('message-7')}>
          Accept own message
        </button>
      </div>
    ),
  }),
);

beforeEach(() => {
  jest.clearAllMocks();
  mockRefetchConversation.mockResolvedValue({});
  mockRefetchMessages.mockResolvedValue({});
  mockConversationLoading = false;
  mockSetFavorite.mockImplementation(async ({ variables }) =>
    workStateResult('setInconnectMessagingConversationFavorite', {
      isFavorite: variables.favorite,
    }),
  );
  mockSetPending.mockImplementation(async ({ variables }) =>
    workStateResult('setInconnectMessagingConversationPending', {
      isPending: variables.pending,
    }),
  );
  mockMarkRead.mockImplementation(async () =>
    workStateResult('markInconnectMessagingConversationRead', {
      isUnread: false,
    }),
  );
  mockMarkUnread.mockImplementation(async () =>
    workStateResult('markInconnectMessagingConversationUnread', {
      isUnread: true,
    }),
  );
  mockReadHistory.mockImplementation(async () => ({
    data: { inconnectMessagingMessages: mockMessages },
  }));
  mockFetchMore.mockResolvedValue({
    data: {
      inconnectMessagingMessages: { pageInfo: { endCursor: 'cursor-2' } },
    },
  });
  mockConversation = {
    id: 'conversation-1',
    externalAddress: '+15550001111',
    isLinked: true,
    isFavorite: false,
    isUnread: false,
    isPending: false,
    lastInboundAt: null,
    createdAt: '2026-09-14T12:00:00.000Z',
  };
  mockMessages = {
    edges: [
      {
        cursor: 'cursor-1',
        node: {
          id: 'message-1',
          direction: 'INBOUND',
          type: 'TEXT',
          body: 'Authorized text',
          outboundState: null,
          displayAt: '2026-09-14T12:00:00.000Z',
          location: null,
          media: [],
        },
      },
    ],
    pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
    readThroughMessageId: 'message-1',
  };
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
  mockUseMutation.mockImplementation((mutation: unknown) => {
    if (mutation === SetInconnectMessagingConversationFavoriteDocument) {
      return [mockSetFavorite, { loading: false }];
    }
    if (mutation === SetInconnectMessagingConversationPendingDocument) {
      return [mockSetPending, { loading: false }];
    }
    if (mutation === MarkInconnectMessagingConversationUnreadDocument) {
      return [mockMarkUnread, { loading: false }];
    }
    if (mutation === MarkInconnectMessagingConversationReadDocument) {
      return [mockMarkRead, { loading: false }];
    }

    throw new Error('Unexpected mutation');
  });
  mockUseQuery.mockImplementation((query: unknown) => {
    const [, update] = useReducer((current: number) => current + 1, 0);
    if (query === InconnectMessagingConversationDocument) {
      return {
        data: { inconnectMessagingConversation: mockConversation },
        loading: mockConversationLoading,
        error: undefined,
        refetch: mockRefetchConversation,
        updateQuery: (
          apply: (
            data: { inconnectMessagingConversation: typeof mockConversation },
            options: {
              complete: true;
              previousData: {
                inconnectMessagingConversation: typeof mockConversation;
              };
            },
          ) =>
            | { inconnectMessagingConversation: typeof mockConversation }
            | undefined,
        ) => {
          const current = { inconnectMessagingConversation: mockConversation };
          const next = apply(current, {
            complete: true,
            previousData: current,
          });
          if (next) {
            mockConversation = next.inconnectMessagingConversation;
            update();
          }
        },
      };
    }

    return {
      data: { inconnectMessagingMessages: mockMessages },
      loading: false,
      error: undefined,
      fetchMore: mockFetchMore,
      refetch: mockRefetchMessages,
      client: mockHistoryClient,
      updateQuery: (
        apply: () => { inconnectMessagingMessages: typeof mockMessages },
      ) => {
        mockMessages = apply().inconnectMessagingMessages;
        update();
      },
    };
  });
  i18n.load(SOURCE_LOCALE, messages);
  i18n.activate(SOURCE_LOCALE);
});

const workStateResult = (
  field: string,
  overrides: { isFavorite?: boolean; isPending?: boolean; isUnread?: boolean },
) => ({
  data: {
    [field]: {
      conversationId: mockConversation?.id,
      isFavorite: mockConversation?.isFavorite,
      isPending: mockConversation?.isPending,
      isUnread: mockConversation?.isUnread,
      ...overrides,
    },
  },
});

const viewElement = (
  refreshNonce = 0,
  conversationId = 'conversation-1',
  onShowContext?: () => void,
  active = true,
) => (
  <StrictMode>
    <I18nProvider i18n={i18n}>
      <InconnectMessagingConversationView
        key={conversationId}
        active={active}
        conversationId={conversationId}
        refreshNonce={refreshNonce}
        onClose={jest.fn()}
        onUnavailable={mockOnUnavailable}
        showBack={false}
        realtimeUnavailable={false}
        onMessageAccepted={jest.fn()}
        onWorkStateChanged={mockOnWorkStateChanged}
        onShowContext={onShowContext}
      />
    </I18nProvider>
  </StrictMode>
);

const renderView = (refreshNonce = 0, onShowContext?: () => void) =>
  render(viewElement(refreshNonce, 'conversation-1', onShowContext));

const historyFixture = (
  ...messageIds: number[]
): NonNullable<typeof mockMessages> => ({
  edges: messageIds.toReversed().map((number) => ({
    cursor: 'cursor-' + number,
    node: {
      id: 'message-' + number,
      direction: number === 7 ? 'OUTBOUND' : 'INBOUND',
      type: 'TEXT',
      body: 'Message ' + number,
      outboundState: null,
      displayAt: new Date(Date.UTC(2026, 8, 14, 12, number)).toISOString(),
      location: null,
      media: [],
    },
  })),
  pageInfo: { hasNextPage: false, endCursor: 'cursor-' + messageIds[0] },
  readThroughMessageId: null,
});

const mockHistoryGeometry = (
  scroll: HTMLElement,
  extraHeight = new Map<string, number>(),
) => {
  const rows = () =>
    Array.from(scroll.querySelectorAll<HTMLElement>('[data-message-id]'));
  const height = (row: HTMLElement) =>
    100 + (extraHeight.get(row.dataset.messageId ?? '') ?? 0);
  const totalHeight = (elements: HTMLElement[]) =>
    elements.reduce((total, row) => total + height(row), 0);
  Object.defineProperties(scroll, {
    clientHeight: { configurable: true, value: 200 },
    scrollHeight: { configurable: true, get: () => totalHeight(rows()) },
  });
  const geometry = jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const elements = rows();
      const index = elements.indexOf(this);
      return index < 0
        ? new DOMRect(0, 0, 300, 200)
        : new DOMRect(
            0,
            totalHeight(elements.slice(0, index)) - scroll.scrollTop,
            300,
            height(this),
          );
    });
  return () => geometry.mockRestore();
};

const historyViewport = () => {
  const viewport = screen.getByText('Message 1').closest('[data-message-id]')
    ?.parentElement?.parentElement;
  if (!viewport) throw new Error('Missing history viewport');
  return viewport;
};

describe('InconnectMessagingConversationView', () => {
  it.each([
    { before: 140, after: 140 },
    { before: 385, after: 500 },
  ])(
    'anchors an inbound refresh at scrollTop $before',
    async ({ before, after }) => {
      mockMessages = historyFixture(1, 2, 3, 4, 5, 6);
      const view = renderView();
      const scroll = historyViewport();
      const restore = mockHistoryGeometry(scroll);
      try {
        scroll.scrollTop = before;
        fireEvent.scroll(scroll);
        mockConversationLoading = true;
        mockReadHistory.mockResolvedValueOnce({
          data: {
            inconnectMessagingMessages: historyFixture(1, 2, 3, 4, 5, 6, 8),
          },
        });
        view.rerender(viewElement(1));

        expect(historyViewport()).toBe(scroll);
        await screen.findByText('Message 8');
        expect(historyViewport()).toBe(scroll);
        expect(scroll.scrollTop).toBe(after);
      } finally {
        restore();
      }
    },
  );

  it('scrolls to the bottom only once its own accepted outbound is present', async () => {
    mockMessages = historyFixture(1, 2, 3, 4, 5, 6);
    const view = renderView();
    const scroll = historyViewport();
    const restore = mockHistoryGeometry(scroll);
    try {
      scroll.scrollTop = 140;
      fireEvent.scroll(scroll);
      fireEvent.click(
        screen.getByRole('button', { name: 'Accept own message' }),
      );
      expect(scroll.scrollTop).toBe(140);
      mockReadHistory.mockResolvedValueOnce({
        data: {
          inconnectMessagingMessages: historyFixture(1, 2, 3, 4, 5, 6, 7),
        },
      });
      view.rerender(viewElement(1));
      await screen.findByText('Message 7');
      expect(scroll.scrollTop).toBe(500);
    } finally {
      restore();
    }
  });

  it('keeps the visual anchor on a status-only refresh and after prepending history', async () => {
    mockMessages = {
      ...historyFixture(1, 2, 3, 4, 5, 7),
      pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
    };
    const view = renderView();
    const scroll = historyViewport();
    const restore = mockHistoryGeometry(scroll);
    try {
      scroll.scrollTop = 140;
      fireEvent.scroll(scroll);
      const [latest, ...rest] = mockMessages.edges;
      mockReadHistory.mockResolvedValueOnce({
        data: {
          inconnectMessagingMessages: {
            ...mockMessages,
            edges: [
              {
                ...latest,
                node: { ...latest.node, outboundState: 'DELIVERED' },
              },
              ...rest,
            ],
          },
        },
      });
      view.rerender(viewElement(1));
      await screen.findByText('Delivered');
      expect(scroll.scrollTop).toBe(140);

      mockFetchMore.mockImplementationOnce(async ({ updateQuery }) => {
        const next = updateQuery(
          { inconnectMessagingMessages: mockMessages },
          {
            fetchMoreResult: {
              inconnectMessagingMessages: historyFixture(-1, 0),
            },
          },
        );
        mockMessages = next.inconnectMessagingMessages;
        return { data: next };
      });
      fireEvent.click(
        screen.getByRole('button', { name: 'Load older messages' }),
      );
      await screen.findByText('Message 0');
      expect(scroll.scrollTop).toBe(340);

      mockReadHistory
        .mockResolvedValueOnce({
          data: {
            inconnectMessagingMessages: {
              ...historyFixture(1, 2, 3, 4, 5, 7, 8),
              pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
            },
          },
        })
        .mockResolvedValueOnce({
          data: { inconnectMessagingMessages: historyFixture(-1, 0) },
        });
      view.rerender(viewElement(2));
      await screen.findByText('Message 8');
      expect(screen.getByText('Message 0')).toBeVisible();
      expect(scroll.scrollTop).toBe(340);
      expect(mockReadHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          variables: {
            conversationId: 'conversation-1',
            paging: { first: 30, after: 'cursor-1' },
          },
        }),
      );
    } finally {
      restore();
    }
  });

  it('preserves the visible message when an attachment above it expands', () => {
    let emitResize: (() => void) | undefined;
    const resize = jest
      .spyOn(globalThis, 'ResizeObserver')
      .mockImplementation((callback) => {
        const observer = {
          observe: jest.fn(),
          unobserve: jest.fn(),
          disconnect: jest.fn(),
        };
        emitResize = () => callback([], observer);
        return observer;
      });
    mockMessages = historyFixture(1, 2, 3, 4, 5, 6);
    renderView();
    const scroll = historyViewport();
    const heights = new Map<string, number>();
    const restore = mockHistoryGeometry(scroll, heights);
    try {
      scroll.scrollTop = 140;
      fireEvent.scroll(scroll);
      heights.set('message-1', 80);
      act(() => emitResize?.());
      expect(scroll.scrollTop).toBe(220);
    } finally {
      restore();
      resize.mockRestore();
    }
  });

  it('uses the authorized mutation response for Favorite ON → OFF → ON in StrictMode', async () => {
    mockRefetchConversation.mockReturnValue(new Promise(() => undefined));
    renderView();

    for (const favorite of [true, false, true]) {
      const before = favorite ? 'Add to favorites' : 'Remove from favorites';
      const after = favorite ? 'Remove from favorites' : 'Add to favorites';
      fireEvent.click(screen.getByRole('button', { name: before }));
      const button = await screen.findByRole('button', { name: after });
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute(
        'data-accent',
        favorite ? 'blue' : 'default',
      );
    }

    expect(
      mockSetFavorite.mock.calls.map(([{ variables }]) => variables.favorite),
    ).toEqual([true, false, true]);
    expect(mockOnWorkStateChanged).toHaveBeenCalledTimes(3);
  });

  it('ignores a late Favorite snapshot after switching conversations', async () => {
    const result = workStateResult(
      'setInconnectMessagingConversationFavorite',
      { isFavorite: true },
    );
    let complete: (() => void) | undefined;
    mockSetFavorite.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = () => resolve(result);
        }),
    );
    const view = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(screen.getByRole('button', { name: 'Mark pending' })).toBeDisabled();

    mockConversation = { ...mockConversation!, id: 'conversation-2' };
    view.rerender(viewElement(0, 'conversation-2'));
    await act(async () => complete?.());
    const button = screen.getByRole('button', { name: 'Add to favorites' });
    expect(button).toBeEnabled();
    expect(mockRefetchConversation).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(
      await screen.findByRole('button', { name: 'Remove from favorites' }),
    ).toBeEnabled();
  });

  it('exposes an accessible context action when the compact layout requests it', () => {
    const onShowContext = jest.fn();
    renderView(0, onShowContext);

    fireEvent.click(screen.getByRole('button', { name: 'Show CRM context' }));

    expect(onShowContext).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Composer')).toBeInTheDocument();
  });

  it('renders authorized text and uses the older-message cursor', async () => {
    renderView();
    expect(screen.getByText('Authorized text')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Load older messages' }),
      );
    });
    expect(mockFetchMore).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          conversationId: 'conversation-1',
          paging: { first: 30, after: 'cursor-1' },
        },
      }),
    );
  });

  it('merges fetchMore read targets without losing or regressing the safe snapshot', async () => {
    renderView();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Load older messages' }),
      );
    });

    const updateQuery = mockFetchMore.mock.calls[0][0].updateQuery;
    const currentConnection = mockMessages!;
    const olderConnection = {
      ...currentConnection,
      edges: [
        {
          ...currentConnection.edges[0],
          cursor: 'cursor-older',
          node: { ...currentConnection.edges[0].node, id: 'message-delayed' },
        },
      ],
      pageInfo: { hasNextPage: false, endCursor: 'cursor-older' },
      readThroughMessageId: 'message-delayed',
    };

    const firstSafeTarget = updateQuery(
      {
        inconnectMessagingMessages: {
          ...currentConnection,
          readThroughMessageId: null,
        },
      },
      { fetchMoreResult: { inconnectMessagingMessages: olderConnection } },
    );

    expect(
      firstSafeTarget.inconnectMessagingMessages.readThroughMessageId,
    ).toBe('message-delayed');

    const preservedNewerTarget = updateQuery(
      {
        inconnectMessagingMessages: {
          ...currentConnection,
          readThroughMessageId: 'message-newer',
        },
      },
      { fetchMoreResult: { inconnectMessagingMessages: olderConnection } },
    );

    expect(
      preservedNewerTarget.inconnectMessagingMessages.readThroughMessageId,
    ).toBe('message-newer');
  });

  it('auto-reads a delayed inbound only after fetchMore presents its safe target', async () => {
    mockConversation = { ...mockConversation!, isUnread: true };
    mockMessages = { ...mockMessages!, readThroughMessageId: null };
    const view = renderView();

    expect(mockMarkRead).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Load older messages' }),
      );
    });

    const updateQuery = mockFetchMore.mock.calls[0][0].updateQuery;
    const delayedMessage = {
      ...mockMessages!.edges[0],
      cursor: 'cursor-delayed',
      node: { ...mockMessages!.edges[0].node, id: 'message-delayed' },
    };
    const mergedResult = updateQuery(
      { inconnectMessagingMessages: mockMessages },
      {
        fetchMoreResult: {
          inconnectMessagingMessages: {
            ...mockMessages!,
            edges: [delayedMessage],
            pageInfo: { hasNextPage: false, endCursor: 'cursor-delayed' },
            readThroughMessageId: 'message-delayed',
          },
        },
      },
    );

    mockMessages = mergedResult.inconnectMessagingMessages;
    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={0}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith({
        variables: {
          conversationId: 'conversation-1',
          throughMessageId: 'message-delayed',
        },
      });
    });
  });

  it('clears old content when the authorized lookup becomes null', () => {
    const view = renderView();
    expect(screen.getByText('Authorized text')).toBeInTheDocument();
    mockConversation = null;
    view.rerender(viewElement(1));
    expect(screen.queryByText('Authorized text')).not.toBeInTheDocument();
    expect(mockOnUnavailable).toHaveBeenCalled();
  });

  it('clears the visible history when an older page reports revoked access', async () => {
    mockFetchMore.mockRejectedValueOnce(
      new CombinedGraphQLErrors({
        data: null,
        errors: [{ message: 'denied', extensions: { code: 'FORBIDDEN' } }],
      }),
    );
    renderView();
    fireEvent.click(
      screen.getByRole('button', { name: 'Load older messages' }),
    );
    await waitFor(() => expect(mockOnUnavailable).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Authorized text')).not.toBeInTheDocument();
  });

  it('refetches both authorized reads on a realtime refresh', async () => {
    const view = renderView();
    await act(async () => view.rerender(viewElement(1)));
    expect(mockRefetchConversation).toHaveBeenCalled();
    expect(mockReadHistory).toHaveBeenCalled();
  });

  it('refetches only Conversation detail for a local CRM link refresh', () => {
    const view = renderView();
    mockRefetchConversation.mockClear();
    mockRefetchMessages.mockClear();

    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={0}
            conversationRefreshNonce={1}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );

    expect(mockRefetchConversation).toHaveBeenCalledTimes(1);
    expect(mockReadHistory).not.toHaveBeenCalled();
    expect(screen.getByText('Composer')).toBeInTheDocument();
  });

  it('toggles Favorite and Pending without sending a member identity', async () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    await waitFor(() => {
      expect(mockSetFavorite).toHaveBeenCalledWith({
        variables: { conversationId: 'conversation-1', favorite: true },
      });
    });
    await waitFor(() => expect(mockOnWorkStateChanged).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Mark pending' }));
    await waitFor(() => {
      expect(mockSetPending).toHaveBeenCalledWith({
        variables: { conversationId: 'conversation-1', pending: true },
      });
    });

    expect(JSON.stringify(mockSetFavorite.mock.calls)).not.toContain(
      'workspaceMember',
    );
    expect(JSON.stringify(mockSetPending.mock.calls)).not.toContain(
      'workspaceMember',
    );
  });

  it('unsets Favorite and clears shared Pending', async () => {
    mockConversation = {
      ...mockConversation!,
      isFavorite: true,
      isPending: true,
    };
    renderView();

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove from favorites' }),
    );
    await waitFor(() => {
      expect(mockSetFavorite).toHaveBeenCalledWith({
        variables: { conversationId: 'conversation-1', favorite: false },
      });
    });
    await waitFor(() => expect(mockOnWorkStateChanged).toHaveBeenCalled());
    mockOnWorkStateChanged.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Clear pending' }));
    await waitFor(() => {
      expect(mockSetPending).toHaveBeenCalledWith({
        variables: { conversationId: 'conversation-1', pending: false },
      });
    });
  });

  it('marks a visible unread Conversation through the server-provided Message snapshot', async () => {
    mockConversation = { ...mockConversation!, isUnread: true };
    renderView();

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith({
        variables: {
          conversationId: 'conversation-1',
          throughMessageId: 'message-1',
        },
      });
    });
    expect(mockMarkRead).not.toHaveBeenCalledWith({
      variables: { conversationId: 'conversation-1' },
    });
    await waitFor(() =>
      expect(mockOnWorkStateChanged).toHaveBeenCalledWith(undefined, true),
    );
  });

  it('does not auto-read a selected conversation while the workspace is parked', async () => {
    mockConversation = { ...mockConversation!, isUnread: true };
    const view = render(viewElement(0, 'conversation-1', undefined, false));

    await act(async () => {});
    expect(mockMarkRead).not.toHaveBeenCalled();

    view.rerender(viewElement(0, 'conversation-1', undefined, true));
    await waitFor(() => expect(mockMarkRead).toHaveBeenCalledTimes(1));
  });

  it('does not auto-read in a hidden tab and resumes when visible', async () => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    mockConversation = { ...mockConversation!, isUnread: true };
    renderView();

    expect(mockMarkRead).not.toHaveBeenCalled();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(() => expect(mockMarkRead).toHaveBeenCalledTimes(1));
  });

  it('does not auto-read a new inbound until its refreshed snapshot is loaded', async () => {
    const view = renderView();

    mockConversation = { ...mockConversation!, isUnread: true };
    mockMessages = {
      ...mockMessages!,
      readThroughMessageId: null,
    };
    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={1}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );
    expect(mockMarkRead).not.toHaveBeenCalled();

    mockMessages = {
      ...mockMessages,
      readThroughMessageId: 'message-2',
      edges: [
        ...mockMessages!.edges,
        {
          cursor: 'cursor-2',
          node: { ...mockMessages!.edges[0].node, id: 'message-2' },
        },
      ],
    };
    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={2}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith({
        variables: {
          conversationId: 'conversation-1',
          throughMessageId: 'message-2',
        },
      });
    });
  });

  it('keeps manual Unread suppressed until explicit Mark Read', async () => {
    const view = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as unread' }));
    await waitFor(() => expect(mockMarkUnread).toHaveBeenCalledTimes(1));

    mockConversation = { ...mockConversation!, isUnread: true };
    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={1}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );
    expect(mockMarkRead).not.toHaveBeenCalled();

    mockMessages = {
      ...mockMessages!,
      readThroughMessageId: 'message-2',
      edges: [
        ...mockMessages!.edges,
        {
          ...mockMessages!.edges[0],
          cursor: 'cursor-2',
          node: { ...mockMessages!.edges[0].node, id: 'message-2' },
        },
      ],
    };
    view.rerender(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-1"
            refreshNonce={2}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );
    expect(mockMarkRead).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith({
        variables: { conversationId: 'conversation-1' },
      });
    });
  });

  it('shows a safe error and restores actions after an ordinary mutation failure', async () => {
    mockSetFavorite.mockRejectedValueOnce(
      new Error('internal provider detail'),
    );
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not update conversation. Try again.',
    );
    expect(
      screen.getByRole('button', { name: 'Add to favorites' }),
    ).toBeEnabled();
    expect(
      screen.queryByText('internal provider detail'),
    ).not.toBeInTheDocument();
    expect(mockOnUnavailable).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(
      await screen.findByRole('button', { name: 'Remove from favorites' }),
    ).toBeEnabled();
  });

  it.each(['NOT_FOUND', 'FORBIDDEN', 'UNAUTHENTICATED'])(
    'uses the unavailable flow for a %s mutation failure',
    async (code) => {
      mockSetPending.mockRejectedValue(
        new CombinedGraphQLErrors({
          data: null,
          errors: [
            {
              message: 'sensitive internal detail',
              extensions: { code },
            },
          ],
        }),
      );
      renderView();

      fireEvent.click(screen.getByRole('button', { name: 'Mark pending' }));

      await waitFor(() => expect(mockOnUnavailable).toHaveBeenCalledTimes(1));
      expect(
        screen.queryByText('sensitive internal detail'),
      ).not.toBeInTheDocument();
    },
  );

  it('resumes auto-read after leaving and re-entering a manually unread Conversation', async () => {
    const view = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as unread' }));
    await waitFor(() => expect(mockMarkUnread).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mockOnWorkStateChanged).toHaveBeenCalledWith(undefined, true),
    );
    view.unmount();

    mockMarkRead.mockClear();
    mockConversation = { ...mockConversation!, isUnread: true };
    renderView();

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith({
        variables: {
          conversationId: 'conversation-1',
          throughMessageId: 'message-1',
        },
      });
    });
  });

  it('serializes a newer auto-read snapshot behind the in-flight action', async () => {
    const first = workStateResult('markInconnectMessagingConversationRead', {
      isUnread: true,
    });
    let resolveOlder: (() => void) | undefined;
    mockMarkRead.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOlder = () => resolve(first);
        }),
    );
    mockConversation = { ...mockConversation!, isUnread: true };
    const view = renderView();
    await waitFor(() => expect(resolveOlder).toBeDefined());

    mockMessages = {
      ...mockMessages!,
      readThroughMessageId: 'message-2',
      edges: [
        {
          cursor: 'cursor-2',
          node: { ...mockMessages!.edges[0].node, id: 'message-2' },
        },
        ...mockMessages!.edges,
      ],
    };
    view.rerender(viewElement());
    expect(mockMarkRead).toHaveBeenCalledTimes(1);

    await act(async () => resolveOlder?.());
    await waitFor(() =>
      expect(mockMarkRead).toHaveBeenLastCalledWith({
        variables: {
          conversationId: 'conversation-1',
          throughMessageId: 'message-2',
        },
      }),
    );
    expect(mockMarkRead).toHaveBeenCalledTimes(2);
  });

  it('does not let an auto-read result update a newly selected Conversation', async () => {
    let resolveAutoRead: (() => void) | undefined;

    mockMarkRead.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAutoRead = () => resolve({});
        }),
    );
    mockConversation = { ...mockConversation!, isUnread: true };
    const firstView = renderView();
    await waitFor(() => expect(resolveAutoRead).toBeDefined());
    firstView.unmount();

    mockConversation = {
      ...mockConversation!,
      id: 'conversation-2',
      isUnread: false,
    };
    mockOnWorkStateChanged.mockClear();
    mockRefetchConversation.mockClear();

    render(
      <StrictMode>
        <I18nProvider i18n={i18n}>
          <InconnectMessagingConversationView
            key={mockConversation?.id ?? 'conversation-1'}
            conversationId="conversation-2"
            refreshNonce={0}
            onClose={jest.fn()}
            onUnavailable={mockOnUnavailable}
            showBack={false}
            realtimeUnavailable={false}
            onMessageAccepted={jest.fn()}
            onWorkStateChanged={mockOnWorkStateChanged}
          />
        </I18nProvider>
      </StrictMode>,
    );

    await act(async () => resolveAutoRead?.());
    expect(mockRefetchConversation).not.toHaveBeenCalled();
    expect(mockOnWorkStateChanged).not.toHaveBeenCalled();
  });
});
