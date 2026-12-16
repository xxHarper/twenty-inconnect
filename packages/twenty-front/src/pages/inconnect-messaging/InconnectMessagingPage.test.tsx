import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from 'twenty-ui/theme-constants';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { InconnectMessagingPage } from '~/pages/inconnect-messaging/InconnectMessagingPage';
import { messages } from '~/locales/generated/en';

const mockUseQuery = jest.fn();
const mockFetchSenderDirectory = jest.fn();
const mockFetchChannelPage = jest.fn();
const mockFetchConversationSender = jest.fn();

jest.mock('@/inconnect-messaging/utils/messagingChannelsApi', () => ({
  fetchMessagingSenderDirectory: (...args: unknown[]) =>
    mockFetchSenderDirectory(...args),
  fetchMessagingChannelPage: (...args: unknown[]) =>
    mockFetchChannelPage(...args),
  fetchMessagingConversationSender: (...args: unknown[]) =>
    mockFetchConversationSender(...args),
}));
const mockFetchMore = jest.fn();
const mockRefetch = jest.fn();
const mockUseHasPermissionFlag = jest.fn();
let mockIsMobile = false;
let mockIsContextCompact = false;
let mockSseClient: { subscribe: jest.Mock } | null = null;
const mockOpenModal = jest.fn();
const mockCloseModal = jest.fn();
const mockContextUnavailableCallbacks = new Map<string, () => void>();
const mockContextLinkCallbacks = new Map<
  string,
  (conversationId: string) => void
>();

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => undefined,
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));
jest.mock('@/settings/roles/hooks/useHasPermissionFlag', () => ({
  useHasPermissionFlag: () => mockUseHasPermissionFlag(),
}));
jest.mock('@/ui/utilities/responsive/hooks/useIsMobile', () => ({
  useIsMobile: () => mockIsMobile,
}));
jest.mock('react-responsive', () => ({
  useMediaQuery: () => mockIsContextCompact,
}));
jest.mock('@/ui/layout/modal/hooks/useModal', () => ({
  useModal: () => ({ openModal: mockOpenModal, closeModal: mockCloseModal }),
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: () => mockSseClient,
}));
jest.mock('@/ui/layout/page/components/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
jest.mock(
  '@/inconnect-messaging/components/InconnectMessagingConversationView',
  () => ({
    InconnectMessagingConversationView: ({
      conversationId,
      refreshNonce,
      conversationRefreshNonce,
      onClose,
      onWorkStateChanged,
      onShowContext,
    }: {
      conversationId: string;
      refreshNonce: number;
      conversationRefreshNonce: number;
      onClose: () => void;
      onWorkStateChanged: () => void;
      onShowContext?: () => void;
    }) => (
      <div>
        <span>{`Selected ${conversationId} refresh ${refreshNonce}`}</span>
        <span>{`Conversation detail refresh ${conversationRefreshNonce}`}</span>
        <button onClick={onClose}>Back to conversations</button>
        <button onClick={onWorkStateChanged}>Finish Favorite mutation</button>
        {onShowContext && (
          <button onClick={onShowContext}>Show CRM context</button>
        )}
      </div>
    ),
  }),
);
jest.mock(
  '@/inconnect-messaging/components/InconnectMessagingConversationContextPanel',
  () => ({
    InconnectMessagingConversationContextPanel: ({
      conversationId,
      refreshNonce,
      displayMode,
      onUnavailable,
      onConversationLinked,
    }: {
      conversationId: string;
      refreshNonce: number;
      displayMode: string;
      onUnavailable: () => void;
      onConversationLinked: (conversationId: string) => void;
    }) => {
      mockContextLinkCallbacks.set(conversationId, onConversationLinked);
      mockContextUnavailableCallbacks.set(conversationId, onUnavailable);

      return (
        <div>
          <span>{`Context ${conversationId} refresh ${refreshNonce} mode ${displayMode}`}</span>
          <button onClick={onUnavailable}>Lose context access</button>
          <button onClick={() => onConversationLinked(conversationId)}>
            Complete CRM link
          </button>
        </div>
      );
    },
  }),
);
jest.mock('use-debounce', () => ({
  useDebouncedCallback: jest.requireActual<{
    useDebouncedCallback: unknown;
  }>('use-debounce').useDebouncedCallback,
  useDebounce: (value: string) => [value],
}));

const conversation = {
  id: '11111111-1111-4111-8111-111111111111',
  externalAddress: '+15550001111',
  isLinked: false,
  isFavorite: false,
  isUnread: false,
  isPending: false,
  lastInboundAt: '2026-09-14T12:00:00.000Z',
  createdAt: '2026-09-14T12:00:00.000Z',
};

const setConversations = (
  edges = [{ cursor: 'cursor-1', node: conversation }],
  hasNextPage = false,
) => {
  mockUseQuery.mockReturnValue({
    data: {
      inconnectMessagingConversations: {
        edges,
        pageInfo: { hasNextPage, endCursor: 'cursor-1' },
      },
    },
    loading: false,
    error: undefined,
    fetchMore: mockFetchMore,
    refetch: mockRefetch,
  });
};

const renderPage = (colorScheme: 'light' | 'dark' = 'light') => {
  i18n.load(SOURCE_LOCALE, messages);
  i18n.activate(SOURCE_LOCALE);
  return render(
    <I18nProvider i18n={i18n}>
      <ThemeProvider colorScheme={colorScheme} applyToRoot={false}>
        <MemoryRouter>
          <InconnectMessagingPage />
        </MemoryRouter>
      </ThemeProvider>
    </I18nProvider>,
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  mockContextLinkCallbacks.clear();
  mockContextUnavailableCallbacks.clear();
  mockRefetch.mockResolvedValue({});
  mockFetchConversationSender.mockResolvedValue(null);
  mockFetchSenderDirectory.mockImplementation(
    () => new Promise(() => undefined),
  );
  mockIsMobile = false;
  mockIsContextCompact = false;
  mockSseClient = null;
  mockUseHasPermissionFlag.mockReturnValue(true);
  setConversations();
});

describe('InconnectMessagingPage', () => {
  it('passes eligible channel and sender choices to the counted inbox endpoint', async () => {
    const sender = {
      id: '33333333-3333-4333-8333-333333333333',
      channelId: '44444444-4444-4444-8444-444444444444',
      channelName: 'Digital',
      name: 'WhatsApp Development',
      number: '+12025550101',
      inboundReady: true,
      outboundReady: true,
      canSend: true,
    };
    mockFetchSenderDirectory.mockResolvedValue({
      activated: true,
      senders: [sender],
    });
    mockFetchChannelPage.mockResolvedValue({
      edges: [
        { cursor: 'cursor-1', node: { ...conversation, senderId: sender.id } },
      ],
      pageInfo: { hasNextPage: false, endCursor: 'cursor-1' },
    });

    renderPage();
    fireEvent.change(
      await screen.findByRole('combobox', { name: 'Filter by channel' }),
      { target: { value: sender.channelId } },
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Filter by sender' }),
      { target: { value: sender.id } },
    );

    await waitFor(() =>
      expect(mockFetchChannelPage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          channelId: sender.channelId,
          senderId: sender.id,
          workState: 'ALL',
        }),
        expect.any(AbortSignal),
      ),
    );
    expect(
      await screen.findByText('Digital · WhatsApp Development'),
    ).toBeVisible();
  });
  it('keeps themed native selectors, active filters and selection on a Favorite refresh', async () => {
    const sender = {
      id: '33333333-3333-4333-8333-333333333333',
      channelId: '44444444-4444-4444-8444-444444444444',
      channelName: 'Digital',
      name: 'WhatsApp Development',
      number: '+12025550101',
    };
    let isFavorite = true;
    mockFetchSenderDirectory.mockResolvedValue({
      activated: true,
      senders: [sender],
    });
    mockFetchChannelPage.mockImplementation(async ({ workState, after }) => {
      const included = workState !== 'FAVORITES' || isFavorite;
      return {
        edges:
          included && !after
            ? [
                {
                  cursor: 'cursor-1',
                  node: { ...conversation, isFavorite, senderId: sender.id },
                },
              ]
            : [],
        pageInfo: { hasNextPage: included && !after, endCursor: 'cursor-1' },
      };
    });

    renderPage('dark');
    const channels = await screen.findByRole('combobox', {
      name: 'Filter by channel',
    });
    const senders = screen.getByRole('combobox', { name: 'Filter by sender' });
    expect(channels).toHaveStyle({ colorScheme: 'dark' });
    expect(senders).toHaveStyle({ colorScheme: 'dark' });
    channels.focus();
    expect(channels).toHaveFocus();
    expect(
      within(channels).getByRole('option', { name: 'All channels' }),
    ).toBeInTheDocument();
    expect(
      within(senders).getByRole('option', { name: 'All senders' }),
    ).toBeInTheDocument();
    fireEvent.change(channels, { target: { value: sender.channelId } });
    fireEvent.change(senders, { target: { value: sender.id } });
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'pilot' },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Favorites' }));

    const row = await screen.findByRole('button', { name: /\+15550001111/ });
    fireEvent.click(row);
    fireEvent.click(
      screen.getByRole('button', { name: 'Load more conversations' }),
    );
    const filter = {
      channelId: sender.channelId,
      senderId: sender.id,
      search: 'pilot',
      workState: 'FAVORITES',
    };
    await waitFor(() =>
      expect(mockFetchChannelPage).toHaveBeenCalledWith(
        { ...filter, after: 'cursor-1' },
        expect.any(AbortSignal),
      ),
    );

    isFavorite = false;
    fireEvent.click(
      screen.getByRole('button', { name: 'Finish Favorite mutation' }),
    );
    await waitFor(() =>
      expect(mockFetchChannelPage).toHaveBeenLastCalledWith(
        filter,
        expect.any(AbortSignal),
      ),
    );
    expect(
      screen.queryByRole('button', { name: /\+15550001111/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Selected ' + conversation.id + ' refresh 0'),
    ).toBeVisible();
  });

  it('shows authorized conversations and selects one', () => {
    renderPage();
    expect(screen.queryByText(/Context conversation-/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    expect(
      screen.getByText(
        'Selected 11111111-1111-4111-8111-111111111111 refresh 0',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode desktop',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
  });

  it('replaces the selected context immediately when switching Conversations', () => {
    setConversations([
      { cursor: 'cursor-1', node: conversation },
      {
        cursor: 'cursor-2',
        node: {
          ...conversation,
          id: '22222222-2222-4222-8222-222222222222',
          externalAddress: '+15550002222',
        },
      },
    ]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    expect(
      screen.getByText(/Context 11111111-1111-4111-8111-111111111111/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /\+15550002222/ }));

    expect(
      screen.queryByText(/Context 11111111-1111-4111-8111-111111111111/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Context 22222222-2222-4222-8222-222222222222/),
    ).toBeInTheDocument();
  });

  it('keeps the new selection when the old workspace reports access loss', () => {
    const other = {
      ...conversation,
      id: '22222222-2222-4222-8222-222222222222',
      externalAddress: '+15550002222',
    };
    setConversations([
      { cursor: 'cursor-1', node: conversation },
      { cursor: 'cursor-2', node: other },
    ]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    const reportOldAccessLoss = mockContextUnavailableCallbacks.get(
      conversation.id,
    );
    fireEvent.click(screen.getByRole('button', { name: /\+15550002222/ }));
    act(() => reportOldAccessLoss?.());
    expect(
      screen.getByText('Selected ' + other.id + ' refresh 0'),
    ).toBeVisible();
  });

  it('shows an empty state and searches through the query variables', () => {
    setConversations([]);
    renderPage();
    expect(screen.getByText('No conversations yet.')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'Alex' },
    });
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: 'Alex',
          workState: 'ALL',
          paging: { first: 30 },
        },
      }),
    );
    expect(
      screen.getByText('No conversations match your search in this view.'),
    ).toBeInTheDocument();
  });

  it('requests the next authorized cursor page', async () => {
    setConversations(undefined, true);
    renderPage();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Load more conversations' }),
      );
    });
    expect(mockFetchMore).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          search: null,
          workState: 'ALL',
          paging: { first: 30, after: 'cursor-1' },
        },
      }),
    );
  });

  it('hides messaging for a user without the functional flag', () => {
    mockUseHasPermissionFlag.mockReturnValue(false);
    renderPage();
    expect(screen.queryByText('+15550001111')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Messaging is unavailable.',
    );
  });

  it('uses a back control on a narrow layout', () => {
    mockIsMobile = true;
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to conversations' }),
    );
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
  });

  it('opens CRM context in the compact interaction without replacing the chat', () => {
    mockIsMobile = true;
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Show CRM context' }));

    expect(mockOpenModal).toHaveBeenCalledWith(
      'inconnect-messaging-context-11111111-1111-4111-8111-111111111111',
    );
    expect(
      screen.getByText(
        'Selected 11111111-1111-4111-8111-111111111111 refresh 0',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode modal',
      ),
    ).toBeInTheDocument();
  });

  it('clears selection and context when context access is lost', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));

    fireEvent.click(
      screen.getByRole('button', { name: 'Lose context access' }),
    );

    expect(
      screen.queryByText(/Selected conversation-/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Context conversation-/)).not.toBeInTheDocument();
    expect(mockCloseModal).toHaveBeenCalledWith(
      'inconnect-messaging-context-11111111-1111-4111-8111-111111111111',
    );
    expect(
      screen.getAllByText(
        'Conversation is unavailable or you no longer have access.',
      ),
    ).not.toHaveLength(0);
  });

  it('ignores completion from a disposed subscription but reports completion of the active one', async () => {
    const subscribe = jest.fn(
      (_query, handlers: { complete: () => void }) => () =>
        void Promise.resolve().then(handlers.complete),
    );
    mockSseClient = { subscribe };

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    await act(async () => {});

    expect(subscribe).toHaveBeenCalledTimes(2);
    const unavailable = /Live updates are temporarily unavailable/;
    expect(screen.queryByText(unavailable)).not.toBeInTheDocument();

    act(() => subscribe.mock.calls[1][1].complete());
    expect(screen.getAllByText(unavailable).length).toBeGreaterThan(0);
  });

  it('coalesces duplicate creation hints and refetches the selected conversation', () => {
    jest.useFakeTimers();
    let next:
      | ((result: {
          data: {
            onInconnectMessagingEvent: {
              eventId: string;
              eventType: string;
              conversationId: string;
            };
          };
        }) => void)
      | undefined;
    mockSseClient = {
      subscribe: jest.fn((_query, handlers) => {
        next = handlers.next;
        return jest.fn();
      }),
    };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    act(() => {
      next?.({
        data: {
          onInconnectMessagingEvent: {
            eventId: 'one',
            eventType: 'MESSAGE_CREATED',
            conversationId: '11111111-1111-4111-8111-111111111111',
          },
        },
      });
      next?.({
        data: {
          onInconnectMessagingEvent: {
            eventId: 'one',
            eventType: 'MESSAGE_CREATED',
            conversationId: '11111111-1111-4111-8111-111111111111',
          },
        },
      });
      jest.advanceTimersByTime(150);
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(
        'Selected 11111111-1111-4111-8111-111111111111 refresh 1',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Conversation detail refresh 0'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode desktop',
      ),
    ).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('refetches the list and selected Conversation for a shared update hint', () => {
    jest.useFakeTimers();
    let next:
      | ((result: {
          data: {
            onInconnectMessagingEvent: {
              eventId: string;
              eventType: string;
              conversationId: string;
            };
          };
        }) => void)
      | undefined;
    mockSseClient = {
      subscribe: jest.fn((_query, handlers) => {
        next = handlers.next;
        return jest.fn();
      }),
    };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));

    act(() => {
      next?.({
        data: {
          onInconnectMessagingEvent: {
            eventId: 'shared-update',
            eventType: 'CONVERSATION_UPDATED',
            conversationId: '11111111-1111-4111-8111-111111111111',
          },
        },
      });
      jest.advanceTimersByTime(150);
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(
        'Selected 11111111-1111-4111-8111-111111111111 refresh 1',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode desktop',
      ),
    ).toBeInTheDocument();
    jest.useRealTimers();
  });

  it.each(['MESSAGE_STATUS_CHANGED', 'MESSAGE_UPDATED'])(
    'refreshes only the selected conversation for a %s hint',
    (eventType) => {
      jest.useFakeTimers();
      let next:
        | ((result: {
            data: {
              onInconnectMessagingEvent: {
                eventId: string;
                eventType: string;
                conversationId: string;
              };
            };
          }) => void)
        | undefined;
      mockSseClient = {
        subscribe: jest.fn((_query, handlers) => {
          next = handlers.next;
          return jest.fn();
        }),
      };
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
      act(() => {
        next?.({
          data: {
            onInconnectMessagingEvent: {
              eventId: 'two',
              eventType,
              conversationId: '11111111-1111-4111-8111-111111111111',
            },
          },
        });
        jest.advanceTimersByTime(150);
      });
      expect(mockRefetch).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          'Selected 11111111-1111-4111-8111-111111111111 refresh 1',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode desktop',
        ),
      ).toBeInTheDocument();
      jest.useRealTimers();
    },
  );

  it('refetches on reconnect without replacing the active search or filter', () => {
    jest.useFakeTimers();
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Pending' }));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'alice' },
    });
    act(() => {
      window.dispatchEvent(new Event('sse-client-reconnected'));
      jest.advanceTimersByTime(150);
    });
    expect(mockRefetch).toHaveBeenCalledWith();
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: 'alice',
          workState: 'PENDING',
          paging: { first: 30 },
        },
      }),
    );
    jest.useRealTimers();
  });

  it('refreshes only the selected CRM context on reconnect', () => {
    jest.useFakeTimers();
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));

    act(() => {
      window.dispatchEvent(new Event('sse-client-reconnected'));
      jest.advanceTimersByTime(150);
    });

    expect(
      screen.getByText(
        'Context 11111111-1111-4111-8111-111111111111 refresh 1 mode desktop',
      ),
    ).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('refetches the active list and selected detail after a local CRM link', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Pending' }));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'alice' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Complete CRM link' }));

    expect(mockRefetch).toHaveBeenCalledWith();
    expect(
      screen.getByText(
        'Selected 11111111-1111-4111-8111-111111111111 refresh 0',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Conversation detail refresh 1'),
    ).toBeInTheDocument();
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: 'alice',
          workState: 'PENDING',
          paging: { first: 30 },
        },
      }),
    );
  });

  it('does not refresh Conversation B detail for a late link completion from A', () => {
    setConversations([
      { cursor: 'cursor-1', node: conversation },
      {
        cursor: 'cursor-2',
        node: {
          ...conversation,
          id: '22222222-2222-4222-8222-222222222222',
          externalAddress: '+15550002222',
        },
      },
    ]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
    const completeConversationALink = mockContextLinkCallbacks.get(
      '11111111-1111-4111-8111-111111111111',
    );

    fireEvent.click(screen.getByRole('button', { name: /\+15550002222/ }));
    act(() =>
      completeConversationALink?.('11111111-1111-4111-8111-111111111111'),
    );

    expect(mockRefetch).toHaveBeenCalledWith();
    expect(
      screen.getByText(
        'Selected 22222222-2222-4222-8222-222222222222 refresh 0',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Conversation detail refresh 0'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Context 22222222-2222-4222-8222-222222222222 refresh 0/,
      ),
    ).toBeVisible();
    expect(
      screen.queryByText(/11111111-1111-4111-8111-111111111111/),
    ).not.toBeInTheDocument();
  });

  it('defaults to ALL and sends each selected work-state filter to GraphQL', () => {
    renderPage();

    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: null,
          workState: 'ALL',
          paging: { first: 30 },
        },
      }),
    );

    for (const [label, workState] of [
      ['Unread', 'UNREAD'],
      ['Favorites', 'FAVORITES'],
      ['Pending', 'PENDING'],
      ['All', 'ALL'],
    ]) {
      fireEvent.click(screen.getByRole('tab', { name: label }));
      expect(mockUseQuery).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({
          variables: {
            search: null,
            workState,
            paging: { first: 30 },
          },
        }),
      );
    }
  });

  it('composes search with the active filter and resets pagination', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Unread' }));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'Maria' },
    });

    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: 'Maria',
          workState: 'UNREAD',
          paging: { first: 30 },
        },
      }),
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Favorites' }));
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          search: 'Maria',
          workState: 'FAVORITES',
          paging: { first: 30 },
        },
      }),
    );
  });

  it.each([
    ['Unread', 'No unread conversations.'],
    ['Favorites', 'No favorite conversations.'],
    ['Pending', 'No pending conversations.'],
  ])('shows the %s-specific empty state', (filter, emptyState) => {
    setConversations([]);
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: filter }));
    expect(screen.getByText(emptyState)).toBeInTheDocument();
  });

  it('renders server-returned rows without client-side work-state filtering', () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Unread' }));
    expect(screen.getByText('+15550001111')).toBeInTheDocument();
  });

  it('renders unread, favorite, and pending row indicators together', () => {
    setConversations([
      {
        cursor: 'cursor-1',
        node: {
          ...conversation,
          isUnread: true,
          isFavorite: true,
          isPending: true,
        },
      },
    ]);
    renderPage();
    const row = screen.getByRole('button', { name: /\+15550001111/ });

    expect(within(row).getByLabelText('Unread')).toBeInTheDocument();
    expect(within(row).getByLabelText('Favorite')).toBeInTheDocument();
    expect(within(row).getByText('Pending')).toBeInTheDocument();
  });

  it('does not render unread, favorite, or pending indicators for a read row', () => {
    renderPage();
    const row = screen.getByRole('button', { name: /\+15550001111/ });

    expect(within(row).queryByLabelText('Unread')).not.toBeInTheDocument();
    expect(within(row).queryByLabelText('Favorite')).not.toBeInTheDocument();
    expect(within(row).queryByText('Pending')).not.toBeInTheDocument();
  });

  it.each(['Unread', 'Favorites', 'Pending'])(
    'preserves the selected detail when its row leaves the %s list',
    (filterLabel) => {
      renderPage();
      fireEvent.click(screen.getByRole('button', { name: /\+15550001111/ }));
      setConversations([]);
      fireEvent.click(screen.getByRole('tab', { name: filterLabel }));

      expect(
        screen.getByText(
          'Selected 11111111-1111-4111-8111-111111111111 refresh 0',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Context 11111111-1111-4111-8111-111111111111 refresh 0 mode desktop',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText('+15550001111')).not.toBeInTheDocument();
    },
  );

  it.each([
    ['Unread', 'UNREAD', 'MESSAGE_CREATED'],
    ['Pending', 'PENDING', 'CONVERSATION_UPDATED'],
  ])(
    'refetches the current searched %s list for a %s hint even when its row is absent',
    (filterLabel, workState, eventType) => {
      jest.useFakeTimers();
      let next:
        | ((result: {
            data: {
              onInconnectMessagingEvent: {
                eventId: string;
                eventType: string;
                conversationId: string;
              };
            };
          }) => void)
        | undefined;
      mockSseClient = {
        subscribe: jest.fn((_query, handlers) => {
          next = handlers.next;
          return jest.fn();
        }),
      };
      setConversations([]);
      renderPage();
      fireEvent.click(screen.getByRole('tab', { name: filterLabel }));
      fireEvent.change(screen.getByRole('searchbox'), {
        target: { value: 'alice' },
      });

      act(() => {
        next?.({
          data: {
            onInconnectMessagingEvent: {
              eventId: 'membership-event',
              eventType,
              conversationId: 'conversation-not-in-page',
            },
          },
        });
        jest.advanceTimersByTime(150);
      });

      expect(mockRefetch).toHaveBeenCalledWith();
      expect(mockUseQuery).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({
          variables: {
            search: 'alice',
            workState,
            paging: { first: 30 },
          },
        }),
      );
      jest.useRealTimers();
    },
  );
});
