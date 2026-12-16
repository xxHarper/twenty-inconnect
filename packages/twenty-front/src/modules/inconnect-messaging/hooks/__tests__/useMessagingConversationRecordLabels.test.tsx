import { act, renderHook, waitFor } from '@testing-library/react';

import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { METADATA_OPERATION_BROWSER_EVENT_NAME } from '@/browser-event/constants/MetadataOperationBrowserEventName';
import { useMessagingConversationRecordLabels } from '@/inconnect-messaging/hooks/useMessagingConversationRecordLabels';

const mockQuery = jest.fn();
const mockClient = { query: mockQuery };
let mockMember = { id: 'actor-a' };
let mockWorkspace = { id: 'workspace-a' };
let mockPermissions = { objectsPermissions: [] };

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => mockClient,
}));

jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: (state: unknown) => {
    if (state === currentWorkspaceState) return mockWorkspace;
    if (state === currentWorkspaceMemberState) return mockMember;
    if (state === currentUserWorkspaceState) return mockPermissions;
  },
}));

const page = {
  edges: [
    { node: { id: 'linked', isLinked: true } },
    { node: { id: 'unlinked', isLinked: false } },
  ],
};

const response = (recordLabel: string, conversationId = 'linked') => ({
  data: {
    inconnectMessagingConversationRecordLabels: [
      { conversationId, recordLabel },
    ],
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  mockMember = { id: 'actor-a' };
  mockWorkspace = { id: 'workspace-a' };
  mockPermissions = { objectsPermissions: [] };
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Inbox record labels', () => {
  it('requests only linked rows and drops previously visible labels when permission is lost', async () => {
    mockQuery
      .mockResolvedValueOnce(response('Persona ficticia'))
      .mockResolvedValueOnce({
        data: { inconnectMessagingConversationRecordLabels: [] },
      });
    const { result, rerender } = renderHook(() =>
      useMessagingConversationRecordLabels(page, true),
    );

    await waitFor(() =>
      expect(result.current.get('linked')).toBe('Persona ficticia'),
    );
    expect(mockQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { conversationIds: ['linked'] },
        fetchPolicy: 'no-cache',
        context: expect.objectContaining({
          queryDeduplication: false,
          fetchOptions: expect.objectContaining({ cache: 'no-store' }),
        }),
      }),
    );
    mockPermissions = { objectsPermissions: [] };
    rerender();
    expect(result.current.size).toBe(0);
    await waitFor(() => expect(mockQuery).toHaveBeenCalledTimes(2));
    expect(result.current.size).toBe(0);
  });

  it('discards a late response from a previous workspace and member', async () => {
    let complete: (value: ReturnType<typeof response>) => void = () =>
      undefined;
    mockQuery
      .mockReturnValueOnce(
        new Promise((resolve) => {
          complete = resolve;
        }),
      )
      .mockResolvedValueOnce(response('Current workspace'));
    const { result, rerender } = renderHook(() =>
      useMessagingConversationRecordLabels(page, true),
    );
    const first = mockQuery.mock.calls[0][0].context.fetchOptions
      .signal as AbortSignal;

    mockMember = { id: 'actor-b' };
    mockWorkspace = { id: 'workspace-b' };
    rerender();
    expect(first.aborted).toBe(true);
    await waitFor(() =>
      expect(result.current.get('linked')).toBe('Current workspace'),
    );
    await act(async () => complete(response('Previous workspace')));
    expect(result.current.get('linked')).toBe('Current workspace');
  });

  it('expires previous content and reauthorizes after invalidation or an ownership change without an event', async () => {
    jest.useFakeTimers();
    try {
      mockQuery
        .mockResolvedValueOnce(response('Old name'))
        .mockResolvedValueOnce(response('Current name'))
        .mockResolvedValueOnce({
          data: { inconnectMessagingConversationRecordLabels: [] },
        });
      const { result } = renderHook(() =>
        useMessagingConversationRecordLabels(page, true),
      );
      await act(async () => undefined);
      expect(result.current.get('linked')).toBe('Old name');

      act(() =>
        window.dispatchEvent(new Event(METADATA_OPERATION_BROWSER_EVENT_NAME)),
      );
      expect(result.current.size).toBe(0);
      await act(async () => undefined);
      expect(result.current.get('linked')).toBe('Current name');

      act(() => jest.advanceTimersByTime(20_000));
      expect(result.current.size).toBe(0);
      await act(async () => undefined);
      expect(result.current.size).toBe(0);
      expect(mockQuery).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps labels hidden after a failed revalidation and skips requests while unfocused', async () => {
    jest.useFakeTimers();
    try {
      mockQuery
        .mockResolvedValueOnce(response('Old name'))
        .mockRejectedValueOnce(new Error('Revalidation failed'))
        .mockResolvedValueOnce(response('Reauthorized name'));
      const { result, rerender } = renderHook(() =>
        useMessagingConversationRecordLabels(page, true),
      );
      await act(async () => undefined);
      expect(result.current.get('linked')).toBe('Old name');

      act(() => jest.advanceTimersByTime(20_000));
      expect(result.current.size).toBe(0);
      await act(async () => undefined);
      expect(result.current.size).toBe(0);
      expect(mockQuery).toHaveBeenCalledTimes(2);

      jest.mocked(document.hasFocus).mockReturnValue(false);
      act(() => window.dispatchEvent(new Event('blur')));
      mockPermissions = { objectsPermissions: [] };
      rerender();
      act(() =>
        window.dispatchEvent(new Event(METADATA_OPERATION_BROWSER_EVENT_NAME)),
      );
      act(() => jest.advanceTimersByTime(40_000));
      expect(result.current.size).toBe(0);
      expect(mockQuery).toHaveBeenCalledTimes(2);

      jest.mocked(document.hasFocus).mockReturnValue(true);
      act(() => window.dispatchEvent(new Event('focus')));
      await act(async () => undefined);
      expect(result.current.get('linked')).toBe('Reauthorized name');
    } finally {
      jest.useRealTimers();
    }
  });
});
