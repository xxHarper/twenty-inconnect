import { VoiceCallHistory } from '@/inconnect-voice/components/VoiceCallHistory';
import { VoiceRecents } from '@/inconnect-voice/components/VoiceRecents';
import {
  getVoiceHistory,
  getVoiceRecents,
  getVoiceRecordingUrl,
  listVoiceRecordings,
  type VoiceCallHistory as HistoryPage,
  type VoiceRecents as RecentsPage,
} from '@/inconnect-voice/utils/voiceApi';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createStore, Provider } from 'jotai';

jest.mock('@/inconnect-voice/utils/voiceApi', () => ({
  getVoiceHistory: jest.fn(),
  getVoiceRecents: jest.fn(),
  listVoiceRecordings: jest.fn(),
  getVoiceRecordingPath: jest.fn(),
  getVoiceRecordingUrl: jest.fn(),
}));
jest.mock('@/localization/hooks/useDateTimeFormat', () => ({
  useDateTimeFormat: () => ({ timeZone: 'America/Mexico_City' }),
}));
jest.mock('@/apollo/utils/getIsCookieAuthActive', () => ({
  getIsCookieAuthActive: () => true,
}));

const uuid = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`;
const recordId = uuid('01');
const callId = uuid('02');
const recordingId = uuid('03');
const row = {
  id: callId,
  direction: 'inbound' as const,
  status: 'finished' as const,
  result: 'answered' as const,
  answeredAt: null,
  endedAt: null,
  durationSeconds: 23,
  createdAt: '2026-12-01T17:39:00.000Z',
  hasRecording: true,
};
const history: HistoryPage = {
  attempts: 1,
  answered: 1,
  durationSeconds: '23',
  next: null,
  rows: [{ ...row, actorLabel: 'Pilot operator', canReconcile: false }],
};
const recents: RecentsPage = {
  next: null,
  rows: [
    { ...row, recordId, destination: '+525500000001', name: 'Pilot Lead' },
  ],
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const result = new Promise<T>((fulfill) => {
    resolve = fulfill;
  });
  return { result, resolve };
};

const openDetails = (label: string) => {
  const details = screen
    .getByText(label, { selector: 'summary' })
    .closest('details');
  if (!details) throw new Error('Details not found');
  details.open = true;
  fireEvent(details, new Event('toggle'));
  return details;
};

const renderSurface = (surface: 'Calls' | 'Recents') => {
  const store = createStore();
  const view = (leadId: string) => (
    <Provider store={store}>
      <I18nProvider i18n={i18n}>
        <div data-testid="voice-scroll">
          {surface === 'Calls' ? (
            <VoiceCallHistory recordId={leadId} />
          ) : (
            <VoiceRecents onRedial={jest.fn()} />
          )}
        </div>
      </I18nProvider>
    </Provider>
  );
  const rendered = render(view(recordId));
  return {
    ...rendered,
    switchLead: (leadId: string) => rendered.rerender(view(leadId)),
  };
};

const startPlayback = async () => {
  const player = await screen.findByRole('group', { name: 'Call recording' });
  const audio = player.querySelector('audio');
  if (!audio) throw new Error('Audio element not found');
  expect(audio).not.toHaveAttribute('src');
  expect(screen.getByLabelText('Audio duration')).toHaveTextContent('0:19');
  expect(
    screen.getByRole('slider', { name: 'Recording progress' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Play recording' }));
  await screen.findByRole('button', { name: 'Pause recording' });
  return { player, audio };
};

describe('Voice history refresh', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(listVoiceRecordings).mockResolvedValue([
      {
        id: recordingId,
        capture: 'completed',
        ingestion: 'available',
        durationSeconds: 19,
        canDownload: false,
      },
    ]);
    jest.mocked(getVoiceRecordingUrl).mockReturnValue('/voice/local-recording');
    jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'paused', {
          value: false,
          configurable: true,
        });
        fireEvent.play(this);
        return Promise.resolve();
      });
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'paused', {
          value: true,
          configurable: true,
        });
      });
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it.each(['Calls', 'Recents'] as const)(
    'requeries %s by channel from the first page and drops the previous rows',
    async (surface) => {
      const channels = [{ id: uuid('04'), name: 'Digital' }];
      const filteredHistory = deferred<HistoryPage>();
      const filteredRecents = deferred<RecentsPage>();

      jest
        .mocked(getVoiceHistory)
        .mockResolvedValueOnce({ ...history, channels, next: callId })
        .mockResolvedValueOnce({ ...history, channels })
        .mockReturnValueOnce(filteredHistory.result);
      jest
        .mocked(getVoiceRecents)
        .mockResolvedValueOnce({ ...recents, channels, next: callId })
        .mockResolvedValueOnce({ ...recents, channels })
        .mockReturnValueOnce(filteredRecents.result);
      renderSurface(surface);

      const previousRow = surface === 'Calls' ? 'Pilot operator' : 'Pilot Lead';
      await screen.findByText(previousRow);
      fireEvent.click(screen.getByRole('button', { name: /next/i }));
      const filter = await screen.findByRole('combobox', {
        name: 'Filter by channel',
      });
      expect(filter).toHaveValue('');
      fireEvent.change(filter, { target: { value: channels[0].id } });

      if (surface === 'Calls')
        expect(getVoiceHistory).toHaveBeenLastCalledWith(
          recordId,
          expect.anything(),
          undefined,
          channels[0].id,
        );
      else
        expect(getVoiceRecents).toHaveBeenLastCalledWith(
          expect.anything(),
          undefined,
          channels[0].id,
        );
      expect(screen.queryByText(previousRow)).not.toBeInTheDocument();

      await act(async () => {
        filteredHistory.resolve({
          ...history,
          channels,
          rows: [],
          attempts: 0,
          answered: 0,
          durationSeconds: '0',
        });
        filteredRecents.resolve({ ...recents, channels, rows: [] });
      });

      expect(await screen.findByText('No calls recorded.')).toBeVisible();
      expect(
        screen.getByRole('combobox', { name: 'Filter by channel' }),
      ).toHaveValue(channels[0].id);
    },
  );

  it.each(['Calls', 'Recents'] as const)(
    'keeps expanded details and the player mounted in %s while a focus refresh is pending',
    async (surface) => {
      const historyRefresh = deferred<HistoryPage>();
      const recentRefresh = deferred<RecentsPage>();
      jest
        .mocked(getVoiceHistory)
        .mockResolvedValueOnce(history)
        .mockReturnValueOnce(historyRefresh.result);
      jest
        .mocked(getVoiceRecents)
        .mockResolvedValueOnce(recents)
        .mockReturnValueOnce(recentRefresh.result);
      renderSurface(surface);
      await screen.findByText(
        surface === 'Calls' ? 'Pilot operator' : 'Pilot Lead',
      );
      const callDetails =
        surface === 'Calls' ? openDetails('Show call details') : undefined;
      const recordingDetails = openDetails('Recordings');
      const { player, audio } = await startPlayback();
      Object.defineProperty(audio, 'duration', {
        value: 18.5,
        configurable: true,
      });
      fireEvent.durationChange(audio);
      expect(screen.getByLabelText('Audio duration')).toHaveTextContent('0:18');
      fireEvent.change(
        screen.getByRole('slider', { name: 'Recording progress' }),
        { target: { value: '9.5' } },
      );
      fireEvent.change(
        screen.getByRole('combobox', { name: 'Playback speed' }),
        { target: { value: '1.5' } },
      );
      fireEvent.change(
        screen.getByRole('slider', { name: 'Recording volume' }),
        { target: { value: '0.4' } },
      );
      fireEvent.click(screen.getByRole('button', { name: 'Mute recording' }));
      if (surface === 'Recents')
        fireEvent.click(
          screen.getByRole('button', { name: 'Pause recording' }),
        );
      const segmentReads = jest.mocked(listVoiceRecordings).mock.calls.length;
      const viewport = screen.getByTestId('voice-scroll');
      viewport.scrollTop = 160;
      fireEvent(window, new Event('blur'));
      fireEvent.focus(window);
      fireEvent(document, new Event('visibilitychange'));
      const request = surface === 'Calls' ? getVoiceHistory : getVoiceRecents;
      await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

      expect(screen.getByRole('group', { name: 'Call recording' })).toBe(
        player,
      );
      expect(recordingDetails).toHaveAttribute('open');
      expect(callDetails ?? recordingDetails).toHaveAttribute('open');
      expect(viewport.scrollTop).toBe(160);
      expect(screen.queryByText('Loading calls…')).not.toBeInTheDocument();

      await act(async () => {
        historyRefresh.resolve({
          ...history,
          rows: [
            {
              ...history.rows[0],
              id: uuid('04'),
              actorLabel: 'New operator',
              createdAt: '2026-12-01T17:41:00.000Z',
              hasRecording: false,
            },
            { ...history.rows[0], durationSeconds: 28 },
          ],
        });
        recentRefresh.resolve({
          ...recents,
          rows: [
            {
              ...recents.rows[0],
              id: uuid('04'),
              name: 'New Lead',
              createdAt: '2026-12-01T17:41:00.000Z',
              hasRecording: false,
            },
            { ...recents.rows[0], durationSeconds: 28 },
          ],
        });
      });
      expect(
        screen.getByText(surface === 'Calls' ? 'New operator' : 'New Lead'),
      ).toBeVisible();
      expect(screen.getByRole('group', { name: 'Call recording' })).toBe(
        player,
      );
      expect(recordingDetails).toHaveAttribute('open');
      expect(viewport.scrollTop).toBe(160);
      expect(request).toHaveBeenCalledTimes(2);
      expect(listVoiceRecordings).toHaveBeenCalledTimes(segmentReads + 1);
      expect(getVoiceRecordingUrl).toHaveBeenCalledTimes(1);
      expect(player.querySelector('audio')).toBe(audio);
      expect(audio.currentTime).toBe(9.5);
      expect(audio.paused).toBe(surface === 'Recents');
      expect(audio.playbackRate).toBe(1.5);
      expect(audio.volume).toBe(0.4);
      expect(audio.muted).toBe(true);
      expect(
        screen.getByRole('slider', { name: 'Recording progress' }),
      ).toHaveValue('9.5');
      expect(
        screen.getByRole('button', { name: 'Unmute recording' }),
      ).toBeVisible();
      expect(
        screen.queryByRole('button', { name: 'Download recording' }),
      ).not.toBeInTheDocument();
    },
  );

  it('releases the audio when recording authorization is denied on return', async () => {
    jest.mocked(getVoiceHistory).mockResolvedValue(history);
    renderSurface('Calls');
    await screen.findByText('Pilot operator');
    openDetails('Show call details');
    const recordings = openDetails('Recordings');
    const { audio } = await startPlayback();
    jest
      .mocked(listVoiceRecordings)
      .mockRejectedValueOnce(new Error('Forbidden'));

    fireEvent(document, new Event('visibilitychange'));

    await screen.findByRole('alert');
    expect(recordings).toHaveAttribute('open');
    expect(
      screen.queryByRole('group', { name: 'Call recording' }),
    ).not.toBeInTheDocument();
    expect(audio).not.toHaveAttribute('src');
    expect(audio.paused).toBe(true);
  });

  it('cleans up the previous Lead before displaying a different one', async () => {
    const nextLead = deferred<HistoryPage>();
    jest
      .mocked(getVoiceHistory)
      .mockResolvedValueOnce(history)
      .mockReturnValueOnce(nextLead.result);
    const { switchLead } = renderSurface('Calls');
    await screen.findByText('Pilot operator');
    openDetails('Show call details');
    openDetails('Recordings');
    const { audio } = await startPlayback();

    switchLead(uuid('05'));

    expect(screen.getByText('Loading calls…')).toBeVisible();
    expect(audio).not.toHaveAttribute('src');
    expect(audio.paused).toBe(true);
    await act(async () => {
      nextLead.resolve({
        ...history,
        rows: [
          {
            ...history.rows[0],
            id: uuid('06'),
            actorLabel: 'Different Lead operator',
          },
        ],
      });
    });
    expect(screen.getByText('Different Lead operator')).toBeVisible();
    expect(
      screen
        .getByText('Show call details', { selector: 'summary' })
        .closest('details'),
    ).not.toHaveAttribute('open');
    expect(
      screen.queryByRole('group', { name: 'Call recording' }),
    ).not.toBeInTheDocument();
  });

  it('releases the audio when a Recents refresh removes the call', async () => {
    jest
      .mocked(getVoiceRecents)
      .mockResolvedValueOnce(recents)
      .mockResolvedValueOnce({ ...recents, rows: [] });
    renderSurface('Recents');
    await screen.findByText('Pilot Lead');
    openDetails('Recordings');
    const { audio } = await startPlayback();

    fireEvent.focus(window);

    await screen.findByText('No calls recorded.');
    expect(audio).not.toHaveAttribute('src');
    expect(audio.paused).toBe(true);
  });
});
