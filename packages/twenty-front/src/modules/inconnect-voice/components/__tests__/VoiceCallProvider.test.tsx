import { isCookieAuthActiveState } from '@/auth/states/isCookieAuthActiveState';
import {
  type CurrentUser,
  currentUserState,
} from '@/auth/states/currentUserState';
import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import {
  type CurrentWorkspaceMember,
  currentWorkspaceMemberState,
} from '@/auth/states/currentWorkspaceMemberState';
import {
  type CurrentWorkspace,
  currentWorkspaceState,
} from '@/auth/states/currentWorkspaceState';
import { VoiceCallProvider } from '@/inconnect-voice/components/VoiceCallProvider';
import type * as VoicePhoneNavigationItemModule from '@/inconnect-voice/components/VoicePhoneNavigationItem';
import {
  VoiceCallContext,
  VoicePhoneContext,
} from '@/inconnect-voice/contexts/VoiceCallContext';
import { useVoiceLeadDetails } from '@/inconnect-voice/hooks/useVoiceLeadDetails';
import {
  createVoiceSession,
  createManualVoiceSession,
  getVoiceCallProgress,
  getVoiceConference,
  getVoiceDialLines,
  getVoiceInboundConnections,
  getVoiceInboundAccess,
  getVoiceInboundOffer,
  getManualVoiceCallProgress,
  getVoicePhoneAccess,
  getVoiceRecents,
  getVoiceStatus,
  lookupVoiceNumber,
  setVoiceInboundPreference,
  startVoiceInboundSession,
  updateVoiceInboundSession,
  type VoiceLookup,
} from '@/inconnect-voice/utils/voiceApi';
import { DefaultLayout } from '@/ui/layout/page/components/DefaultLayout';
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
import userEvent from '@testing-library/user-event';
import { Device, Logger } from '@twilio/voice-sdk';
import { EventEmitter } from 'events';
import { createStore, Provider } from 'jotai';
import { type PropsWithChildren, useContext } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

jest.mock('@/inconnect-voice/hooks/useVoiceLeadDetails', () => ({
  useVoiceLeadDetails: jest.fn(),
}));
jest.mock(
  '@/ui/utilities/state/jotai/hooks/useAtomFamilySelectorValue',
  () => ({
    useAtomFamilySelectorValue: () => ({ id: 'lead-object' }),
  }),
);
jest.mock('@/inconnect-voice/utils/voiceApi', () => ({
  createVoiceSession: jest.fn(),
  createManualVoiceSession: jest.fn(),
  getVoiceCallProgress: jest.fn(),
  getVoiceConference: jest.fn().mockResolvedValue(null),
  getManualVoiceCallProgress: jest.fn(),
  getVoiceInboundAccess: jest.fn(),
  getVoiceDialLines: jest.fn(),
  getVoiceInboundConnections: jest.fn(),
  getVoiceInboundOffer: jest.fn(),
  getVoicePhoneAccess: jest.fn(),
  getVoiceRecents: jest.fn(),
  getVoiceStatus: jest.fn(),
  lookupVoiceNumber: jest.fn(),
  setVoiceInboundPreference: jest.fn(),
  startVoiceInboundSession: jest.fn(),
  updateVoiceInboundSession: jest.fn(),
  VoiceApiError: Error,
}));

jest.mock('@/navigation/components/AppNavigationDrawer', () => ({
  AppNavigationDrawer: () => {
    const { VoicePhoneNavigationItem } = jest.requireActual<
      typeof VoicePhoneNavigationItemModule
    >('@/inconnect-voice/components/VoicePhoneNavigationItem');
    return (
      <nav>
        <VoicePhoneNavigationItem />
      </nav>
    );
  },
}));
jest.mock('@/error-handler/components/AppErrorBoundary', () => ({
  AppErrorBoundary: ({ children }: PropsWithChildren) => children,
}));
jest.mock('@/error-handler/components/AppFullScreenErrorFallback', () => ({}));
jest.mock('@/error-handler/components/AppPageErrorFallback', () => ({}));
jest.mock('@/file-upload/components/FileUploadProvider', () => ({
  FileUploadProvider: ({ children }: PropsWithChildren) => children,
}));
jest.mock(
  '@/information-banner/components/impersonate/InformationBannerIsImpersonating',
  () => ({ InformationBannerIsImpersonating: () => null }),
);
jest.mock('@/keyboard-shortcut-menu/components/KeyboardShortcutMenu', () => ({
  KeyboardShortcutMenu: () => null,
}));
jest.mock('@/layout-customization/components/LayoutCustomizationBar', () => ({
  LayoutCustomizationBar: () => null,
}));
jest.mock('@/navigation/components/MobileNavigationBar', () => ({
  MobileNavigationBar: () => null,
}));
jest.mock(
  '@/navigation-menu-item/display/dnd/providers/PageDragDropProvider',
  () => ({
    PageDragDropProvider: ({ children }: PropsWithChildren) => children,
  }),
);
jest.mock('@/ui/layout/fullscreen/hooks/useShowFullscreen', () => ({
  useShowFullscreen: () => false,
}));
jest.mock('@twilio/voice-sdk', () => ({
  Call: {
    State: {
      Closed: 'closed',
      Open: 'open',
      Ringing: 'ringing',
      Reconnecting: 'reconnecting',
    },
  },
  Device: jest.fn(),
  Logger: { setLevel: jest.fn() },
}));

const destination = '+12015550123';
const originalLead = '00000000-0000-4000-8000-000000000001';
const anotherLead = '00000000-0000-4000-8000-000000000002';

const Lead = ({ recordId }: { recordId: string }) => {
  const open = useContext(VoiceCallContext);
  return (
    <button
      onClick={() =>
        open?.({
          objectMetadataId: 'lead-object',
          objectNameSingular: 'lead',
          recordId,
        })
      }
    >
      Call lead
    </button>
  );
};

const GlobalPhone = () => {
  const open = useContext(VoicePhoneContext);
  return open && <button onClick={open}>Phone</button>;
};

const makeCall = () => {
  const events = new EventEmitter();
  let muted = false;
  let status = 'connecting';
  return Object.assign(events, {
    status: () => status,
    sendDigits: jest.fn(),
    setStatus: (next: string) => {
      status = next;
    },
    isMuted: () => muted,
    mute: jest.fn((value: boolean) => {
      muted = value;
      events.emit('mute', muted);
    }),
    disconnect: jest.fn(() => events.emit('disconnect')),
  });
};

describe('VoiceCallProvider', () => {
  const mediaDevices = Object.getOwnPropertyDescriptor(
    navigator,
    'mediaDevices',
  );

  beforeEach(() => {
    jest.resetAllMocks();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [] }),
      },
    });
    jest.mocked(getVoicePhoneAccess).mockResolvedValue(true);
    jest.mocked(getVoiceStatus).mockResolvedValue('ready');
    jest
      .mocked(getVoiceDialLines)
      .mockResolvedValue({ mode: 'legacy', lines: [] });
    jest
      .mocked(getVoiceInboundConnections)
      .mockResolvedValue({ mode: 'legacy', connections: [] });
    jest.mocked(getVoiceConference).mockResolvedValue(null);
    jest
      .mocked(getVoiceInboundAccess)
      .mockRejectedValue(new Error('Inbound disabled'));
    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'reserved',
        result: null,
        answeredAt: null,
        endedAt: null,
        durationSeconds: null,
        observedAt: Date.now(),
      }));
    jest.mocked(createVoiceSession).mockImplementation(async (recordId) => ({
      token: `token-for-${recordId}`,
      destination,
      intentId: recordId === originalLead ? anotherLead : originalLead,
      intentExpiresAt: Date.now() + 45_000,
    }));
    jest
      .mocked(useVoiceLeadDetails)
      .mockImplementation((_object, recordId) => ({
        status: 'valid',
        number: destination,
        name: recordId === originalLead ? 'Original lead' : 'Another lead',
      }));
  });

  afterEach(() => {
    localStorage.clear();
    if (mediaDevices)
      Object.defineProperty(navigator, 'mediaDevices', mediaDevices);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
    jest.useRealTimers();
  });

  const setup = (useDefaultLayout = false) => {
    const first = makeCall();
    const second = makeCall();
    const device = Object.assign(new EventEmitter(), {
      connect: jest
        .fn()
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(second),
      destroy: jest.fn(),
      updateToken: jest.fn(),
    });
    jest.mocked(Device).mockImplementation(() => device as unknown as Device);

    const store = createStore();
    store.set(isCookieAuthActiveState.atom, true);
    store.set(currentWorkspaceState.atom, {
      id: 'workspace-a',
    } as CurrentWorkspace);
    store.set(currentUserState.atom, { id: 'user-a' } as CurrentUser);
    store.set(currentWorkspaceMemberState.atom, {
      id: 'member-a',
    } as CurrentWorkspaceMember);
    store.set(currentUserWorkspaceState.atom, {
      permissionFlags: [],
      objectsPermissions: [],
      isImpersonating: false,
    });

    const app = (
      <Provider store={store}>
        <I18nProvider i18n={i18n}>
          <MemoryRouter
            initialEntries={[useDefaultLayout ? '/messages' : '/lead']}
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          >
            {useDefaultLayout ? (
              <Routes>
                <Route element={<DefaultLayout />}>
                  <Route path="/messages" element={<h1>Inbox</h1>} />
                </Route>
              </Routes>
            ) : (
              <VoiceCallProvider>
                <nav>
                  <GlobalPhone />
                  <Link to="/leads">Leads</Link>
                  <Link to="/other">Other lead</Link>
                  <Link to="/messages">Messaging</Link>
                </nav>
                <Routes>
                  <Route
                    path="/lead"
                    element={<Lead recordId={originalLead} />}
                  />
                  <Route path="/leads" element={<h1>Lead list</h1>} />
                  <Route
                    path="/other"
                    element={<Lead recordId={anotherLead} />}
                  />
                  <Route path="/messages" element={<h1>Inbox</h1>} />
                </Routes>
              </VoiceCallProvider>
            )}
          </MemoryRouter>
        </I18nProvider>
      </Provider>
    );
    const view = render(app);
    return { first, second, device, store, view };
  };

  it('automatically uses the sole authorized line for a record call', async () => {
    const line = {
      id: anotherLead,
      name: 'Digital',
      number: '+12015550124',
      channelName: 'Sales',
    };
    jest
      .mocked(getVoiceDialLines)
      .mockResolvedValue({ mode: 'channels', lines: [line] });
    const { device } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Call lead' }));
    await screen.findByText('From Sales · Digital (+12015550124)');
    const dial = await screen.findByRole('button', { name: 'Place call' });
    await waitFor(() => expect(dial).toBeEnabled());
    await act(async () => fireEvent.click(dial));
    expect(getVoiceDialLines).toHaveBeenCalledWith(
      expect.any(AbortSignal),
      originalLead,
    );
    expect(createVoiceSession).toHaveBeenCalledWith(
      originalLead,
      expect.any(AbortSignal),
      undefined,
      anotherLead,
    );
    expect(device.connect).toHaveBeenCalledTimes(1);
  });

  it('requires an explicit choice from several lines in the global dialer', async () => {
    jest.mocked(getVoiceDialLines).mockResolvedValue({
      mode: 'channels',
      lines: [
        {
          id: originalLead,
          name: 'Digital',
          number: '+12015550124',
          channelName: 'Sales',
        },
        {
          id: anotherLead,
          name: 'Local',
          number: '+12015550125',
          channelName: 'Retail',
        },
      ],
    });
    jest.mocked(lookupVoiceNumber).mockResolvedValue({
      destination,
      candidates: [],
      next: null,
      canCall: true,
      canCallUnlinked: true,
    });
    jest.mocked(createManualVoiceSession).mockResolvedValue({
      token: 'outgoing',
      destination,
      intentId: anotherLead,
      intentExpiresAt: Date.now() + 45_000,
    });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Phone number' }), {
      target: { value: destination },
    });
    await waitFor(() => expect(lookupVoiceNumber).toHaveBeenCalled());
    const dial = screen.getByRole('button', { name: 'Place call' });
    expect(dial).toBeDisabled();
    fireEvent.click(await screen.findByText('Choose a line'));
    fireEvent.click(await screen.findByText('Retail · Local (+12015550125)'));
    await waitFor(() => expect(dial).toBeEnabled());
    await act(async () => fireEvent.click(dial));
    expect(createManualVoiceSession).toHaveBeenCalledWith(
      destination,
      null,
      expect.any(AbortSignal),
      undefined,
      anotherLead,
    );
  });

  it('blocks a record call when no line is authorized', async () => {
    jest
      .mocked(getVoiceDialLines)
      .mockResolvedValue({ mode: 'channels', lines: [] });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Call lead' }));
    await screen.findByText('No outgoing Voice lines are available.');
    expect(screen.getByRole('button', { name: 'Place call' })).toBeDisabled();
    expect(createVoiceSession).not.toHaveBeenCalled();
  });

  it('keeps two registered connections alive during a call from a separate outbound Device', async () => {
    const line = {
      id: anotherLead,
      name: 'Digital',
      number: '+12015550124',
      channelName: 'Sales',
    };
    jest
      .mocked(getVoiceDialLines)
      .mockResolvedValue({ mode: 'channels', lines: [line] });
    jest.mocked(getVoiceInboundConnections).mockResolvedValue({
      mode: 'channels',
      connections: [
        { key: 'primary', name: 'Primary account' },
        { key: 'second', name: 'Second account' },
      ],
    });
    jest
      .mocked(getVoiceInboundAccess)
      .mockImplementation(async (_signal, connection) => {
        if (!connection) throw new Error('Legacy disabled');
        return {
          available: true,
          preference: 'offline',
          registered: false,
          effective: 'offline',
        };
      });
    jest
      .mocked(setVoiceInboundPreference)
      .mockImplementation(async (preference) => ({
        available: true,
        preference,
        registered: false,
        effective: 'offline',
      }));
    jest
      .mocked(startVoiceInboundSession)
      .mockImplementation(async (_signal, connection) => ({
        id: connection === 'primary' ? originalLead : anotherLead,
        token: `inbound-${connection}`,
      }));
    jest.mocked(updateVoiceInboundSession).mockResolvedValue({});
    const { device: outbound } = setup();
    const receiver = () => {
      const device = Object.assign(new EventEmitter(), {
        state: 'unregistered',
        unregister: jest.fn().mockResolvedValue(undefined),
        destroy: jest.fn(),
        updateToken: jest.fn(),
        register: jest.fn(async () => {
          device.state = 'registered';
          device.emit('registered');
        }),
      });
      return device;
    };
    const primary = receiver();
    const second = receiver();
    jest.mocked(Device).mockImplementation((token) => {
      const device =
        token === 'inbound-primary'
          ? primary
          : token === 'inbound-second'
            ? second
            : outbound;
      return device as unknown as Device;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Call lead' }));
    await screen.findByText('Second account');
    const controls = screen.getAllByRole('combobox', {
      name: 'Call availability',
    });
    expect(controls).toHaveLength(2);
    for (const control of controls) {
      await act(async () =>
        fireEvent.change(control, { target: { value: 'available' } }),
      );
    }
    expect(primary.register).toHaveBeenCalledTimes(1);
    expect(second.register).toHaveBeenCalledTimes(1);
    const dial = await screen.findByRole('button', { name: 'Place call' });
    await waitFor(() => expect(dial).toBeEnabled());
    await act(async () => fireEvent.click(dial));
    expect(outbound.connect).toHaveBeenCalledTimes(1);
    expect(primary.destroy).not.toHaveBeenCalled();
    expect(second.destroy).not.toHaveBeenCalled();
    expect(primary.updateToken).not.toHaveBeenCalled();
    expect(second.updateToken).not.toHaveBeenCalled();
  });

  it.each(['accept', 'decline', 'expire'] as const)(
    'processes a multichannel incoming call on its registering Device and frees the softphone after %s',
    async (action) => {
      const session = '00000000-0000-4000-8000-000000000004';
      jest.mocked(getVoiceInboundConnections).mockResolvedValue({
        mode: 'channels',
        connections: [{ key: 'digital', name: 'Digital connection' }],
      });
      jest
        .mocked(getVoiceInboundAccess)
        .mockImplementation(async (_signal, connection) => {
          if (!connection) throw new Error('Legacy disabled');
          return {
            available: true,
            preference: 'offline',
            registered: false,
            effective: 'offline',
          };
        });
      jest.mocked(setVoiceInboundPreference).mockResolvedValue({
        available: true,
        preference: 'available',
        registered: false,
        effective: 'offline',
      });
      jest
        .mocked(startVoiceInboundSession)
        .mockResolvedValue({ id: session, token: 'connection-only' });
      jest.mocked(updateVoiceInboundSession).mockResolvedValue({});
      let finished = false;
      jest.mocked(getVoiceInboundOffer).mockImplementation(async (id) => ({
        id,
        recordId: originalLead,
        name: 'Authorized caller',
        number: destination,
        incomingLine: {
          channelName: 'Canal Digital',
          name: 'Línea principal Digital',
        },
        status: finished ? 'finished' : 'ringing',
        result: finished ? 'answered' : null,
        answeredAt: null,
        endedAt: finished ? new Date().toISOString() : null,
        durationSeconds: finished ? 8 : null,
        observedAt: Date.now(),
      }));
      const { first, second, device } = setup();
      const receiver = Object.assign(device, {
        state: 'unregistered',
        register: jest.fn(async () => {
          receiver.state = 'registered';
          receiver.emit('registered');
        }),
      });
      const incoming = Object.assign(first, {
        customParameters: new Map([['inconnectVoiceCallId', anotherLead]]),
        accept: jest.fn(),
        reject: jest.fn(),
      });
      first.setStatus('pending');
      fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
      await screen.findByText('Digital connection');
      const availability = screen.getByRole('combobox', {
        name: 'Call availability',
      });
      await act(async () =>
        fireEvent.change(availability, { target: { value: 'available' } }),
      );
      await act(async () => receiver.emit('incoming', incoming));
      expect(screen.getByText('Authorized caller')).toBeVisible();
      expect(
        screen.getByText('Canal Digital · Línea principal Digital'),
      ).toBeVisible();
      expect(getVoiceInboundOffer).toHaveBeenCalledWith(
        anotherLead,
        session,
        expect.any(AbortSignal),
      );
      await act(async () => receiver.emit('incoming', incoming));
      expect(incoming.reject).not.toHaveBeenCalled();
      if (action === 'accept') {
        await act(async () =>
          fireEvent.click(screen.getByRole('button', { name: 'Accept' })),
        );
        expect(incoming.accept).toHaveBeenCalledTimes(1);
        expect(getVoiceInboundOffer).toHaveBeenCalledWith(
          anotherLead,
          session,
          expect.any(AbortSignal),
          'accept',
        );
        await act(async () => {
          first.setStatus('open');
          first.emit('accept');
        });
        finished = true;
        await act(async () => {
          first.setStatus('closed');
          first.emit('disconnect');
        });
      } else if (action === 'decline') {
        await act(async () =>
          fireEvent.click(screen.getByRole('button', { name: 'Decline' })),
        );
        expect(incoming.reject).toHaveBeenCalledTimes(1);
        expect(getVoiceInboundOffer).toHaveBeenCalledWith(
          anotherLead,
          session,
          expect.any(AbortSignal),
          'decline',
        );
      } else {
        await act(async () => {
          first.setStatus('closed');
          first.emit('cancel');
        });
      }
      expect(
        screen.queryByRole('button', { name: 'Accept' }),
      ).not.toBeInTheDocument();
      expect(receiver.destroy).not.toHaveBeenCalled();
      finished = false;
      second.setStatus('pending');
      const next = Object.assign(second, {
        customParameters: new Map([['inconnectVoiceCallId', originalLead]]),
        reject: jest.fn(),
      });
      await act(async () => receiver.emit('incoming', next));
      expect(next.reject).not.toHaveBeenCalled();
      expect(
        await screen.findByRole('button', { name: 'Accept' }),
      ).toBeVisible();
    },
  );

  it('opens Phone from the default layout sidebar with outbound disabled and no free-dial grant', async () => {
    jest.mocked(getVoicePhoneAccess).mockResolvedValue(true);
    jest.mocked(getVoiceStatus).mockResolvedValue('disabled');
    jest.mocked(getVoiceRecents).mockResolvedValue({ next: null, rows: [] });
    setup(true);

    const sidebar = screen.getByRole('navigation');
    fireEvent.click(
      await within(sidebar).findByRole('button', { name: 'Phone' }),
    );

    expect(screen.getByRole('heading', { name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Keypad' })).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Phone number' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place call' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Keypad' }), {
      key: 'ArrowRight',
    });
    expect(await screen.findByText('No calls recorded.')).toBeInTheDocument();
    expect(getVoicePhoneAccess).toHaveBeenCalled();
    expect(createVoiceSession).not.toHaveBeenCalled();
    expect(createManualVoiceSession).not.toHaveBeenCalled();
  });

  it('shares one phone-access check with the sidebar and opens and closes the existing phone by keyboard', async () => {
    setup(true);
    const launch = await screen.findByRole('button', { name: 'Open phone' });
    expect(getVoicePhoneAccess).toHaveBeenCalledTimes(1);
    expect(getVoiceInboundConnections).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Phone number' })).toBeNull();

    launch.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Open phone' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeVisible();
    expect(
      screen.getByRole('complementary', { name: 'Softphone' }),
    ).toHaveFocus();
    await userEvent.tab();
    expect(
      screen.getByRole('button', { name: 'Minimize softphone' }),
    ).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('textbox', { name: 'Phone number' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand softphone' }));
    expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close softphone' }));
    expect(screen.getByRole('button', { name: 'Open phone' })).toHaveFocus();
    expect(getVoicePhoneAccess).toHaveBeenCalledTimes(1);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(Device).not.toHaveBeenCalled();
    expect(createManualVoiceSession).not.toHaveBeenCalled();
    expect(startVoiceInboundSession).not.toHaveBeenCalled();
    expect(setVoiceInboundPreference).not.toHaveBeenCalled();
  });

  it('hides both entry points when authorized Phone access is denied', async () => {
    jest.mocked(getVoicePhoneAccess).mockRejectedValue(new Error('Forbidden'));
    setup(true);
    await act(async () => undefined);
    expect(getVoicePhoneAccess).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Open phone' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Phone' })).toBeNull();
    expect(Device).not.toHaveBeenCalled();
  });

  const openPhone = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Call lead' }));
    const getDialButton = () =>
      screen.getByRole('button', { name: 'Place call' });
    await waitFor(() => expect(getDialButton()).toBeEnabled());
    return getDialButton();
  };

  it('opens the global keypad, precaches a recent number for review and starts only on confirmation', async () => {
    const { first, device } = setup();
    jest.mocked(getVoiceRecents).mockResolvedValue({
      next: null,
      rows: [
        {
          id: originalLead,
          recordId: null,
          name: null,
          destination,
          createdAt: '2026-11-25T18:00:00Z',
          direction: 'outbound',
          status: 'finished',
          result: 'answered',
          answeredAt: null,
          endedAt: null,
          durationSeconds: 30,
        },
      ],
    });
    jest.mocked(lookupVoiceNumber).mockResolvedValue({
      candidates: [],
      next: null,
      destination,
      canCall: true,
      canCallUnlinked: true,
    });
    jest.mocked(createManualVoiceSession).mockResolvedValue({
      token: 'new-token',
      destination,
      intentId: anotherLead,
      intentExpiresAt: Date.now() + 45_000,
    });
    jest.mocked(getManualVoiceCallProgress).mockResolvedValue({
      id: anotherLead,
      status: 'reserved',
      result: null,
      answeredAt: null,
      endedAt: null,
      durationSeconds: null,
      observedAt: Date.now(),
    });

    fireEvent.click(screen.getByRole('link', { name: 'Messaging' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const input = screen.getByRole('textbox', { name: 'Phone number' });
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    expect(input).toHaveValue('1');
    fireEvent.click(screen.getByRole('button', { name: 'Delete last digit' }));
    expect(input).toHaveValue('');
    expect(first.sendDigits).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: 'Recents' }));
    const redial = await screen.findByRole('button', {
      name: `Redial ${destination}`,
    });
    fireEvent.click(redial);
    expect(screen.getByRole('textbox', { name: 'Phone number' })).toHaveValue(
      destination,
    );
    expect(lookupVoiceNumber).not.toHaveBeenCalled();
    expect(createManualVoiceSession).not.toHaveBeenCalled();
    const dial = await screen.findByRole('button', { name: 'Place call' });
    expect(dial).toBeDisabled();
    await waitFor(() => expect(dial).toBeEnabled());
    expect(lookupVoiceNumber).toHaveBeenCalledWith(
      destination,
      expect.any(AbortSignal),
      undefined,
    );
    await act(async () => fireEvent.click(dial));

    expect(createManualVoiceSession).toHaveBeenCalledWith(
      destination,
      null,
      expect.any(AbortSignal),
    );
    expect(device.connect).toHaveBeenCalledWith({
      params: { intentId: anotherLead },
    });
    expect(
      screen.queryByRole('textbox', { name: 'Phone number' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'Recents' }),
    ).not.toBeInTheDocument();
    expect(first.sendDigits).not.toHaveBeenCalled();
  });

  it('debounces valid pasted numbers and ignores an older response after the destination changes', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const alternate = '+14155552671';
    const result = {
      candidates: [{ name: 'Original lead', recordId: originalLead }],
      next: null,
      destination,
      canCall: true,
      canCallUnlinked: false,
    };
    let resolveOld: (value: VoiceLookup) => void = () => undefined;
    jest
      .mocked(lookupVoiceNumber)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockResolvedValueOnce({
        ...result,
        destination: alternate,
        candidates: [{ name: 'Another lead', recordId: anotherLead }],
      });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const field = screen.getByRole('textbox', { name: 'Phone number' });
    const dial = screen.getByRole('button', { name: 'Place call' });
    for (const value of ['2', '+1 201', '*123#', '911']) {
      fireEvent.change(field, { target: { value } });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500);
      });
    }
    expect(lookupVoiceNumber).not.toHaveBeenCalled();
    expect(dial).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear number' }));
    await user.click(field);
    await user.paste('+1 (201) 555-0123');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(499);
    });
    expect(lookupVoiceNumber).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(lookupVoiceNumber).toHaveBeenCalledTimes(1);
    const firstSignal = jest.mocked(lookupVoiceNumber).mock.calls[0][1];
    fireEvent.change(field, { target: { value: alternate } });
    expect(firstSignal.aborted).toBe(true);
    expect(dial).toBeDisabled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText('Another lead')).toBeInTheDocument();
    expect(dial).toBeEnabled();
    await act(async () => resolveOld(result));
    expect(screen.queryByText('Original lead')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear number' }));
    expect(screen.queryByText('Another lead')).not.toBeInTheDocument();
    expect(dial).toBeDisabled();
    expect(createManualVoiceSession).not.toHaveBeenCalled();
  });

  it('keeps dialing blocked after a lookup error and until a matching Lead is selected explicitly', async () => {
    jest.useFakeTimers();
    jest
      .mocked(lookupVoiceNumber)
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({
        candidates: [
          { name: 'First match', recordId: originalLead },
          { name: 'Second match', recordId: anotherLead },
        ],
        next: null,
        destination,
        canCall: true,
        canCallUnlinked: false,
      })
      .mockResolvedValueOnce({
        candidates: [],
        next: null,
        destination: '+14155552671',
        canCall: true,
        canCallUnlinked: false,
      });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const field = screen.getByRole('textbox', { name: 'Phone number' });
    const dial = screen.getByRole('button', { name: 'Place call' });
    fireEvent.change(field, { target: { value: destination } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Matching Leads could not be verified.',
    );
    expect(dial).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry lookup' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    const second = screen.getByRole('radio', { name: 'Second match' });
    expect(second).not.toBeChecked();
    expect(dial).toBeDisabled();
    fireEvent.click(second);
    expect(dial).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Audio' }));
    expect(field).toHaveValue(destination);
    expect(second).toBeChecked();
    fireEvent.change(field, { target: { value: '+14155552671' } });
    expect(dial).toBeDisabled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText('No associated Lead')).toBeInTheDocument();
    expect(dial).toBeDisabled();
    expect(createManualVoiceSession).not.toHaveBeenCalled();
  });

  it.each(['workspace', 'user'])(
    'cancels lookup and clears the global draft after a %s change',
    async (identity) => {
      jest.useFakeTimers();
      jest
        .mocked(lookupVoiceNumber)
        .mockReturnValue(new Promise(() => undefined));
      const { store } = setup();
      fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Phone number' }), {
        target: { value: destination },
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500);
      });
      const signal = jest.mocked(lookupVoiceNumber).mock.calls[0][1];
      await act(async () => {
        if (identity === 'workspace')
          store.set(currentWorkspaceState.atom, {
            id: 'workspace-b',
          } as CurrentWorkspace);
        else store.set(currentUserState.atom, { id: 'user-b' } as CurrentUser);
      });
      expect(signal.aborted).toBe(true);
      fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
      expect(screen.getByRole('textbox', { name: 'Phone number' })).toHaveValue(
        '',
      );
      expect(createManualVoiceSession).not.toHaveBeenCalled();
    },
  );

  it('requires destination evidence for the timer, keeps it across routes and reuses the device', async () => {
    jest.useFakeTimers();
    const { first, second, device, view } = setup();
    const dialButton = await openPhone();
    expect(Device).not.toHaveBeenCalled();
    expect(screen.getByText('Original lead')).toBeVisible();
    await act(async () => {
      fireEvent.click(dialButton);
      fireEvent.click(dialButton);
    });
    expect(createVoiceSession).toHaveBeenCalledTimes(1);
    expect(device.connect).toHaveBeenCalledWith({
      params: { intentId: anotherLead },
    });
    act(() => {
      first.emit('ringing');
    });
    expect(screen.getByText('Waiting for destination…')).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    act(() => {
      first.emit('accept');
    });
    expect(screen.getByText('Browser connected to Twilio')).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'ringing',
        result: null,
        answeredAt: null,
        endedAt: null,
        durationSeconds: null,
        observedAt: Date.now(),
      }));
    await act(async () => jest.advanceTimersByTime(2_000));
    expect(screen.getByText('Destination ringing…')).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    const answeredAt = new Date(Date.now() + 2_000).toISOString();
    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'answered',
        result: null,
        answeredAt,
        endedAt: null,
        durationSeconds: null,
        observedAt: Date.now(),
      }));
    await act(async () => jest.advanceTimersByTime(2_000));
    expect(screen.getByText('Destination answered')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Minimize softphone' }));
    expect(screen.getByText('Original lead')).toBeVisible();
    const compactControls = within(
      screen.getByRole('group', { name: 'Call controls' }),
    );
    expect(compactControls.getAllByRole('button')).toEqual([
      compactControls.getByRole('button', { name: 'Mute' }),
      compactControls.getByRole('button', { name: 'Hang up' }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    expect(screen.getByText('Original lead')).toBeVisible();
    expect(
      screen.queryByRole('textbox', { name: 'Phone number' }),
    ).not.toBeInTheDocument();
    expect(Device).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    await screen.findByRole('heading', { name: 'Lead list' });
    fireEvent.click(screen.getByRole('link', { name: 'Other lead' }));
    await openPhoneDuringCall();
    expect(screen.getByText('Original lead')).toBeVisible();
    expect(screen.queryByText('Another lead')).not.toBeInTheDocument();
    expect(createVoiceSession).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('link', { name: 'Messaging' }));
    await screen.findByRole('heading', { name: 'Inbox' });
    fireEvent.click(screen.getByRole('button', { name: 'Minimize softphone' }));
    await act(async () => jest.advanceTimersByTime(3_000));
    expect(screen.getByRole('timer')).toHaveTextContent('00:03');
    act(() => {
      first.emit('reconnecting');
    });
    expect(screen.getByText('Reconnecting…')).toBeVisible();
    act(() => {
      first.emit('reconnected');
    });
    expect(screen.getByRole('timer')).toHaveTextContent('00:03');
    fireEvent.click(screen.getByRole('button', { name: /^Mute$/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Unmute$/ }));
    expect(first.mute.mock.calls).toEqual([[true], [false]]);
    fireEvent.click(screen.getByRole('button', { name: 'Expand softphone' }));
    first.disconnect.mockImplementationOnce(() => true);
    fireEvent.click(screen.getByRole('button', { name: 'Hang up' }));
    expect(screen.getByText('Ending call…')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hang up' })).toBeDisabled();
    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'finished',
        result: 'answered',
        answeredAt: null,
        endedAt: new Date().toISOString(),
        durationSeconds: 4,
        observedAt: Date.now(),
      }));
    await act(async () => {
      first.emit('disconnect');
    });
    expect(first.disconnect).toHaveBeenCalledTimes(1);
    expect(first.eventNames()).toEqual([]);
    expect(screen.getByText('Call completed')).toBeVisible();
    await act(async () => jest.advanceTimersByTime(3_000));
    expect(screen.getByRole('timer')).toHaveTextContent('00:04');
    expect(screen.getByText('Connected time')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Audio' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Back to keypad' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Back to recents' }),
    ).toBeVisible();
    expect(device.destroy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('link', { name: 'Other lead' }));
    const nextDialButton = await openPhone();
    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'reserved',
        result: null,
        answeredAt: null,
        endedAt: null,
        durationSeconds: null,
        observedAt: Date.now(),
      }));
    await act(async () => fireEvent.click(nextDialButton));
    expect(createVoiceSession).toHaveBeenLastCalledWith(
      anotherLead,
      expect.any(AbortSignal),
    );
    expect(Device).toHaveBeenCalledTimes(1);
    expect(device.updateToken).toHaveBeenCalledWith(`token-for-${anotherLead}`);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    act(() => {
      second.emit('accept');
    });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Mute$/ })).toBeEnabled();

    view.unmount();
    expect(second.eventNames()).toEqual([]);
    expect(device.listenerCount('error')).toBe(0);
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });

  it('shows effective Voice availability and changes the manual preference without stopping registration', async () => {
    jest.mocked(getVoiceInboundAccess).mockResolvedValue({
      available: true,
      preference: 'available',
      effective: 'busy',
      registered: true,
    });
    jest.mocked(setVoiceInboundPreference).mockResolvedValue({
      available: true,
      preference: 'unavailable',
      effective: 'busy',
      registered: true,
    });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const selector = await screen.findByRole('combobox', {
      name: 'Call availability',
    });
    expect(selector).toHaveDisplayValue('Busy');
    await act(async () =>
      fireEvent.change(selector, { target: { value: 'unavailable' } }),
    );
    expect(selector).toHaveDisplayValue('Busy');
    expect(setVoiceInboundPreference).toHaveBeenCalledWith(
      'unavailable',
      expect.any(AbortSignal),
    );
    expect(updateVoiceInboundSession).not.toHaveBeenCalled();
  });

  it('waits for backend availability and revokes reception through the same selector', async () => {
    const sessionId = '00000000-0000-4000-8000-000000000003';
    jest.mocked(getVoiceInboundAccess).mockResolvedValue({
      available: true,
      preference: 'offline',
      registered: false,
      effective: 'offline',
    });
    jest
      .mocked(setVoiceInboundPreference)
      .mockImplementation(async (preference) => ({
        available: true,
        preference,
        registered: false,
        effective: 'offline',
      }));
    jest
      .mocked(startVoiceInboundSession)
      .mockResolvedValue({ id: sessionId, token: 'inbound-token' });
    jest.mocked(updateVoiceInboundSession).mockResolvedValue({});
    const { device } = setup();
    const receiver = Object.assign(device, {
      state: 'unregistered',
      register: jest.fn(async () => {
        receiver.state = 'registered';
        receiver.emit('registered');
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const selector = await screen.findByRole('combobox', {
      name: 'Call availability',
    });
    expect(selector).toHaveDisplayValue('Offline');
    await act(async () =>
      fireEvent.change(selector, { target: { value: 'available' } }),
    );
    expect(receiver.register).toHaveBeenCalledTimes(1);
    expect(selector).not.toHaveDisplayValue('Available');
    await act(async () =>
      fireEvent.change(selector, { target: { value: 'offline' } }),
    );
    expect(setVoiceInboundPreference).toHaveBeenLastCalledWith(
      'offline',
      expect.any(AbortSignal),
    );
    expect(selector).toHaveDisplayValue('Offline');
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });

  it('keeps an accepted inbound call connected when reception is switched offline', async () => {
    const sessionId = '00000000-0000-4000-8000-000000000003';
    jest.mocked(getVoiceInboundAccess).mockResolvedValue({
      available: true,
      preference: 'unavailable',
      registered: false,
      effective: 'offline',
    });
    jest
      .mocked(setVoiceInboundPreference)
      .mockImplementation(async (preference) => ({
        available: true,
        preference,
        registered: false,
        effective: preference === 'offline' ? 'busy' : 'offline',
      }));
    jest
      .mocked(startVoiceInboundSession)
      .mockResolvedValue({ id: sessionId, token: 'inbound-token' });
    jest.mocked(updateVoiceInboundSession).mockResolvedValue({});
    jest.mocked(getVoiceInboundOffer).mockImplementation(async (id) => ({
      id,
      recordId: null,
      name: null,
      number: destination,
      status: 'ringing',
      result: null,
      answeredAt: null,
      endedAt: null,
      durationSeconds: null,
      observedAt: Date.now(),
    }));
    const { first, device } = setup();
    const receiver = Object.assign(device, {
      state: 'unregistered',
      register: jest.fn(async () => {
        receiver.state = 'registered';
        receiver.emit('registered');
      }),
      unregister: jest.fn().mockResolvedValue(undefined),
    });
    first.setStatus('pending');
    const incoming = Object.assign(first, {
      customParameters: new Map([['inconnectVoiceCallId', anotherLead]]),
      accept: jest.fn(),
      reject: jest.fn(),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Phone' }));
    const selector = await screen.findByRole('combobox', {
      name: 'Call availability',
    });
    await act(async () =>
      fireEvent.change(selector, { target: { value: 'available' } }),
    );
    await act(async () => {
      receiver.emit('incoming', incoming);
    });
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Accept' })),
    );
    await act(async () => {
      first.setStatus('open');
      first.emit('accept');
    });
    const activeSelector = screen.getByRole('combobox', {
      name: 'Call availability',
    });
    await act(async () =>
      fireEvent.change(activeSelector, { target: { value: 'offline' } }),
    );
    expect(receiver.unregister).toHaveBeenCalledTimes(1);
    expect(incoming.disconnect).not.toHaveBeenCalled();
    expect(incoming.reject).not.toHaveBeenCalled();
    expect(device.destroy).not.toHaveBeenCalled();
    expect(activeSelector).toHaveDisplayValue('Busy');
  });

  it.each(['V2.1', 'Conference'])(
    'shows %s incoming controls and opens Recents after completion without retiring the registered device',
    async (mode) => {
      const sessionId = '00000000-0000-4000-8000-000000000003';
      jest.mocked(getVoiceInboundAccess).mockResolvedValue({ available: true });
      jest
        .mocked(startVoiceInboundSession)
        .mockResolvedValue({ id: sessionId, token: 'inbound-token' });
      jest.mocked(updateVoiceInboundSession).mockResolvedValue({});
      jest.mocked(getVoiceRecents).mockResolvedValue({ rows: [], next: null });
      if (mode === 'Conference') {
        jest.mocked(getVoiceConference).mockResolvedValue({
          id: anotherLead,
          connected: false,
          ended: false,
          answeredAt: null,
          observedAt: Date.now(),
          hold: false,
          pendingHold: null,
          canHold: false,
          canTransfer: false,
          transfer: null,
          lastOutcome: null,
          error: null,
        });
      }
      let finished = false;
      jest.mocked(getVoiceInboundOffer).mockImplementation(async (id) => ({
        id,
        recordId: originalLead,
        name: 'Incoming Lead',
        number: destination,
        status: finished ? 'finished' : 'ringing',
        result: finished ? 'answered' : null,
        answeredAt: null,
        endedAt: finished ? new Date().toISOString() : null,
        durationSeconds: finished ? 21 : null,
        observedAt: Date.now(),
      }));
      const { first, device } = setup();
      const receiver = Object.assign(device, {
        state: 'unregistered',
        register: jest.fn(async () => {
          receiver.state = 'registered';
          receiver.emit('registered');
        }),
      });
      first.setStatus('pending');
      const incoming = Object.assign(first, {
        customParameters: new Map([['inconnectVoiceCallId', anotherLead]]),
        accept: jest.fn(),
        reject: jest.fn(),
      });

      const phone = await screen.findByRole('button', { name: 'Phone' });
      await act(async () => fireEvent.click(phone));
      const receive = await screen.findByRole('button', {
        name: 'Receive calls',
      });
      await act(async () => fireEvent.click(receive));
      expect(await screen.findByText('Ready to receive calls')).toBeVisible();
      expect(
        screen.queryByRole('button', { name: 'Accept' }),
      ).not.toBeInTheDocument();
      await act(async () => {
        receiver.emit('incoming', incoming);
      });
      expect(getVoiceInboundOffer).toHaveBeenCalledWith(
        anotherLead,
        sessionId,
        expect.anything(),
      );
      expect(screen.getByText('Incoming call')).toBeVisible();
      expect(screen.getByText('+1 201 555 0123')).toBeVisible();
      const [decline, accept] = within(
        screen.getByRole('group', { name: 'Incoming call controls' }),
      ).getAllByRole('button');
      expect(decline).toHaveAccessibleName('Decline');
      expect(accept).toHaveAccessibleName('Accept');
      await act(async () => fireEvent.click(accept));
      expect(incoming.accept).toHaveBeenCalledTimes(1);
      act(() => {
        first.setStatus('open');
        first.emit('accept');
      });
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Audio' })),
      );
      expect(
        screen.getByRole('combobox', { name: 'Microphone' }),
      ).toBeVisible();

      finished = true;
      await act(async () => {
        first.setStatus('closed');
        first.emit('disconnect');
      });
      expect(await screen.findByText('Call completed')).toBeVisible();
      expect(screen.getByText('Connected time')).toBeVisible();
      expect(screen.getByRole('timer')).toHaveTextContent('00:21');
      expect(
        screen.queryByRole('button', { name: 'Audio' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('combobox', { name: 'Microphone' }),
      ).not.toBeInTheDocument();
      await act(async () =>
        fireEvent.click(
          screen.getByRole('button', { name: 'Back to recents' }),
        ),
      );
      expect(
        await screen.findByRole('tabpanel', { name: 'Recents' }),
      ).toBeVisible();
      expect(screen.getByText('Ready to receive calls')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Phone' })).toBeVisible();
      expect(receiver.register).toHaveBeenCalledTimes(1);
      expect(receiver.destroy).not.toHaveBeenCalled();
    },
  );

  it('sends only clicked tones to the authorized open call and keeps the keypad across routes', async () => {
    jest.useFakeTimers();
    const { first, device } = setup();
    const dialButton = await openPhone();
    await act(async () => fireEvent.click(dialButton));
    const keypad = screen.getByRole('button', { name: 'Keypad' });
    expect(Logger.setLevel).toHaveBeenCalledWith('silent', false);
    expect(keypad).toBeDisabled();
    expect(keypad).toHaveAttribute('aria-pressed', 'false');
    first.setStatus('open');
    act(() => first.emit('accept'));
    expect(keypad).toBeDisabled();

    jest
      .mocked(getVoiceCallProgress)
      .mockImplementation(async (_recordId, id) => ({
        id,
        status: 'answered',
        result: null,
        answeredAt: new Date().toISOString(),
        endedAt: null,
        durationSeconds: null,
        observedAt: Date.now(),
      }));
    await act(async () => jest.advanceTimersByTime(2_000));
    const controls = within(
      screen.getByRole('group', { name: 'Call controls' }),
    );
    const audio = controls.getByRole('button', { name: 'Audio' });
    const hangUp = controls.getByRole('button', { name: 'Hang up' });
    expect(controls.getAllByRole('button')).toEqual([
      controls.getByRole('button', { name: 'Mute' }),
      keypad,
      audio,
      hangUp,
    ]);
    fireEvent.click(keypad);
    expect(keypad).toHaveAttribute('aria-pressed', 'true');
    expect(keypad).toHaveAttribute('aria-controls');
    fireEvent.click(audio);
    expect(audio).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Microphone' })).toBeVisible();
    expect(
      screen.queryByRole('group', { name: 'Phone keypad' }),
    ).not.toBeInTheDocument();
    fireEvent.click(audio);
    expect(audio).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.queryByRole('combobox', { name: 'Microphone' }),
    ).not.toBeInTheDocument();
    fireEvent.click(keypad);
    expect(controls.getByRole('button', { name: 'Hang up' })).toBe(hangUp);
    for (const digit of '0123456789*#') {
      const name = digit === '*' ? 'Star' : digit === '#' ? 'Pound' : digit;
      fireEvent.click(screen.getByRole('button', { name }));
    }
    expect(first.sendDigits.mock.calls).toEqual(
      [...'0123456789*#'].map((digit) => [digit]),
    );

    fireEvent.keyDown(document.body, { key: '8' });
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(screen.getByRole('group', { name: 'Phone keypad' })).toBeVisible();
    expect(first.sendDigits).toHaveBeenCalledTimes(12);

    first.sendDigits.mockImplementationOnce(() => {
      throw new Error('send failed');
    });
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    expect(
      screen.getByText('The tone could not be sent. Try again.'),
    ).toBeVisible();
    first.sendDigits.mockImplementationOnce(() => {
      first.emit('error', new Error('signaling disconnected'));
    });
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(first.disconnect).not.toHaveBeenCalled();
    expect(device.destroy).not.toHaveBeenCalled();

    act(() => first.emit('reconnecting'));
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled();
    act(() => first.emit('reconnected'));
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled();
    first.setStatus('closed');
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    expect(first.sendDigits).toHaveBeenCalledTimes(14);
    first.setStatus('open');
    fireEvent.click(keypad);
    expect(keypad).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(keypad);
    expect(
      screen.queryByText('The tone could not be sent. Try again.'),
    ).not.toBeInTheDocument();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Hang up' })),
    );
    expect(
      screen.queryByRole('group', { name: 'Phone keypad' }),
    ).not.toBeInTheDocument();
    expect(createVoiceSession).toHaveBeenCalledTimes(1);
  });

  it('offers audio setup before dialing and keeps the supported control usable', async () => {
    const microphone: MediaDeviceInfo = {
      kind: 'audioinput',
      deviceId: 'usb-mic',
      label: 'USB mic',
      groupId: 'fixture',
      toJSON: () => ({}),
    };
    const stop = jest.fn();
    const getUserMedia = jest.fn().mockResolvedValue({
      getTracks: () => [{ stop }],
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: jest.fn().mockResolvedValue([microphone]),
      },
    });
    const { device } = setup();
    const sdkAudio = Object.assign(new EventEmitter(), {
      availableInputDevices: new Map([[microphone.deviceId, microphone]]),
      availableOutputDevices: new Map(),
      speakerDevices: { get: () => new Set() },
      isOutputSelectionSupported: false,
      setInputDevice: jest.fn().mockResolvedValue(undefined),
      unsetInputDevice: jest.fn().mockResolvedValue(undefined),
    });
    Object.assign(device, { audio: sdkAudio });

    const dialButton = await openPhone();
    fireEvent.click(screen.getByRole('button', { name: 'Audio' }));
    expect(
      await screen.findByRole('option', { name: 'USB mic' }),
    ).toBeVisible();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(
      screen.getByRole('combobox', { name: 'Audio output' }),
    ).toBeDisabled();
    await act(async () =>
      fireEvent.click(
        screen.getByRole('button', { name: 'Allow microphone access' }),
      ),
    );
    expect(stop).toHaveBeenCalledTimes(1);
    const input = screen.getByRole('combobox', { name: 'Microphone' });
    fireEvent.change(input, { target: { value: microphone.deviceId } });
    expect(input).toHaveValue(microphone.deviceId);
    expect(sdkAudio.setInputDevice).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(dialButton));
    expect(sdkAudio.setInputDevice).toHaveBeenCalledWith(microphone.deviceId);
    expect(device.connect).toHaveBeenCalledTimes(1);
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Hang up' })),
    );
    expect(sdkAudio.unsetInputDevice).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('combobox', { name: 'Microphone' }),
    ).not.toBeInTheDocument();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Back to keypad' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Audio' }));
    expect(
      await screen.findByRole('combobox', { name: 'Microphone' }),
    ).toHaveValue(microphone.deviceId);
  });

  const openPhoneDuringCall = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Call lead' }));
    expect(
      screen.queryByRole('button', { name: 'Place call' }),
    ).not.toBeInTheDocument();
  };

  it.each(['workspace', 'user', 'logout'])(
    'clears the active call and lead details on %s change',
    async (scope) => {
      const { first, device, store } = setup();
      const dialButton = await openPhone();
      await act(async () => fireEvent.click(dialButton));
      act(() => {
        first.emit('accept');
      });
      expect(screen.getByText('Original lead')).toBeVisible();

      act(() => {
        if (scope === 'workspace')
          store.set(currentWorkspaceState.atom, {
            id: 'workspace-b',
          } as CurrentWorkspace);
        else if (scope === 'user')
          store.set(currentUserState.atom, { id: 'user-b' } as CurrentUser);
        else store.set(isCookieAuthActiveState.atom, false);
      });

      expect(
        screen.queryByRole('complementary', { name: 'Softphone' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(destination, { exact: false }),
      ).not.toBeInTheDocument();
      expect(first.eventNames()).toEqual([]);
      expect(device.listenerCount('error')).toBe(0);
      expect(device.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it('stops and clears call details when Voice authorization is lost', async () => {
    jest.useFakeTimers();
    const { first, device } = setup();
    const dialButton = await openPhone();
    await act(async () => fireEvent.click(dialButton));
    act(() => {
      first.emit('accept');
    });
    jest.mocked(getVoiceStatus).mockResolvedValue('disabled');

    await act(async () => jest.advanceTimersByTime(15_000));

    expect(screen.queryByText('Original lead')).not.toBeInTheDocument();
    expect(
      screen.queryByText(destination, { exact: false }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Outbound Voice is disabled.')).toBeVisible();
    expect(first.eventNames()).toEqual([]);
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });

  it('hangs up and removes the name and number when the original record is no longer readable', async () => {
    const { first, device } = setup();
    const dialButton = await openPhone();
    await act(async () => fireEvent.click(dialButton));
    act(() => {
      first.emit('accept');
    });
    expect(screen.getByText('Original lead')).toBeVisible();

    jest.mocked(useVoiceLeadDetails).mockReturnValue({ status: 'unavailable' });
    await act(async () => {
      first.emit('reconnecting');
    });

    expect(screen.queryByText('Original lead')).not.toBeInTheDocument();
    expect(
      screen.queryByText(destination, { exact: false }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Voice authorization could not be verified for this lead.',
      ),
    ).toBeVisible();
    expect(first.eventNames()).toEqual([]);
    expect(device.destroy).toHaveBeenCalledTimes(1);
  });
});
