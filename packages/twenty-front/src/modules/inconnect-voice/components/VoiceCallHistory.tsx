import { CommunicationChannelFilter } from '@/inconnect-communication-channel/components/CommunicationChannelFilter';
import { VoiceRecordingPanel } from '@/inconnect-voice/components/VoiceRecordingPanel';
import { voiceHistoryRevisionState } from '@/inconnect-voice/hooks/useVoiceProviderProgress';
import { useVoiceResultLabel } from '@/inconnect-voice/hooks/useVoiceResultLabel';
import { subscribeToVoiceHistoryVisibility } from '@/inconnect-voice/utils/subscribeToVoiceHistoryVisibility';
import { formatVoiceDuration } from '@/inconnect-voice/utils/formatVoiceDuration';
import {
  getVoiceCallProgress,
  getVoiceHistory,
  type VoiceCallHistory as VoiceHistory,
} from '@/inconnect-voice/utils/voiceApi';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useAtomValue } from 'jotai';
import { type PropsWithChildren, useEffect, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledHistory = styled.section`
  color: ${themeCssVariables.font.color.primary};
  display: grid;
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;
  padding: ${themeCssVariables.spacing[4]};
`;

const StyledSummary = styled.dl`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[6]};
  margin: 0;

  dt {
    color: ${themeCssVariables.font.color.secondary};
  }

  dd {
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: ${themeCssVariables.spacing[1]} 0 0;
  }
`;

const StyledCalls = styled.ul`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 0;
`;

const StyledCall = styled.li`
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.md};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledCallFacts = styled(StyledSummary)`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));

  dt {
    font-size: ${themeCssVariables.font.size.xs};
  }
`;

const StyledCallDetails = styled.details`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  min-width: 0;
  padding-top: ${themeCssVariables.spacing[2]};

  summary {
    cursor: pointer;
  }

  ul,
  ol {
    display: grid;
    gap: ${themeCssVariables.spacing[1]};
    overflow-wrap: anywhere;
    padding-inline-start: ${themeCssVariables.spacing[4]};
  }
`;

type VoiceCallDetailsProps = PropsWithChildren;

const VoiceCallDetails = ({ children }: VoiceCallDetailsProps) => {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);

  return (
    <StyledCallDetails
      open={open}
      onToggle={(event) => {
        if (event.currentTarget === event.target)
          setOpen(event.currentTarget.open);
      }}
    >
      <summary>{t`Show call details`}</summary>
      {open && children}
    </StyledCallDetails>
  );
};

const StyledPagination = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

const needsConfirmation = (row: VoiceHistory['rows'][number]) =>
  row.status !== 'finished' ||
  (row.result === 'answered' && row.durationSeconds === null);

export const VoiceCallHistory = ({ recordId }: { recordId: string }) => (
  <VoiceCallHistoryPage key={recordId} recordId={recordId} />
);

const VoiceCallHistoryPage = ({ recordId }: { recordId: string }) => {
  const { t, i18n } = useLingui();
  const results = useVoiceResultLabel();
  const retryLabel = t`Retry`;
  const previousLabel = t`Previous`;
  const nextLabel = t`Next`;
  const refreshLabel = t`Refresh calls`;
  const [cursors, setCursors] = useState<string[]>([]);
  const [channelId, setChannelId] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{
    key: string;
    data: VoiceHistory | null;
  }>();
  const revision = useAtomValue(voiceHistoryRevisionState)[recordId] ?? 0;
  const before = cursors.at(-1);
  const pageKey = JSON.stringify([channelId, before]);
  const data = response?.key === pageKey ? response.data : undefined;

  useEffect(() => {
    const abort = new AbortController();
    let deadline = performance.now() + 8 * 60_000;
    let next: number | undefined;
    let checking = false;

    const load = async (reconcileId?: string) => {
      if (checking || abort.signal.aborted) return;
      checking = true;
      window.clearTimeout(next);
      try {
        if (reconcileId) {
          try {
            await getVoiceCallProgress(
              recordId,
              reconcileId,
              AbortSignal.any([abort.signal, AbortSignal.timeout(8_000)]),
              'reconcile',
            );
          } catch {
            // The next authorized history read retains the unresolved result.
          }
        }
        if (abort.signal.aborted) return;
        const history = await getVoiceHistory(
          recordId,
          AbortSignal.any([abort.signal, AbortSignal.timeout(12_000)]),
          before,
          channelId,
        );
        if (abort.signal.aborted) return;
        setResponse({ key: pageKey, data: history });
        const pending = history.rows.filter(needsConfirmation);
        if (pending.length === 0 || performance.now() >= deadline) return;

        const recoverable = pending.find(
          (row) => row.canReconcile && row.status !== 'reserved',
        );
        next = window.setTimeout(() => void load(recoverable?.id), 5_000);
      } catch {
        if (!abort.signal.aborted) setResponse({ key: pageKey, data: null });
      } finally {
        checking = false;
      }
    };
    const unsubscribe = subscribeToVoiceHistoryVisibility(() => {
      deadline = performance.now() + 8 * 60_000;
      void load();
    });
    void load();
    return () => {
      abort.abort();
      window.clearTimeout(next);
      unsubscribe();
    };
  }, [before, channelId, pageKey, recordId, retry, revision]);

  if (data === undefined)
    return <StyledHistory role="status">{t`Loading calls…`}</StyledHistory>;
  if (data === null)
    return (
      <StyledHistory role="alert">
        <span>{t`Call history could not be loaded.`}</span>
        <div>
          <Button
            title={retryLabel}
            ariaLabel={retryLabel}
            size="small"
            onClick={() => setRetry((previous) => previous + 1)}
          />
        </div>
      </StyledHistory>
    );

  const transferResults = {
    completed: t`Transfer completed`,
    canceled: t`Transfer canceled`,
    'no-answer': results['no-answer'],
    declined: results.declined,
    failed: t`Transfer failed`,
    disconnected: t`The receiving agent disconnected.`,
  };
  const unknownAgent = t`Agent name unavailable`;
  const roleLabels = {
    initiated: t`Started by`,
    answered: t`Answered by`,
    participant: t`Participant`,
  };
  const dateFormat = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <StyledHistory aria-label={t`Call history`}>
      <CommunicationChannelFilter
        channels={data.channels ?? []}
        channelId={channelId}
        onChange={(selected) => {
          setChannelId(selected);
          setCursors([]);
        }}
      />
      <StyledSummary>
        <div>
          <dt>{t`Attempts`}</dt>
          <dd>{data.attempts}</dd>
        </div>
        <div>
          <dt>{t`Answered calls`}</dt>
          <dd>{data.answered}</dd>
        </div>
        <div>
          <dt>{t`Confirmed connected time`}</dt>
          <dd>{formatVoiceDuration(Number(data.durationSeconds))}</dd>
        </div>
      </StyledSummary>
      {data.rows.length === 0 ? (
        <span>{t`No calls recorded.`}</span>
      ) : (
        <StyledCalls>
          {data.rows.map((row) => {
            const initial = row.conference?.participants.find(
              ({ role }) => role === 'initiated' || role === 'answered',
            );
            const hasAgent =
              row.direction === 'outbound' ||
              row.result === 'answered' ||
              row.status === 'answered';
            return (
              <StyledCall key={row.id}>
                <strong>
                  <time dateTime={row.createdAt}>
                    {dateFormat.format(new Date(row.createdAt))}
                  </time>
                </strong>
                <StyledCallFacts>
                  <div>
                    <dt>{t`Direction`}</dt>
                    <dd>
                      {row.direction === 'inbound' ? t`Inbound` : t`Outbound`}
                    </dd>
                  </div>
                  <div>
                    <dt>{t`Result`}</dt>
                    <dd>
                      {row.result === 'answered' || row.status === 'answered'
                        ? row.direction === 'inbound'
                          ? results.inboundAnswered
                          : results.answered
                        : results[row.result ?? 'pending']}
                    </dd>
                  </div>
                  <div>
                    <dt>{t`Duration`}</dt>
                    <dd>
                      {row.durationSeconds !== null
                        ? formatVoiceDuration(row.durationSeconds)
                        : needsConfirmation(row)
                          ? results.pending
                          : '—'}
                    </dd>
                  </div>
                  {hasAgent && (
                    <div>
                      <dt>
                        {row.direction === 'outbound'
                          ? roleLabels.initiated
                          : roleLabels.answered}
                      </dt>
                      <dd>{initial?.name || row.actorLabel || unknownAgent}</dd>
                    </div>
                  )}
                </StyledCallFacts>
                {(row.conference || row.hasRecording) && (
                  <VoiceCallDetails>
                    {row.hasRecording && (
                      <VoiceRecordingPanel
                        recordId={recordId}
                        callId={row.id}
                      />
                    )}
                    {row.conference && (
                      <>
                        <ul aria-label={t`Participants`}>
                          {row.conference.participants.map(
                            (participant, index) => (
                              <li key={`${participant.joinedAt}-${index}`}>
                                {roleLabels[participant.role ?? 'participant']}{' '}
                                · {participant.name || unknownAgent} ·{' '}
                                {formatVoiceDuration(
                                  participant.durationSeconds,
                                )}
                              </li>
                            ),
                          )}
                        </ul>
                        {row.conference.transfers.length > 0 && (
                          <ol aria-label={t`Transfers`}>
                            {row.conference.transfers.map((transfer, index) => (
                              <li key={`${transfer.createdAt}-${index}`}>
                                <time dateTime={transfer.createdAt}>
                                  {dateFormat.format(
                                    new Date(transfer.createdAt),
                                  )}
                                </time>
                                {' · '}
                                {transfer.mode === 'direct'
                                  ? t`Direct`
                                  : t`Assisted`}
                                {' · '}
                                {transfer.outcome
                                  ? transferResults[transfer.outcome]
                                  : results.pending}
                                <div>
                                  {transfer.from || unknownAgent} →{' '}
                                  {transfer.to || unknownAgent}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
                      </>
                    )}
                  </VoiceCallDetails>
                )}
              </StyledCall>
            );
          })}
        </StyledCalls>
      )}
      {(before || data.next) && (
        <StyledPagination>
          <Button
            title={previousLabel}
            ariaLabel={previousLabel}
            size="small"
            disabled={!before}
            onClick={() => setCursors((previous) => previous.slice(0, -1))}
          />
          <Button
            title={nextLabel}
            ariaLabel={nextLabel}
            size="small"
            disabled={!data.next}
            onClick={() => {
              const next = data.next;
              if (next) setCursors((previous) => [...previous, next]);
            }}
          />
        </StyledPagination>
      )}
      {data.rows.some(needsConfirmation) && (
        <div>
          <Button
            title={refreshLabel}
            ariaLabel={refreshLabel}
            size="small"
            onClick={() => setRetry((previous) => previous + 1)}
          />
        </div>
      )}
    </StyledHistory>
  );
};
