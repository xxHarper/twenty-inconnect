import type * as ApolloModule from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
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
import { type PropsWithChildren } from 'react';
import { GraphQLError, print } from 'graphql';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from 'twenty-ui/theme-constants';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { InconnectMessagingRecordAction } from '@/inconnect-messaging/components/InconnectMessagingRecordAction';
import { AuthenticatedMessagingWorkspace } from '@/inconnect-messaging/components/InconnectMessagingWorkspaceProvider';
import { INCONNECT_MESSAGING_PATH } from '@/inconnect-messaging/constants/InconnectMessagingPath';
import { InconnectMessagingPage } from '~/pages/inconnect-messaging/InconnectMessagingPage';
import { messages } from '~/locales/generated/en';

const mockUseQuery = jest.fn();
const mockUnreadQuery = jest.fn();
const mockFetchSenderDirectory = jest.fn();
const mockFetchChannelPage = jest.fn();
const mockFetchConversationSender = jest.fn();
const mockFetchContextualSenders = jest.fn();
const mockResolveContextualConversation = jest.fn();
const mockOpenContextualConversation = jest.fn();

jest.mock('@/inconnect-messaging/utils/messagingChannelsApi', () => ({
  fetchMessagingSenderDirectory: (...args: unknown[]) =>
    mockFetchSenderDirectory(...args),
  fetchMessagingChannelPage: (...args: unknown[]) =>
    mockFetchChannelPage(...args),
  fetchMessagingConversationSender: (...args: unknown[]) =>
    mockFetchConversationSender(...args),
  fetchContextualMessagingSenders: (...args: unknown[]) =>
    mockFetchContextualSenders(...args),
  resolveExistingContextualMessagingConversation: (...args: unknown[]) =>
    mockResolveContextualConversation(...args),
  openContextualMessagingConversation: (...args: unknown[]) =>
    mockOpenContextualConversation(...args),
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

jest.mock('@apollo/client', () => ({
  ...jest.requireActual<typeof ApolloModule>('@apollo/client'),
  ApolloClient: jest.fn().mockImplementation(() => ({
    query: mockUnreadQuery,
    stop: jest.fn(),
  })),
}));
jest.mock('@apollo/client/react', () => ({
  ApolloProvider: ({ children }: PropsWithChildren) => children,
  useApolloClient: () => ({ link: undefined }),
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
jest.mock('@/ui/layout/modal/components/ModalStatefulWrapper', () => ({
  ModalStatefulWrapper: ({
    ariaLabel,
    children,
  }: PropsWithChildren<{ ariaLabel: string }>) => (
    <div role="dialog" aria-label={ariaLabel}>
      {children}
    </div>
  ),
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: () => mockSseClient,
}));
jest.mock('@/ui/layout/page/components/PageHeader', () => ({
  PageHeader: ({ title, children }: PropsWithChildren<{ title: string }>) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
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
      active,
    }: {
      conversationId: string;
      refreshNonce: number;
      conversationRefreshNonce: number;
      onClose: () => void;
      onWorkStateChanged: (
        refreshDetail?: boolean,
        unreadChanged?: boolean,
      ) => void;
      onShowContext?: () => void;
      active: boolean;
    }) => (
      <div>
        <span>{`Selected ${conversationId} refresh ${refreshNonce}`}</span>
        <span>{`Conversation detail refresh ${conversationRefreshNonce}`}</span>
        <textarea aria-label="Fixture draft" disabled={!active} />
        <button onClick={onClose}>Back to conversations</button>
        <button onClick={() => onWorkStateChanged()}>
          Finish Favorite mutation
        </button>
        <button onClick={() => onWorkStateChanged(undefined, true)}>
          Finish read mutation
        </button>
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
  loading = false,
) => {
  mockUseQuery.mockReturnValue({
    data: {
      inconnectMessagingConversations: {
        edges,
        pageInfo: { hasNextPage, endCursor: 'cursor-1' },
      },
    },
    loading,
    error: undefined,
    fetchMore: mockFetchMore,
    refetch: mockRefetch,
  });
};

const unreadResult = (unread: boolean) => ({
  data: {
    inconnectMessagingConversations: {
      edges: unread
        ? [{ __typename: 'InconnectMessagingConversationEdge' }]
        : [],
    },
  },
});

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
  mockUnreadQuery.mockReset().mockResolvedValue(unreadResult(false));
  mockContextLinkCallbacks.clear();
  mockContextUnavailableCallbacks.clear();
  mockRefetch.mockResolvedValue({});
  mockFetchContextualSenders.mockImplementation(
    () => new Promise(() => undefined),
  );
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
    expect(subscribe).toHaveBeenCalledTimes(1);
    mockSseClient = { subscribe };
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to conversations' }),
    );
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

describe('floating Messaging workspace', () => {
  const unreadLabel = 'Unread WhatsApp conversations';
  const openFloating = () =>
    fireEvent.click(
      screen.getByRole('button', { name: /^Open floating WhatsApp/ }),
    );

  const connectRealtime = () => {
    const dispose = jest.fn();
    const subscribe = jest.fn().mockReturnValue(dispose);
    mockSseClient = { subscribe };

    return {
      subscribe,
      dispose,
      inbound: () => {
        subscribe.mock.calls.at(-1)?.[1].next({
          data: {
            onInconnectMessagingEvent: {
              eventType: 'MESSAGE_CREATED',
              conversationId: 'another-conversation',
            },
          },
        });
      },
    };
  };

  const flushInvalidation = () =>
    act(async () => jest.advanceTimersByTime(150));

  const renderWorkspace = (initialPath = '/crm-fixture') => {
    i18n.load(SOURCE_LOCALE, messages);
    i18n.activate(SOURCE_LOCALE);
    const createWorkspace = (session: string) => (
      <I18nProvider i18n={i18n}>
        <ThemeProvider colorScheme="light" applyToRoot={false}>
          <MemoryRouter initialEntries={[initialPath]}>
            <AuthenticatedMessagingWorkspace key={session}>
              <nav>
                <Link to="/crm-fixture">CRM fixture</Link>
                <Link to="/dashboard-fixture">Dashboard fixture</Link>
              </nav>
              <Routes>
                <Route
                  path={INCONNECT_MESSAGING_PATH}
                  element={<InconnectMessagingPage />}
                />
                <Route
                  path="/crm-fixture"
                  element={
                    <>
                      <h1>CRM</h1>
                      <InconnectMessagingRecordAction
                        objectMetadataId="fixture-object"
                        recordId="fixture-record"
                      />
                    </>
                  }
                />
                <Route path="/dashboard-fixture" element={<h1>Dashboard</h1>} />
              </Routes>
            </AuthenticatedMessagingWorkspace>
          </MemoryRouter>
        </ThemeProvider>
      </I18nProvider>
    );
    const result = render(createWorkspace('session-one'));

    return {
      changeSession: () => result.rerender(createWorkspace('session-two')),
      signOut: result.unmount,
    };
  };

  it('uses one authorized UNREAD page from initial load and refreshes when closed without browsing conversations', async () => {
    jest.useFakeTimers();
    const { inbound, subscribe } = connectRealtime();
    renderWorkspace();
    await act(async () => undefined);
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(1);
    expect(print(mockUnreadQuery.mock.calls[0][0].query)).toMatch(
      /inconnectMessagingConversations\(workState: UNREAD, paging: \{first: 1\}\)/,
    );
    expect(mockUnreadQuery.mock.calls[0][0].fetchPolicy).toBe('no-cache');
    expect(mockUseQuery).not.toHaveBeenCalled();
    expect(mockFetchSenderDirectory).not.toHaveBeenCalled();

    mockUnreadQuery.mockResolvedValue(unreadResult(true));
    act(() => {
      inbound();
      inbound();
      inbound();
    });
    await flushInvalidation();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole('button', {
        name: `Open floating WhatsApp. ${unreadLabel}`,
      }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard fixture' }));
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();
    expect(subscribe).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(mockUnreadQuery).toHaveBeenCalledTimes(2);
    expect(mockUseQuery).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('updates when minimized or another chat is open, and uses authorized results after read and unread actions', async () => {
    jest.useFakeTimers();
    const { inbound, subscribe } = connectRealtime();
    mockUnreadQuery.mockResolvedValue(unreadResult(true));
    renderWorkspace();
    await act(async () => undefined);
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();
    openFloating();
    fireEvent.click(screen.getByRole('tab', { name: 'Favorites' }));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'Other' },
    });
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText(conversation.externalAddress));

    fireEvent.click(
      screen.getByRole('button', { name: 'Finish read mutation' }),
    );
    await flushInvalidation();
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();

    mockUnreadQuery.mockResolvedValue(unreadResult(false));
    fireEvent.click(
      screen.getByRole('button', { name: 'Finish read mutation' }),
    );
    await flushInvalidation();
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();

    mockUnreadQuery.mockResolvedValue(unreadResult(true));
    fireEvent.click(
      screen.getByRole('button', { name: 'Finish read mutation' }),
    );
    await flushInvalidation();
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();

    mockUnreadQuery.mockResolvedValueOnce(unreadResult(false));
    fireEvent.click(
      screen.getByRole('button', { name: 'Finish read mutation' }),
    );
    await flushInvalidation();
    act(inbound);
    await flushInvalidation();
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();
    const draft = screen.getByRole('textbox', { name: 'Fixture draft' });
    expect(draft).toBeVisible();

    mockUnreadQuery.mockResolvedValueOnce(unreadResult(false));
    fireEvent.click(
      screen.getByRole('button', { name: 'Finish read mutation' }),
    );
    await flushInvalidation();
    fireEvent.click(screen.getByRole('button', { name: 'Minimize WhatsApp' }));
    act(inbound);
    await flushInvalidation();
    expect(
      screen.getByRole('button', { name: `Restore WhatsApp. ${unreadLabel}` }),
    ).toBeVisible();
    expect(draft).not.toBeVisible();
    expect(subscribe).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Restore WhatsApp/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close WhatsApp' }));
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('revalidates on focus or reconnect, preserves a confirmed dot on network failure and clears it on denial', async () => {
    jest.useFakeTimers();
    const { subscribe } = connectRealtime();
    mockUnreadQuery.mockResolvedValueOnce(unreadResult(true));
    renderWorkspace();
    await act(async () => undefined);
    mockUnreadQuery.mockRejectedValueOnce(
      new Error('Temporary network failure'),
    );
    fireEvent.focus(window);
    await flushInvalidation();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(2);
    expect(screen.getByText(unreadLabel)).toBeInTheDocument();

    mockUnreadQuery.mockRejectedValueOnce(
      new CombinedGraphQLErrors({
        errors: [
          new GraphQLError('Denied', { extensions: { code: 'FORBIDDEN' } }),
        ],
      }),
    );
    fireEvent(window, new Event('sse-client-reconnected'));
    await flushInvalidation();
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();
    expect(subscribe).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('discards late results after invalidation, workspace changes and sign-out', async () => {
    jest.useFakeTimers();
    const { inbound, dispose } = connectRealtime();
    let finishRequest: (
      response: ReturnType<typeof unreadResult>,
    ) => void = () => undefined;
    const pendRequest = () => {
      mockUnreadQuery.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRequest = resolve;
          }),
      );
    };
    pendRequest();
    const { changeSession, signOut } = renderWorkspace();
    act(inbound);
    await flushInvalidation();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(1);
    await act(async () => finishRequest(unreadResult(true)));
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();
    await flushInvalidation();
    expect(mockUnreadQuery).toHaveBeenCalledTimes(2);

    pendRequest();
    act(inbound);
    await flushInvalidation();
    changeSession();
    await act(async () => finishRequest(unreadResult(true)));
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(
      mockUnreadQuery.mock.calls[2][0].context.fetchOptions.signal.aborted,
    ).toBe(true);

    pendRequest();
    act(inbound);
    await flushInvalidation();
    signOut();
    await act(async () => finishRequest(unreadResult(true)));
    expect(screen.queryByText(unreadLabel)).not.toBeInTheDocument();
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(
      mockUnreadQuery.mock.calls[4][0].context.fetchOptions.signal.aborted,
    ).toBe(true);
    jest.useRealTimers();
  });

  it('preserves a single composer and draft through navigation, minimize, restore and Inbox handoff', async () => {
    const dispose = jest.fn();
    const subscribe = jest.fn().mockReturnValue(dispose);
    mockSseClient = { subscribe };
    renderWorkspace();
    expect(subscribe).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    );
    const dock = screen.getByRole('complementary', {
      name: 'Floating WhatsApp',
    });
    fireEvent.click(within(dock).getByText(conversation.externalAddress));
    const draft = screen.getByRole('textbox', { name: 'Fixture draft' });
    fireEvent.change(draft, { target: { value: 'Fictional note' } });
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard fixture' }));
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Fixture draft' })).toBe(draft);
    expect(subscribe).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Minimize WhatsApp' }));
    expect(screen.queryByRole('textbox', { name: 'Fixture draft' })).toBeNull();
    expect(dispose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Restore WhatsApp' }));
    expect(draft).toBeVisible();
    expect(draft).toHaveValue('Fictional note');
    expect(subscribe).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Open in full Inbox' }));
    expect(
      await screen.findByRole('heading', { name: 'Messaging' }),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Fixture draft' })).toBe(draft);
    expect(subscribe).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    );
    expect(screen.getByRole('textbox', { name: 'Fixture draft' })).toBe(draft);
    fireEvent.click(screen.getByRole('button', { name: 'Close WhatsApp' }));
    expect(screen.queryByRole('textbox', { name: 'Fixture draft' })).toBeNull();
  });

  it('discards the previous composer on a session boundary', () => {
    const { changeSession } = renderWorkspace();
    fireEvent.click(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    );
    fireEvent.click(screen.getByText(conversation.externalAddress));
    const draft = screen.getByRole('textbox', { name: 'Fixture draft' });
    fireEvent.change(draft, { target: { value: 'Private fixture text' } });

    changeSession();

    expect(screen.queryByRole('textbox', { name: 'Fixture draft' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    );
    fireEvent.click(screen.getByText(conversation.externalAddress));
    expect(screen.getByRole('textbox', { name: 'Fixture draft' })).toHaveValue(
      '',
    );
  });

  it('hides a previously loaded list while restore checks the current authorization', () => {
    renderWorkspace();
    fireEvent.click(
      screen.getByRole('button', { name: 'Open floating WhatsApp' }),
    );
    expect(screen.getByText(conversation.externalAddress)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Minimize WhatsApp' }));

    setConversations(undefined, false, true);
    fireEvent.click(screen.getByRole('button', { name: 'Restore WhatsApp' }));

    expect(screen.queryByText(conversation.externalAddress)).toBeNull();
    expect(screen.getByText('Loading conversations…')).toBeVisible();
  });

  const sender = {
    id: 'first-sender',
    name: 'North',
    number: '+12025550101',
    channelName: 'Service',
  };

  it('uses the single contextual WhatsApp action to open the exact conversation and keep the CRM record', async () => {
    mockFetchContextualSenders.mockResolvedValue([sender]);
    mockResolveContextualConversation.mockResolvedValue({
      conversationId: conversation.id,
    });
    renderWorkspace();

    const action = await screen.findByRole('button', { name: 'WhatsApp' });
    expect(screen.getAllByRole('button', { name: 'WhatsApp' })).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: 'Open in floating WhatsApp' }),
    ).not.toBeInTheDocument();
    fireEvent.click(action);

    const dock = screen.getByRole('complementary', {
      name: 'Floating WhatsApp',
    });
    expect(
      await within(dock).findByText(new RegExp(`Selected ${conversation.id}`)),
    ).toBeVisible();
    expect(screen.getByRole('heading', { name: 'CRM' })).toBeVisible();
    expect(mockResolveContextualConversation).toHaveBeenCalledWith(
      { objectMetadataId: 'fixture-object', recordId: 'fixture-record' },
      sender.id,
      expect.any(AbortSignal),
    );
    expect(mockOpenContextualConversation).not.toHaveBeenCalled();

    fireEvent.click(
      within(dock).getByRole('button', { name: 'Open in full Inbox' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Messaging' }),
    ).toBeVisible();
    expect(
      screen.getByText(new RegExp(`Selected ${conversation.id}`)),
    ).toBeVisible();
  });

  it('uses the selected sender to resolve a floating conversation without invoking the Inbox open mutation', async () => {
    mockFetchContextualSenders.mockResolvedValue([
      sender,
      {
        id: 'second-sender',
        name: 'South',
        number: '+12025550102',
        channelName: 'Service',
      },
    ]);
    mockResolveContextualConversation.mockResolvedValue({
      conversationId: conversation.id,
    });
    renderWorkspace();
    fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp' }));
    expect(mockResolveContextualConversation).not.toHaveBeenCalled();

    fireEvent.change(
      screen.getByRole('combobox', { name: 'WhatsApp sender' }),
      {
        target: { value: 'second-sender' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /Open conversation/ }));

    const dock = screen.getByRole('complementary', {
      name: 'Floating WhatsApp',
    });
    expect(
      await within(dock).findByRole('textbox', { name: 'Fixture draft' }),
    ).toBeVisible();
    expect(mockResolveContextualConversation).toHaveBeenCalledTimes(1);
    expect(mockResolveContextualConversation).toHaveBeenCalledWith(
      { objectMetadataId: 'fixture-object', recordId: 'fixture-record' },
      'second-sender',
      expect.any(AbortSignal),
    );
    expect(mockOpenContextualConversation).not.toHaveBeenCalled();
  });

  it.each(['Forbidden', 'Missing conversation'])(
    'leaves the CRM open when contextual resolution fails with %s',
    async (reason) => {
      mockFetchContextualSenders.mockResolvedValue([sender]);
      mockResolveContextualConversation.mockRejectedValue(new Error(reason));
      renderWorkspace();
      fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No existing WhatsApp conversation is available for this record and sender.',
      );
      expect(screen.getByRole('heading', { name: 'CRM' })).toBeVisible();
      expect(
        screen.getByRole('button', { name: 'Open floating WhatsApp' }),
      ).toBeVisible();
      expect(mockOpenContextualConversation).not.toHaveBeenCalled();
    },
  );

  it('keeps the contextual action hidden when Messaging permission is absent', () => {
    mockUseHasPermissionFlag.mockReturnValue(false);
    renderWorkspace();
    expect(
      screen.queryByRole('button', { name: 'WhatsApp' }),
    ).not.toBeInTheDocument();
    expect(mockFetchContextualSenders).not.toHaveBeenCalled();
    expect(mockResolveContextualConversation).not.toHaveBeenCalled();
  });

  it('explains when there is no authorized sender without resolving a conversation', async () => {
    mockFetchContextualSenders.mockResolvedValue([]);
    renderWorkspace();
    fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp' }));

    expect(screen.getByRole('dialog', { name: 'WhatsApp' })).toHaveTextContent(
      'There are no WhatsApp senders available for your account.',
    );
    expect(mockResolveContextualConversation).not.toHaveBeenCalled();
    expect(mockOpenContextualConversation).not.toHaveBeenCalled();
  });
});
