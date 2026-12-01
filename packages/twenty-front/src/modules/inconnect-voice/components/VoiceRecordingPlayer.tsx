import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { formatVoiceDuration } from '@/inconnect-voice/utils/formatVoiceDuration';
import {
  fetchVoiceRecording,
  getVoiceRecordingPath,
  getVoiceRecordingUrl,
  listVoiceRecordings,
  type VoiceRecordingSegment,
} from '@/inconnect-voice/utils/voiceApi';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { atom, useStore } from 'jotai';
import { useEffect, useRef, useState } from 'react';
import { IconPlayerPause, IconPlayerPlay } from 'twenty-ui/icon';
import { Button, Slider } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const activePlaybackState = atom<(() => void) | null>(null);

const StyledPlayer = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.md};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.primary};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  max-width: 100%;
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]};
`;

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
`;

const StyledTime = styled(StyledRow)`
  color: ${themeCssVariables.font.color.secondary};
  font-variant-numeric: tabular-nums;
  justify-content: space-between;
`;

const StyledVolume = styled.div`
  flex: 1 1 56px;
  max-width: min(100%, 10rem);
  min-width: 44px;
`;

const StyledRate = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  max-width: 100%;
  padding: ${themeCssVariables.spacing[1]};
`;

const rates = [0.75, 1, 1.25, 1.5, 2];

const releaseAudioSource = (audio: HTMLAudioElement) => {
  const source = audio.getAttribute('src');
  if (!source) return;
  audio.removeAttribute('src');
  audio.load();
  if (source.startsWith('blob:')) URL.revokeObjectURL(source);
};

export const VoiceRecordingPlayer = ({
  recordId,
  callId,
  segment,
}: {
  recordId: string;
  callId: string;
  segment: VoiceRecordingSegment;
}) => {
  const { t } = useLingui();
  const store = useStore();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [requestState] = useState(() => atom<AbortController | null>(null));
  const cookie = getIsCookieAuthActive();
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);

  const [pausePlayback] = useState(() => () => {
    store.get(requestState)?.abort();
    audioRef.current?.pause();
    setBusy(false);
    setPlaying(false);
  });

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      store.get(requestState)?.abort();
      if (store.get(activePlaybackState) === pausePlayback)
        store.set(activePlaybackState, null);
      audio?.pause();
      if (audio) releaseAudioSource(audio);
    };
  }, [pausePlayback, requestState, store]);

  const claimPlayback = () => {
    const previous = store.get(activePlaybackState);
    if (previous === pausePlayback) return;
    previous?.();
    store.set(activePlaybackState, () => pausePlayback);
  };

  const open = async (mode: 'play' | 'download') => {
    const audio = audioRef.current;
    if (!audio || store.get(requestState)) return;
    if (mode === 'play') claimPlayback();
    const controller = new AbortController();
    store.set(requestState, controller);
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(45_000),
    ]);
    setBusy(true);
    setError(false);
    try {
      const path = getVoiceRecordingPath(recordId, callId, segment.id, mode);
      if (mode === 'download') {
        const blob = await fetchVoiceRecording(path, signal);
        if (signal.aborted) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'recording.mp3';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
        return;
      }
      // Recheck current authority before resuming buffered or bearer media.
      const authorized = await listVoiceRecordings(recordId, callId, signal);
      if (
        !authorized.some(
          ({ id, ingestion }) => id === segment.id && ingestion === 'available',
        )
      )
        throw new Error('Voice recording unavailable');
      if (signal.aborted) return;
      if (!audio.hasAttribute('src')) {
        const url = cookie
          ? getVoiceRecordingUrl(path)
          : URL.createObjectURL(await fetchVoiceRecording(path, signal));
        if (signal.aborted) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url);
          return;
        }
        audio.src = url;
      }
      await audio.play();
    } catch {
      if (!controller.signal.aborted) {
        audio.pause();
        releaseAudioSource(audio);
        setDuration(0);
        setPosition(0);
        setError(true);
      }
    } finally {
      if (store.get(requestState) === controller) {
        store.set(requestState, null);
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  };

  const seek = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio || duration <= 0) return;
    audio.currentTime = Math.max(0, Math.min(duration, seconds));
    setPosition(audio.currentTime);
  };

  const displayDuration =
    duration > 0 ? Math.floor(duration) : segment.durationSeconds;
  const playLabel = playing ? t`Pause recording` : t`Play recording`;
  const backLabel = t`Go back 10 seconds`;
  const forwardLabel = t`Go forward 10 seconds`;
  const muteLabel =
    muted || volume === 0 ? t`Unmute recording` : t`Mute recording`;
  const downloadLabel = t`Download recording`;

  return (
    <StyledPlayer role="group" aria-label={t`Call recording`}>
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- This element is the hidden playback engine. */}
      <audio
        ref={audioRef}
        hidden
        preload="none"
        crossOrigin={cookie ? 'use-credentials' : undefined}
        onDurationChange={(event) => {
          const seconds = event.currentTarget.duration;
          setDuration(Number.isFinite(seconds) ? seconds : 0);
        }}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
        onPlay={(event) => {
          if (store.get(activePlaybackState) !== pausePlayback) {
            event.currentTarget.pause();
            return;
          }
          setPlaying(!event.currentTarget.paused);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          if (store.get(activePlaybackState) === pausePlayback)
            store.set(activePlaybackState, null);
        }}
        onWaiting={() => setBusy(true)}
        onPlaying={() => setBusy(false)}
        onError={(event) => {
          if (!event.currentTarget.hasAttribute('src')) return;
          releaseAudioSource(event.currentTarget);
          setError(true);
          setBusy(false);
          setPlaying(false);
          setDuration(0);
          setPosition(0);
        }}
      />
      <Slider
        aria-label={t`Recording progress`}
        aria-valuetext={formatVoiceDuration(Math.floor(position))}
        disabled={duration === 0}
        max={duration || 1}
        step={0.1}
        value={Math.min(duration, position)}
        onChange={(event) => seek(event.target.valueAsNumber)}
      />
      <StyledTime>
        <span aria-label={t`Elapsed time`}>
          {formatVoiceDuration(Math.floor(position))}
        </span>
        <span aria-label={t`Audio duration`}>
          {displayDuration === null
            ? '—'
            : formatVoiceDuration(displayDuration)}
        </span>
      </StyledTime>
      <StyledRow>
        <Button
          Icon={playing ? IconPlayerPause : IconPlayerPlay}
          title={playLabel}
          ariaLabel={playLabel}
          size="small"
          disabled={busy && !playing}
          onClick={() => {
            if (playing) pausePlayback();
            else void open('play');
          }}
        />
        <Button
          title="−10"
          ariaLabel={backLabel}
          size="small"
          disabled={duration === 0}
          onClick={() => seek(position - 10)}
        />
        <Button
          title="+10"
          ariaLabel={forwardLabel}
          size="small"
          disabled={duration === 0}
          onClick={() => seek(position + 10)}
        />
        <StyledRate
          aria-label={t`Playback speed`}
          value={rate}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (!audioRef.current || !rates.includes(next)) return;
            audioRef.current.playbackRate = next;
            setRate(next);
          }}
        >
          {rates.map((value) => (
            <option key={value} value={value}>
              {value}×
            </option>
          ))}
        </StyledRate>
      </StyledRow>
      <StyledRow>
        <Button
          title={muteLabel}
          ariaLabel={muteLabel}
          size="small"
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (volume === 0) {
              audio.volume = 1;
              setVolume(1);
            }
            audio.muted = volume > 0 && !muted;
            setMuted(audio.muted);
          }}
        />
        <StyledVolume>
          <Slider
            aria-label={t`Recording volume`}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(event) => {
              const audio = audioRef.current;
              if (!audio) return;
              audio.volume = event.target.valueAsNumber;
              audio.muted = false;
              setVolume(audio.volume);
              setMuted(false);
            }}
          />
        </StyledVolume>
        {segment.canDownload && (
          <Button
            title={downloadLabel}
            ariaLabel={downloadLabel}
            size="small"
            disabled={busy}
            onClick={() => void open('download')}
          />
        )}
      </StyledRow>
      {busy && <span role="status">{t`Loading audio…`}</span>}
      {error && <span role="alert">{t`Recording could not be opened.`}</span>}
    </StyledPlayer>
  );
};
