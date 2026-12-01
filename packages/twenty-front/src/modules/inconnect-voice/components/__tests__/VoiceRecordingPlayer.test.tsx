import { VoiceRecordingPlayer } from '@/inconnect-voice/components/VoiceRecordingPlayer';
import {
  getVoiceRecordingUrl,
  listVoiceRecordings,
  type VoiceRecordingSegment,
} from '@/inconnect-voice/utils/voiceApi';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createStore, Provider } from 'jotai';

jest.mock('@/apollo/utils/getIsCookieAuthActive', () => ({
  getIsCookieAuthActive: () => true,
}));
jest.mock('@/inconnect-voice/utils/voiceApi', () => ({
  getVoiceRecordingPath: jest.fn(() => 'history/pilot'),
  getVoiceRecordingUrl: jest.fn(() => 'http://localhost/authorized-recording'),
  listVoiceRecordings: jest.fn(),
}));

const first: VoiceRecordingSegment = {
  id: '00000000-0000-4000-8000-000000000001',
  capture: 'completed',
  ingestion: 'available',
  durationSeconds: 12,
  canDownload: false,
};
const second: VoiceRecordingSegment = {
  ...first,
  id: '00000000-0000-4000-8000-000000000002',
};

const renderPlayers = () =>
  render(
    <Provider store={createStore()}>
      <I18nProvider i18n={i18n}>
        <VoiceRecordingPlayer recordId="lead" callId="first" segment={first} />
        <VoiceRecordingPlayer
          recordId="lead"
          callId="second"
          segment={second}
        />
      </I18nProvider>
    </Provider>,
  );

describe('Voice recording player', () => {
  beforeEach(() => {
    jest.mocked(listVoiceRecordings).mockResolvedValue([first, second]);
    jest
      .mocked(getVoiceRecordingUrl)
      .mockReturnValue('http://localhost/authorized-recording');
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'paused', {
          configurable: true,
          value: false,
        });
        fireEvent.play(this);
        return Promise.resolve();
      });
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'paused', {
          configurable: true,
          value: true,
        });
        fireEvent.pause(this);
      });
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    jest.mocked(listVoiceRecordings).mockClear();
  });

  it('uses media time, supports seek, speed and volume, and omits explicit downloads', async () => {
    const { container } = renderPlayers();
    const [audio] = container.querySelectorAll('audio');
    const panel = within(
      screen.getAllByRole('group', { name: 'Call recording' })[0],
    );
    expect(audio).not.toHaveAttribute('src');
    expect(audio).not.toHaveAttribute('controls');
    expect(
      panel.queryByRole('button', { name: 'Download recording' }),
    ).not.toBeInTheDocument();
    fireEvent.click(panel.getByRole('button', { name: 'Play recording' }));
    expect(
      await panel.findByRole('button', { name: 'Pause recording' }),
    ).toBeVisible();
    expect(audio).toHaveAttribute(
      'src',
      'http://localhost/authorized-recording',
    );

    Object.defineProperty(audio, 'duration', { value: 48.8 });
    fireEvent.durationChange(audio);
    expect(panel.getByLabelText('Audio duration')).toHaveTextContent(
      '00:00:48',
    );
    fireEvent.click(
      panel.getByRole('button', { name: 'Go forward 10 seconds' }),
    );
    expect(audio.currentTime).toBe(10);
    fireEvent.change(
      panel.getByRole('slider', { name: 'Recording progress' }),
      { target: { value: '22.5' } },
    );
    expect(audio.currentTime).toBe(22.5);
    fireEvent.click(panel.getByRole('button', { name: 'Go back 10 seconds' }));
    expect(audio.currentTime).toBe(12.5);
    fireEvent.change(panel.getByRole('slider', { name: 'Recording volume' }), {
      target: { value: '0.4' },
    });
    fireEvent.click(panel.getByRole('button', { name: 'Mute recording' }));
    expect(audio.muted).toBe(true);
    fireEvent.click(panel.getByRole('button', { name: 'Unmute recording' }));
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBe(0.4);
    fireEvent.change(panel.getByRole('combobox', { name: 'Playback speed' }), {
      target: { value: '1.5' },
    });
    expect(audio.playbackRate).toBe(1.5);
  });

  it('pauses the prior player, revalidates on resume, and releases media when unmounted', async () => {
    const { container, unmount } = renderPlayers();
    const [one, two] = container.querySelectorAll('audio');
    const [panelOne, panelTwo] = screen
      .getAllByRole('group', { name: 'Call recording' })
      .map((group) => within(group));
    fireEvent.click(panelOne.getByRole('button', { name: 'Play recording' }));
    await panelOne.findByRole('button', { name: 'Pause recording' });
    fireEvent.click(panelTwo.getByRole('button', { name: 'Play recording' }));
    await panelTwo.findByRole('button', { name: 'Pause recording' });
    expect(one.paused).toBe(true);
    expect(two.paused).toBe(false);
    jest.mocked(listVoiceRecordings).mockResolvedValueOnce([]);
    fireEvent.click(panelOne.getByRole('button', { name: 'Play recording' }));
    await panelOne.findByRole('alert');
    await waitFor(() => expect(one).not.toHaveAttribute('src'));
    expect(listVoiceRecordings).toHaveBeenCalledTimes(3);
    expect(getVoiceRecordingUrl).toHaveBeenCalled();
    unmount();
    expect(two).not.toHaveAttribute('src');
    expect(two.paused).toBe(true);
  });
});
