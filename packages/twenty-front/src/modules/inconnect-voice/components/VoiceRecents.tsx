import { CommunicationChannelFilter } from '@/inconnect-communication-channel/components/CommunicationChannelFilter';
import { VoiceRecordingPanel } from '@/inconnect-voice/components/VoiceRecordingPanel';
import { useDateTimeFormat } from '@/localization/hooks/useDateTimeFormat';
import { InputHint } from '@/ui/input/components/InputHint';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useAtomValue } from 'jotai';
import { useEffect, useState } from 'react';
import {
  IconArrowUpRight,
  IconArrowDown,
  IconCheck,
  IconClock,
  IconMinus,
  IconPhone,
  IconX,
} from 'twenty-ui/icon';
import { Button, IconButton } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { voiceHistoryRevisionState } from '@/inconnect-voice/hooks/useVoiceProviderProgress';
import { useVoiceResultLabel } from '@/inconnect-voice/hooks/useVoiceResultLabel';
import { subscribeToVoiceHistoryVisibility } from '@/inconnect-voice/utils/subscribeToVoiceHistoryVisibility';
import { formatVoiceDuration } from '@/inconnect-voice/utils/formatVoiceDuration';
import {
  getVoiceRecents,
  type VoiceRecents as RecentsPage,
} from '@/inconnect-voice/utils/voiceApi';

const StyledDate = styled.h3`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  font-weight: ${themeCssVariables.font.weight.medium};
  margin: 0;
  padding: ${themeCssVariables.spacing[1]} 0;
`;

const StyledList = styled.ul`
  display: grid;
  list-style: none;
  margin: 0;
  padding: 0;
`;

const StyledCall = styled.li`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: auto minmax(0, 1fr) auto;
  padding: ${themeCssVariables.spacing[1.5]} 0;
`;

const StyledRecording = styled.div`
  grid-column: 2 / -1;
  min-width: 0;
`;

const StyledDetails = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[0.5]};
  min-width: 0;
  overflow-wrap: anywhere;

  strong {
    font-size: ${themeCssVariables.font.size.sm};
  }

  span,
  small {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.xs};
    font-variant-numeric: tabular-nums;
  }
`;

const StyledOutcome = styled.span`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: inline-flex;
  gap: ${themeCssVariables.spacing[0.5]};

  &[data-tone='answered'] {
    color: ${themeCssVariables.color.green11};
  }
  &[data-tone='no-answer'],
  &[data-tone='failed'] {
    color: ${themeCssVariables.color.red11};
  }
  &[data-tone='busy'] {
    color: ${themeCssVariables.color.orange11};
  }
`;

const StyledPagination = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const VoiceRecents = ({
  onRedial,
}: {
  onRedial: (destination: string) => void;
}) => {
  const { t, i18n } = useLingui();
  const redialLabel = t`Redial`;
  const { timeZone } = useDateTimeFormat();
  const labels = useVoiceResultLabel();
  const [cursors, setCursors] = useState<string[]>([]);
  const [channelId, setChannelId] = useState<string>();
  const [retry, setRetry] = useState(0);
  const historyRevision = useAtomValue(voiceHistoryRevisionState);
  const [response, setResponse] = useState<{
    key: string;
    data: RecentsPage | null;
  }>();
  const before = cursors.at(-1);
  const pageKey = JSON.stringify([channelId, before]);
  const data = response?.key === pageKey ? response.data : undefined;

  useEffect(() => {
    const abort = new AbortController();
    let checking = false;
    const load = async () => {
      if (checking || abort.signal.aborted) return;
      checking = true;
      try {
        const page = await getVoiceRecents(
          AbortSignal.any([abort.signal, AbortSignal.timeout(12_000)]),
          before,
          channelId,
        );
        if (!abort.signal.aborted) setResponse({ key: pageKey, data: page });
      } catch {
        if (!abort.signal.aborted) setResponse({ key: pageKey, data: null });
      } finally {
        checking = false;
      }
    };

    const unsubscribe = subscribeToVoiceHistoryVisibility(() => void load());
    void load();
    return () => {
      abort.abort();
      unsubscribe();
    };
  }, [before, channelId, historyRevision, pageKey, retry]);

  if (data === undefined)
    return <InputHint role="status">{t`Loading calls…`}</InputHint>;
  if (data === null)
    return (
      <>
        <InputHint
          danger
          role="alert"
        >{t`Call history could not be loaded.`}</InputHint>
        <Button
          title={t`Retry`}
          ariaLabel={t`Retry`}
          onClick={() => setRetry((previous) => previous + 1)}
        />
      </>
    );

  const dateFormat = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeZone,
  });
  const timeFormat = new Intl.DateTimeFormat(i18n.locale, {
    timeStyle: 'short',
    timeZone,
  });
  const groups = new Map<string, RecentsPage['rows']>();
  for (const row of data.rows) {
    const date = dateFormat.format(new Date(row.createdAt));
    const group = groups.get(date);
    if (group) group.push(row);
    else groups.set(date, [row]);
  }
  const next = data.next;
  return (
    <>
      <CommunicationChannelFilter
        channels={data.channels ?? []}
        channelId={channelId}
        onChange={(selected) => {
          setChannelId(selected);
          setCursors([]);
        }}
      />
      {data.rows.length === 0 && <InputHint>{t`No calls recorded.`}</InputHint>}
      {Array.from(groups, ([date, rows]) => (
        <section key={date} aria-label={date}>
          <StyledDate>{date}</StyledDate>
          <StyledList>
            {rows.map((row) => {
              const result =
                row.result ??
                (row.status === 'reserved' || row.status === 'finished'
                  ? 'pending'
                  : row.status);
              const OutcomeIcon = {
                answered: IconCheck,
                'no-answer': IconX,
                failed: IconX,
                busy: IconMinus,
                canceled: IconMinus,
                declined: IconMinus,
                completed: IconCheck,
                pending: IconClock,
                ringing: IconClock,
                connecting: IconClock,
              }[result];
              const redialDestinationLabel = `${redialLabel} ${row.destination}`;

              return (
                <StyledCall key={row.id}>
                  <StyledOutcome
                    data-tone={result}
                    role="img"
                    aria-label={
                      row.direction === 'inbound' ? t`Inbound` : t`Outbound`
                    }
                  >
                    {row.direction === 'inbound' ? (
                      <IconArrowDown size={12} aria-hidden />
                    ) : (
                      <IconArrowUpRight size={12} aria-hidden />
                    )}
                    <OutcomeIcon size={14} aria-hidden />
                  </StyledOutcome>
                  <StyledDetails>
                    <strong title={row.name ?? undefined}>
                      {row.name ||
                        (row.recordId ? t`Lead` : t`No associated Lead`)}
                    </strong>
                    <span>{row.destination}</span>
                    <small>
                      <time dateTime={row.createdAt}>
                        {timeFormat.format(new Date(row.createdAt))}
                      </time>
                      {' · '}
                      {result === 'answered' && row.direction === 'inbound'
                        ? labels.inboundAnswered
                        : labels[result]}
                      {row.conference && ` · ${t`Transferred call`}`}
                      {row.durationSeconds !== null &&
                        ` · ${formatVoiceDuration(row.durationSeconds)}`}
                    </small>
                  </StyledDetails>
                  {row.direction === 'outbound' && row.canRedial !== false && (
                    <span title={redialDestinationLabel}>
                      <IconButton
                        Icon={IconPhone}
                        ariaLabel={redialDestinationLabel}
                        size="small"
                        variant="tertiary"
                        onClick={() => onRedial(row.destination)}
                      />
                    </span>
                  )}
                  {row.recordId && row.hasRecording && (
                    <StyledRecording>
                      <VoiceRecordingPanel
                        key={row.recordId}
                        recordId={row.recordId}
                        callId={row.id}
                      />
                    </StyledRecording>
                  )}
                </StyledCall>
              );
            })}
          </StyledList>
        </section>
      ))}
      {(before || next) && (
        <StyledPagination>
          <Button
            title={t`Previous`}
            ariaLabel={t`Previous`}
            size="small"
            disabled={!before}
            onClick={() => setCursors((previous) => previous.slice(0, -1))}
          />
          <Button
            title={t`Next`}
            ariaLabel={t`Next`}
            size="small"
            disabled={!next}
            onClick={() => {
              if (next) setCursors((previous) => [...previous, next]);
            }}
          />
        </StyledPagination>
      )}
    </>
  );
};
