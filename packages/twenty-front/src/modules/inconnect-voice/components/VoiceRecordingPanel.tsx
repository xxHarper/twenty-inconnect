import { VoiceRecordingPlayer } from '@/inconnect-voice/components/VoiceRecordingPlayer';
import { voiceHistoryRevisionState } from '@/inconnect-voice/hooks/useVoiceProviderProgress';
import { subscribeToVoiceHistoryVisibility } from '@/inconnect-voice/utils/subscribeToVoiceHistoryVisibility';
import { formatVoiceDuration } from '@/inconnect-voice/utils/formatVoiceDuration';
import {
  listVoiceRecordings,
  type VoiceRecordingSegment,
} from '@/inconnect-voice/utils/voiceApi';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useAtomValue } from 'jotai';
import { useEffect, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledRecordings = styled.details`
  min-width: 0;
  overflow-wrap: anywhere;

  ul {
    display: grid;
    gap: ${themeCssVariables.spacing[2]};
    list-style: none;
    margin: ${themeCssVariables.spacing[2]} 0;
    padding: 0;
  }

  li {
    min-width: 0;
  }

  summary {
    cursor: pointer;
  }
`;

export const VoiceRecordingPanel = ({
  recordId,
  callId,
}: {
  recordId: string;
  callId: string;
}) => {
  const { t } = useLingui();
  const revision = useAtomValue(voiceHistoryRevisionState)[recordId] ?? 0;
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<VoiceRecordingSegment[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let delay = 5_000;
    let checking = false;
    const refresh = async () => {
      if (checking || controller.signal.aborted || document.hidden) return;
      checking = true;
      window.clearTimeout(timer);
      try {
        const segments = await listVoiceRecordings(
          recordId,
          callId,
          AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
        );
        if (!controller.signal.aborted) {
          setRows(segments);
          setFailed(false);
          if (
            segments.some(
              ({ ingestion, capture }) =>
                ingestion !== 'available' &&
                ingestion !== 'error' &&
                capture !== 'absent',
            )
          ) {
            timer = window.setTimeout(() => void refresh(), delay);
            delay = Math.min(delay * 2, 30_000);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setRows(undefined);
          setFailed(true);
        }
      } finally {
        checking = false;
      }
    };
    const unsubscribe = subscribeToVoiceHistoryVisibility(() => {
      delay = 5_000;
      void refresh();
    });
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [callId, open, recordId, revision]);

  return (
    <StyledRecordings
      open={open}
      onToggle={(event) => {
        if (event.currentTarget !== event.target) return;
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) {
          setRows(undefined);
          setFailed(false);
        }
      }}
    >
      <summary>{t`Recordings`}</summary>
      {failed ? (
        <div role="alert">{t`Recordings could not be loaded.`}</div>
      ) : !rows ? (
        <span role="status">{t`Loading recordings…`}</span>
      ) : rows.length === 0 ? (
        <span>{t`No recordings available.`}</span>
      ) : (
        <ul>
          {rows.map((segment) => (
            <li key={segment.id}>
              <span>
                {segment.ingestion === 'available'
                  ? t`Available in Twenty`
                  : segment.ingestion === 'fetching'
                    ? t`Saving recording to Twenty…`
                    : segment.ingestion === 'pending'
                      ? t`Waiting to save recording to Twenty`
                      : segment.ingestion === 'error' ||
                          segment.capture === 'absent' ||
                          segment.capture === 'uncertain'
                        ? t`Recording unavailable`
                        : segment.capture === 'recording'
                          ? t`Recording active`
                          : t`Recording processing`}
              </span>
              {segment.durationSeconds !== null && (
                <span>
                  {' '}
                  · {t`Recording duration`}{' '}
                  {formatVoiceDuration(segment.durationSeconds)}
                </span>
              )}
              {segment.ingestion === 'available' && (
                <div>
                  <VoiceRecordingPlayer
                    key={`${recordId}:${callId}:${segment.id}`}
                    recordId={recordId}
                    callId={callId}
                    segment={segment}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </StyledRecordings>
  );
};
