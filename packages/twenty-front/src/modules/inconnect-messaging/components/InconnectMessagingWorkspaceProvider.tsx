import { ApolloClient, InMemoryCache } from '@apollo/client';
import { ApolloProvider, useApolloClient } from '@apollo/client/react';
import {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';

import { useIsLogged } from '@/auth/hooks/useIsLogged';
import { currentUserState } from '@/auth/states/currentUserState';
import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { isPendingServerSignOutState } from '@/auth/states/isPendingServerSignOutState';
import {
  InconnectMessagingFloatingWindow,
  type MessagingFloatingMode,
} from '@/inconnect-messaging/components/InconnectMessagingFloatingWindow';
import { InconnectMessagingInbox } from '@/inconnect-messaging/components/InconnectMessagingInbox';
import { InconnectMessagingWorkspaceContext } from '@/inconnect-messaging/components/InconnectMessagingWorkspaceContext';
import { INCONNECT_MESSAGING_PATH } from '@/inconnect-messaging/constants/InconnectMessagingPath';
import { useMessagingInboxSelection } from '@/inconnect-messaging/hooks/useMessagingInboxSelection';
import { useMessagingRealtime } from '@/inconnect-messaging/hooks/useMessagingRealtime';
import { useMessagingUnreadIndicator } from '@/inconnect-messaging/hooks/useMessagingUnreadIndicator';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { PermissionFlagType } from '~/generated-metadata/graphql';

type AuthenticatedMessagingWorkspaceProps = PropsWithChildren<{
  authorityRevision?: string;
}>;

export const AuthenticatedMessagingWorkspace = ({
  authorityRevision,
  children,
}: AuthenticatedMessagingWorkspaceProps) => {
  const transport = useApolloClient();
  // Cache only this session's Messaging reads while sharing the app's auth link.
  const [client] = useState(
    () =>
      new ApolloClient({ link: transport.link, cache: new InMemoryCache() }),
  );
  useEffect(() => () => client.stop(), [client]);
  const { hasUnread, invalidateUnread } = useMessagingUnreadIndicator(
    client,
    authorityRevision,
  );
  const realtime = useMessagingRealtime(true, invalidateUnread);
  const location = useLocation();
  const navigate = useNavigate();
  const onInboxRoute = location.pathname === INCONNECT_MESSAGING_PATH;
  const [floatingMode, setFloatingMode] =
    useState<MessagingFloatingMode>('closed');
  const [detachedLocation, setDetachedLocation] = useState<string | null>(null);
  const inboxActive = onInboxRoute && detachedLocation !== location.key;
  const { selectedId: urlSelection, setSelectedId: setUrlSelection } =
    useMessagingInboxSelection();
  const [selection, setSelection] = useState<string | null>(null);
  const [inboxOutlet, setInboxOutlet] = useState<HTMLDivElement | null>(null);
  const [floatingOutlet, setFloatingOutlet] = useState<HTMLDivElement | null>(
    null,
  );
  const [host] = useState(() => document.createElement('div'));
  const active = inboxActive || floatingMode === 'expanded';
  const [previouslyActive, setPreviouslyActive] = useState(active);
  const [resumeRevision, setResumeRevision] = useState(0);

  if (inboxActive && urlSelection !== selection) setSelection(urlSelection);
  if (previouslyActive !== active) {
    setPreviouslyActive(active);
    if (active) setResumeRevision((revision) => revision + 1);
  }

  const selectedId = inboxActive ? urlSelection : selection;
  const inboxPath = selectedId
    ? `${INCONNECT_MESSAGING_PATH}?conversation=${selectedId}`
    : INCONNECT_MESSAGING_PATH;
  // A completion after moving surfaces must use the current route, and a
  // completion after sign-out must never change the next session's route.
  // oxlint-disable-next-line twenty/no-state-useref
  const selectionAction = useRef<((id: string | null) => void) | null>(null);
  useLayoutEffect(() => {
    selectionAction.current = inboxActive ? setUrlSelection : setSelection;

    return () => {
      selectionAction.current = null;
    };
  }, [inboxActive, setUrlSelection]);
  const setSelectedId = useCallback(
    (id: string | null) => selectionAction.current?.(id),
    [],
  );
  const destination = inboxActive ? inboxOutlet : floatingOutlet;

  useLayoutEffect(() => {
    if (!destination || host.parentElement === destination) return;

    // Keep the portal target stable across presentations, including during uploads.
    const activeElement = document.activeElement;
    const retainedFocus =
      activeElement instanceof HTMLElement && host.contains(activeElement);
    const history = host.querySelector<HTMLElement>('[data-messaging-history]');
    const scrollTop = history?.scrollTop;
    destination.appendChild(host);
    if (history && scrollTop !== undefined) history.scrollTop = scrollTop;
    if (retainedFocus) activeElement.focus({ preventScroll: true });
  }, [destination, host]);

  const openFloating = (conversationId?: string) => {
    if (onInboxRoute) setDetachedLocation(location.key);
    if (conversationId) setSelection(conversationId);
    setFloatingMode('expanded');
  };

  const openInbox = () => {
    setFloatingMode('closed');
    if (location.pathname + location.search === inboxPath) {
      setDetachedLocation(null);
    } else {
      void navigate(inboxPath);
    }
  };

  const closeFloating = () => {
    setFloatingMode('closed');
    setSelection(null);
    if (onInboxRoute) {
      setDetachedLocation(null);
      setUrlSelection(null);
    }
  };

  return (
    <InconnectMessagingWorkspaceContext.Provider
      value={{
        inboxActive,
        inboxPath,
        setInboxOutlet,
        openFloating,
        openInbox,
      }}
    >
      {children}
      <InconnectMessagingFloatingWindow
        mode={floatingMode}
        hidden={inboxActive}
        hasUnread={hasUnread}
        setOutlet={setFloatingOutlet}
        onOpen={() => openFloating()}
        onMinimize={() => setFloatingMode('minimized')}
        onClose={closeFloating}
        onOpenInbox={openInbox}
      />
      {(active || selectedId !== null || floatingMode === 'minimized') &&
        createPortal(
          <ApolloProvider client={client}>
            <InconnectMessagingInbox
              selectedId={selectedId}
              setSelectedId={setSelectedId}
              compact={!inboxActive}
              active={active}
              resumeRevision={resumeRevision}
              realtime={realtime}
              onUnreadInvalidated={invalidateUnread}
            />
          </ApolloProvider>,
          host,
        )}
    </InconnectMessagingWorkspaceContext.Provider>
  );
};

type InconnectMessagingWorkspaceProviderProps = PropsWithChildren;

export const InconnectMessagingWorkspaceProvider = ({
  children,
}: InconnectMessagingWorkspaceProviderProps) => {
  const isLogged = useIsLogged();
  const isPendingServerSignOut = useAtomStateValue(isPendingServerSignOutState);
  const currentUser = useAtomStateValue(currentUserState);
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);
  const hasPermission = useHasPermissionFlag(
    PermissionFlagType.INCONNECT_MESSAGING,
  );

  const canSend = useHasPermissionFlag(
    PermissionFlagType.SEND_INCONNECT_MESSAGING,
  );

  if (
    !isLogged ||
    isPendingServerSignOut ||
    !currentUser?.id ||
    !currentWorkspace?.id ||
    !currentWorkspaceMember?.id ||
    !currentUserWorkspace ||
    !hasPermission
  ) {
    return (
      <InconnectMessagingWorkspaceContext.Provider value={null}>
        {children}
      </InconnectMessagingWorkspaceContext.Provider>
    );
  }

  return (
    <AuthenticatedMessagingWorkspace
      authorityRevision={JSON.stringify([
        [...(currentUserWorkspace.permissionFlags ?? [])].sort(),
        currentUserWorkspace.objectsPermissions,
      ])}
      key={JSON.stringify([
        currentWorkspace.id,
        currentUser.id,
        currentWorkspaceMember.id,
        currentUserWorkspace.isImpersonating,
        canSend,
      ])}
    >
      {children}
    </AuthenticatedMessagingWorkspace>
  );
};
