import { createContext } from 'react';

type MessagingWorkspace = {
  inboxActive: boolean;
  inboxPath: string;
  setInboxOutlet: (element: HTMLDivElement | null) => void;
  openFloating: (conversationId?: string) => void;
  openInbox: () => void;
};

// Undefined allows the standalone Inbox fixture to mount its own workspace.
export const InconnectMessagingWorkspaceContext = createContext<
  MessagingWorkspace | null | undefined
>(undefined);
