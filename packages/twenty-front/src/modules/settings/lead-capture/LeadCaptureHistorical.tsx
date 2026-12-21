import {
  StyledLeadCaptureLabel,
  StyledLeadCaptureRows,
  StyledLeadCaptureToolbar,
} from '@/settings/lead-capture/LeadCaptureFormEditor';
import { type LeadCaptureSettingsData } from '@/settings/lead-capture/leadCaptureApi';
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';

type LeadCaptureHistoricalProps = {
  settings: LeadCaptureSettingsData;
  busy: boolean;
  onImport: (
    id: string,
    input: { startAt: string; endAt: string; confirmed: true },
  ) => void;
};

export const LeadCaptureHistorical = ({
  settings,
  busy,
  onImport,
}: LeadCaptureHistoricalProps) => {
  const { t } = useLingui();
  const [formId, setFormId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const activeForms = settings.forms.filter((form) => form.active);

  return (
    <StyledLeadCaptureRows>
      {settings.historicalEnabled && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmed && formId && start && end) {
              setConfirmed(false);
              onImport(formId, {
                startAt: new Date(start).toISOString(),
                endAt: new Date(end).toISOString(),
                confirmed: true,
              });
            }
          }}
        >
          <StyledLeadCaptureToolbar>
            <StyledLeadCaptureLabel>
              {t`Active form`}
              <select
                required
                value={formId}
                onChange={(event) => {
                  setFormId(event.target.value);
                  setConfirmed(false);
                }}
              >
                <option value="">{t`Select a form`}</option>
                {activeForms.map((form) => (
                  <option key={form.id} value={form.id}>
                    {form.name}
                  </option>
                ))}
              </select>
            </StyledLeadCaptureLabel>
            <StyledLeadCaptureLabel>
              {t`Start`}
              <input
                required
                type="datetime-local"
                value={start}
                onChange={(event) => {
                  setStart(event.target.value);
                  setConfirmed(false);
                }}
              />
            </StyledLeadCaptureLabel>
            <StyledLeadCaptureLabel>
              {t`End, exclusive`}
              <input
                required
                type="datetime-local"
                min={start}
                value={end}
                onChange={(event) => {
                  setEnd(event.target.value);
                  setConfirmed(false);
                }}
              />
            </StyledLeadCaptureLabel>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {t`Authorize processing submissions in this interval`}
            </label>
            <Button
              type="submit"
              title={t`Start historical import`}
              disabled={!confirmed || busy}
            />
          </StyledLeadCaptureToolbar>
        </form>
      )}
      {settings.historicalRuns.map((run) => (
        <StyledLeadCaptureToolbar key={run.id}>
          <strong>
            {settings.forms.find((form) => form.id === run.formConfigId)
              ?.name ?? run.formConfigId}
          </strong>
          <span>
            {new Date(run.startAt).toLocaleString()} –{' '}
            {new Date(run.endAt).toLocaleString()}
          </span>
          <span>
            {run.completedAt
              ? t`Scan complete`
              : run.reason
                ? t`Retry pending`
                : t`Queued or scanning`}
          </span>
          {run.reason && <code>{run.reason}</code>}
        </StyledLeadCaptureToolbar>
      ))}
    </StyledLeadCaptureRows>
  );
};
