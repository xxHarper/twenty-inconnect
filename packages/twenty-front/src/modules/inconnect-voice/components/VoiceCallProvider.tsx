import { VoiceConnectionRegistration } from '@/inconnect-voice/components/VoiceConnectionRegistration';
import { getVoiceInboundConnections } from '@/inconnect-voice/utils/voiceApi';
import { useIsLogged } from '@/auth/hooks/useIsLogged';
import { currentUserState } from '@/auth/states/currentUserState';
import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { isPendingServerSignOutState } from '@/auth/states/isPendingServerSignOutState';
import {
  VoiceSoftphone,
  type VoicePhoneTab,
} from '@/inconnect-voice/components/VoiceSoftphone';
import { VoiceGlobalSoftphone } from '@/inconnect-voice/components/VoiceGlobalSoftphone';
import {
  VoiceCallContext,
  VoicePhoneContext,
  type VoiceLeadTarget,
} from '@/inconnect-voice/contexts/VoiceCallContext';
import { useLeadVoiceCall } from '@/inconnect-voice/hooks/useLeadVoiceCall';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { type PropsWithChildren, useEffect, useState } from 'react';

type AuthenticatedVoiceCallProviderProps = PropsWithChildren<{
  audioScope: string;
}>;

const AuthenticatedVoiceCallProvider = ({
  audioScope,
  children,
}: AuthenticatedVoiceCallProviderProps) => {
  const [selection, setSelection] = useState<{
    target: VoiceLeadTarget | null;
    revision: number;
    phoneTab?: VoicePhoneTab;
  } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [receptionTarget, setReceptionTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const [monitorReception, setMonitorReception] = useState(false);
  const [connections, setConnections] = useState<
    Awaited<ReturnType<typeof getVoiceInboundConnections>>['connections']
  >([]);
  useEffect(() => {
    if (!monitorReception) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const result = await getVoiceInboundConnections(
          AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
        );
        if (!controller.signal.aborted) setConnections(result.connections);
      } catch {
        // Per-connection heartbeats still revalidate before another offer.
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(() => void refresh(), 15_000);
    };
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [monitorReception]);
  const voice = useLeadVoiceCall(selection !== null, audioScope, () => {
    setMinimized(false);
    setSelection((previous) => ({
      target: null,
      revision: (previous?.revision ?? 0) + 1,
    }));
  });

  const open = (target: VoiceLeadTarget | null, phoneTab?: VoicePhoneTab) => {
    setMinimized(false);
    setMonitorReception(true);
    if (!voice.resetCall()) return;
    setSelection((previous) => ({
      target,
      phoneTab,
      revision: (previous?.revision ?? 0) + 1,
    }));
  };

  const close = () => {
    if (voice.resetCall()) setSelection(null);
  };
  const panel = {
    voice,
    minimized,
    onToggleMinimized: () => setMinimized((previous) => !previous),
    onClose: close,
    onReceptionTarget: connections.length ? setReceptionTarget : undefined,
  };

  return (
    <VoiceCallContext.Provider value={open}>
      <VoicePhoneContext.Provider value={() => open(null)}>
        {children}
      </VoicePhoneContext.Provider>
      {connections.map(({ key, name }) => (
        <VoiceConnectionRegistration
          key={key}
          name={name}
          target={receptionTarget}
          options={{ ...voice.registration(key), isOpen: true }}
        />
      ))}
      {selection?.target && (
        <VoiceSoftphone
          key={selection.revision}
          target={selection.target}
          voice={voice}
          minimized={minimized}
          onToggleMinimized={panel.onToggleMinimized}
          onClose={close}
          onReceptionTarget={panel.onReceptionTarget}
          onOpenPhoneTab={(tab) => open(null, tab)}
        />
      )}
      {selection && !selection.target && (
        <VoiceGlobalSoftphone
          key={selection.revision}
          panel={panel}
          initialTab={selection.phoneTab}
        />
      )}
    </VoiceCallContext.Provider>
  );
};

type VoiceCallProviderProps = PropsWithChildren;

export const VoiceCallProvider = ({ children }: VoiceCallProviderProps) => {
  const isLogged = useIsLogged();
  const isPendingServerSignOut = useAtomStateValue(isPendingServerSignOutState);
  const currentUser = useAtomStateValue(currentUserState);
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);

  if (
    !isLogged ||
    isPendingServerSignOut ||
    !currentUser?.id ||
    !currentWorkspace?.id ||
    !currentWorkspaceMember?.id ||
    !currentUserWorkspace ||
    currentUserWorkspace.isImpersonating
  ) {
    return <>{children}</>;
  }

  return (
    <AuthenticatedVoiceCallProvider
      key={`${currentWorkspace.id}:${currentUser.id}:${currentWorkspaceMember.id}`}
      audioScope={`${currentWorkspace.id}:${currentUser.id}`}
    >
      {children}
    </AuthenticatedVoiceCallProvider>
  );
};
