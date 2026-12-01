import {
  StyledAction,
  StyledActionLabel,
  StyledActions,
  StyledDrawer,
} from '@/inconnect-voice/components/VoiceSoftphoneView.styles';
import { type useVoiceConference } from '@/inconnect-voice/hooks/useVoiceConference';
import {
  getVoiceTransferRecipients,
  type VoiceTransferMode,
  type VoiceTransferRecipient,
} from '@/inconnect-voice/utils/voiceApi';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useId, useState } from 'react';
import {
  IconSwitchHorizontal,
  IconPlayerPause,
  IconPlayerPlay,
} from 'twenty-ui/icon';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledInput = styled.input`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  min-width: 0;
  padding: ${themeCssVariables.spacing[2]};
`;

const StyledChoices = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[1]};
  max-height: 128px;
  overflow: auto;
`;

const StyledRecipient = styled(StyledAction)`
  align-items: flex-start;
  min-height: 38px;
  text-align: start;
`;

const StyledRecordingStatus = styled.span`
  align-items: center;
  display: inline-flex;
  gap: ${themeCssVariables.spacing[1]};

  &[data-active='true']::before {
    background: ${themeCssVariables.color.red9};
    border-radius: 50%;
    content: '';
    flex: 0 0 6px;
    height: 6px;
  }
`;

export const VoiceConferenceControls = ({
  conference,
}: {
  conference: ReturnType<typeof useVoiceConference>;
}) => {
  const { t } = useLingui();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [expiredOutcome, setExpiredOutcome] = useState<string>();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<VoiceTransferMode>('direct');
  const [selected, setSelected] = useState<string>();
  const [roster, setRoster] = useState<VoiceTransferRecipient[] | null>();
  const { state, send, pending, error } = conference;
  const transfer = state?.transfer;
  const recording = state?.recording;
  const lastOutcomeAt = state?.lastOutcomeAt;
  const lastOutcomeKey =
    state?.lastOutcome && lastOutcomeAt
      ? `${state.id}:${lastOutcomeAt}`
      : undefined;
  const observedAt = state?.observedAt;
  const outcomeAge =
    lastOutcomeAt && observedAt
      ? observedAt - Date.parse(lastOutcomeAt)
      : Number.POSITIVE_INFINITY;
  const showOutcome =
    lastOutcomeKey !== undefined &&
    lastOutcomeKey !== expiredOutcome &&
    outcomeAge < 6_000 &&
    !transfer;

  useEffect(() => {
    if (!lastOutcomeKey || !Number.isFinite(outcomeAge)) return;
    const remaining = Math.max(0, 6_000 - outcomeAge);
    const timer = window.setTimeout(
      () => setExpiredOutcome(lastOutcomeKey),
      remaining,
    );
    return () => window.clearTimeout(timer);
  }, [lastOutcomeKey, outcomeAge]);
  const callId = state?.id;
  const showSelector = Boolean(open && state?.canTransfer && !transfer);

  useEffect(() => {
    if (!showSelector || !callId) return;
    const abort = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const recipients = await getVoiceTransferRecipients(
          callId,
          AbortSignal.any([abort.signal, AbortSignal.timeout(8_000)]),
        );
        if (!abort.signal.aborted) setRoster(recipients);
      } catch {
        if (!abort.signal.aborted) setRoster(null);
      }
      if (!abort.signal.aborted)
        timer = window.setTimeout(() => void refresh(), 3_000);
    };
    void refresh();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [callId, showSelector]);

  if (!state?.connected || state.ended) return null;

  const holdLabel = state.hold ? t`Resume` : t`Hold`;
  const HoldIcon = state.hold ? IconPlayerPlay : IconPlayerPause;
  const availableLabels = {
    available: t`Available`,
    busy: t`Busy`,
    ringing: t`Ringing`,
    unavailable: t`Unavailable`,
    offline: t`Offline`,
  };
  const phases = {
    holding: t`Putting customer on hold…`,
    offering: t`Calling the receiving agent…`,
    consulting: t`Private consultation`,
    completing: t`Completing transfer…`,
    restoring: t`Recovering original call…`,
  };
  const outcomes = {
    completed: t`Transfer completed`,
    canceled: t`Transfer canceled`,
    'no-answer': t`The receiving agent did not answer.`,
    declined: t`The receiving agent declined.`,
    failed: t`Transfer failed`,
    disconnected: t`The receiving agent disconnected.`,
  };
  const recipient = roster?.find(
    (entry) => entry.id === selected && entry.availability === 'available',
  );
  const locked = pending || state.pendingHold !== null;
  return (
    <>
      {recording && recording.status !== 'consent' && (
        <StyledDrawer role="status">
          <StyledRecordingStatus data-active={recording.status === 'recording'}>
            {
              {
                recording: t`Recording active`,
                paused: t`Recording paused for private consultation`,
                processing: t`Starting recording…`,
                error: t`Recording unavailable`,
              }[recording.status]
            }
          </StyledRecordingStatus>
        </StyledDrawer>
      )}
      {(state.canHold || state.canTransfer) && (
        <StyledActions>
          {state.canHold && (
            <StyledAction
              type="button"
              disabled={locked || Boolean(transfer)}
              aria-pressed={state.hold}
              onClick={() =>
                void send({
                  action: state.hold ? 'resume' : 'hold',
                  commandId: crypto.randomUUID(),
                })
              }
            >
              <HoldIcon size={16} aria-hidden />
              <StyledActionLabel>{holdLabel}</StyledActionLabel>
            </StyledAction>
          )}
          {state.canTransfer && (
            <StyledAction
              type="button"
              disabled={locked || Boolean(transfer)}
              aria-expanded={showSelector}
              aria-controls={showSelector ? panelId : undefined}
              onClick={() => {
                setOpen(!open);
                setQuery('');
                setRoster(undefined);
                setSelected(undefined);
              }}
            >
              <IconSwitchHorizontal size={16} aria-hidden />
              <StyledActionLabel>{t`Transfer`}</StyledActionLabel>
            </StyledAction>
          )}
        </StyledActions>
      )}
      {(transfer ||
        locked ||
        state.hold ||
        showOutcome ||
        error ||
        state.error) && (
        <StyledDrawer role="status">
          {state.hold && <strong>{t`Customer on hold`}</strong>}
          {state.pendingHold !== null && (
            <span>
              {state.pendingHold ? phases.holding : t`Resuming call…`}
            </span>
          )}
          {transfer && (
            <span>
              {phases[transfer.phase]} · {transfer.target}
            </span>
          )}
          {showOutcome && state.lastOutcome && (
            <span>{outcomes[state.lastOutcome]}</span>
          )}
          {(error || state.error) && (
            <span role="alert">{t`Voice could not confirm the operation. Check the call status.`}</span>
          )}
          {transfer?.initiatedBySelf &&
            transfer.mode === 'assisted' &&
            ['holding', 'offering', 'consulting'].includes(transfer.phase) && (
              <StyledActions>
                <StyledAction
                  type="button"
                  disabled={pending || transfer.phase !== 'consulting'}
                  onClick={() =>
                    void send({ action: 'complete', transferId: transfer.id })
                  }
                >{t`Complete transfer`}</StyledAction>
                <StyledAction
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void send({ action: 'cancel', transferId: transfer.id })
                  }
                >{t`Cancel transfer`}</StyledAction>
              </StyledActions>
            )}
        </StyledDrawer>
      )}
      {showSelector && (
        <StyledDrawer id={panelId}>
          <StyledActions role="group" aria-label={t`Transfer mode`}>
            <StyledAction
              type="button"
              aria-pressed={mode === 'direct'}
              onClick={() => setMode('direct')}
            >{t`Direct`}</StyledAction>
            <StyledAction
              type="button"
              aria-pressed={mode === 'assisted'}
              onClick={() => setMode('assisted')}
            >{t`Assisted`}</StyledAction>
          </StyledActions>
          <StyledInput
            type="search"
            placeholder={t`Search agents`}
            aria-label={t`Search agents`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {roster === undefined && (
            <span role="status">{t`Loading agents…`}</span>
          )}
          {roster === null && (
            <span role="alert">{t`Agent availability could not be loaded.`}</span>
          )}
          <StyledChoices>
            {roster
              ?.filter((entry) =>
                entry.name
                  .toLocaleLowerCase()
                  .includes(query.trim().toLocaleLowerCase()),
              )
              .map((entry) => (
                <StyledRecipient
                  key={entry.id}
                  type="button"
                  disabled={entry.availability !== 'available'}
                  aria-pressed={selected === entry.id}
                  onClick={() => setSelected(entry.id)}
                >
                  <strong>{entry.name}</strong>
                  <span>
                    {entry.team} ·{' '}
                    {entry.role === 'COORDINATOR'
                      ? t`Coordinator`
                      : t`Executive`}{' '}
                    · {availableLabels[entry.availability]}
                  </span>
                </StyledRecipient>
              ))}
          </StyledChoices>
          <StyledAction
            type="button"
            disabled={!recipient || pending}
            onClick={async () => {
              if (
                recipient &&
                (await send({
                  action: 'transfer',
                  commandId: crypto.randomUUID(),
                  target: recipient.id,
                  mode,
                }))
              )
                setOpen(false);
            }}
          >{t`Transfer`}</StyledAction>
        </StyledDrawer>
      )}
    </>
  );
};
