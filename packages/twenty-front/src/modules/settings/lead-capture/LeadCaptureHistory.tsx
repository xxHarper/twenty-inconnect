import {
  StyledLeadCaptureLabel,
  StyledLeadCaptureRows,
  StyledLeadCaptureToolbar,
} from '@/settings/lead-capture/LeadCaptureFormEditor';
import {
  leadCaptureApi,
  type LeadCaptureForm,
  type LeadCaptureHistoryDetails,
  type LeadCaptureHistoryRow,
} from '@/settings/lead-capture/leadCaptureApi';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppPath } from 'twenty-shared/types';
import { getAppPath } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledResults = styled.div`
  overflow-x: auto;

  table {
    border-collapse: collapse;
    min-width: 700px;
    width: 100%;
  }
  td,
  th {
    border-bottom: 1px solid ${themeCssVariables.border.color.light};
    padding: 8px;
    text-align: left;
  }
  th {
    color: ${themeCssVariables.font.color.secondary};
  }
`;

type LeadCaptureHistoryProps = {
  forms: LeadCaptureForm[];
  pages: { pageId: string; name: string }[];
  report: (error: unknown) => void;
};

export const LeadCaptureHistory = ({
  forms,
  pages,
  report,
}: LeadCaptureHistoryProps) => {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [rows, setRows] = useState<LeadCaptureHistoryRow[]>([]);
  const [detail, setDetail] = useState<LeadCaptureHistoryDetails>();
  const [pageId, setPageId] = useState('');
  const [formId, setFormId] = useState('');
  const [status, setStatus] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [request, setRequest] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retryCurrent, setRetryCurrent] = useState(false);

  const statuses: Record<string, string> = {
    RECEIVED: t`Received`,
    PROCESSING: t`Processing`,
    RETRY: t`Retry pending`,
    REVIEW: t`Needs review`,
    CREATED: t`Created`,
    REENTRY: t`Re-entry`,
    ERROR: t`Error`,
    ATTEMPT: t`Attempt`,
    DUPLICATE: t`Duplicate delivery`,
    RETRY_REQUESTED: t`Retry requested`,
  };
  const resultsQuery = (before?: string) => {
    const params = new URLSearchParams();
    if (pageId) params.set('pageId', pageId);
    if (formId) params.set('formId', formId);
    if (status) params.set('status', status);
    if (since) params.set('since', new Date(`${since}T00:00:00`).toISOString());
    if (until) {
      const end = new Date(`${until}T00:00:00`);
      end.setDate(end.getDate() + 1);
      params.set('until', end.toISOString());
    }
    if (before) params.set('before', before);
    return params.toString();
  };

  useEffect(() => {
    const controller = new AbortController();
    void leadCaptureApi
      .history(new URLSearchParams(request), controller.signal)
      .then(({ rows: results }) => {
        if (!controller.signal.aborted) setRows(results);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) report(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, refresh, report]);

  const load = (query: string) => {
    setLoading(true);
    setDetail(undefined);
    setRequest(query);
    setRefresh((current) => current + 1);
  };
  const show = async (id: string) => {
    setBusy(true);
    try {
      setDetail(await leadCaptureApi.events(id));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  };
  const retry = async (id: string) => {
    setBusy(true);
    try {
      await leadCaptureApi.retry(id, retryCurrent);
      load(request);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  };
  const openRecord = async (id: string) => {
    setBusy(true);
    try {
      const { recordId, objectNameSingular } = await leadCaptureApi.record(id);
      navigate(
        getAppPath(AppPath.RecordShowPage, {
          objectNameSingular,
          objectRecordId: recordId,
        }),
      );
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StyledLeadCaptureRows>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          load(resultsQuery());
        }}
      >
        <StyledLeadCaptureToolbar>
          <StyledLeadCaptureLabel>
            {t`Page`}
            <select
              value={pageId}
              onChange={(event) => {
                setPageId(event.target.value);
                setFormId('');
              }}
            >
              <option value="">{t`All pages`}</option>
              {pages.map((page) => (
                <option key={page.pageId} value={page.pageId}>
                  {page.name}
                </option>
              ))}
            </select>
          </StyledLeadCaptureLabel>
          <StyledLeadCaptureLabel>
            {t`Form`}
            <select
              value={formId}
              onChange={(event) => setFormId(event.target.value)}
            >
              <option value="">{t`All forms`}</option>
              {forms
                .filter((form) => !pageId || form.pageId === pageId)
                .map((form) => (
                  <option key={form.id} value={form.id}>
                    {form.name}
                  </option>
                ))}
            </select>
          </StyledLeadCaptureLabel>
          <StyledLeadCaptureLabel>
            {t`Status`}
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">{t`All statuses`}</option>
              {[
                'RECEIVED',
                'PROCESSING',
                'RETRY',
                'REVIEW',
                'CREATED',
                'REENTRY',
                'ERROR',
              ].map((item) => (
                <option key={item} value={item}>
                  {statuses[item]}
                </option>
              ))}
            </select>
          </StyledLeadCaptureLabel>
          <StyledLeadCaptureLabel>
            {t`From`}
            <input
              type="date"
              value={since}
              onChange={(event) => setSince(event.target.value)}
            />
          </StyledLeadCaptureLabel>
          <StyledLeadCaptureLabel>
            {t`Through`}
            <input
              type="date"
              min={since}
              value={until}
              onChange={(event) => setUntil(event.target.value)}
            />
          </StyledLeadCaptureLabel>
          <Button type="submit" title={t`Apply filters`} disabled={loading} />
        </StyledLeadCaptureToolbar>
      </form>
      <label>
        <input
          type="checkbox"
          checked={retryCurrent}
          onChange={(event) => setRetryCurrent(event.target.checked)}
        />
        {t`Use the current form revision when retrying`}
      </label>
      {loading ? (
        <p role="status">{t`Loading receipts…`}</p>
      ) : rows.length === 0 ? (
        <p>{t`No receipts match these filters.`}</p>
      ) : (
        <StyledResults>
          <table>
            <thead>
              <tr>
                <th>{t`Received`}</th>
                <th>{t`Form and submission`}</th>
                <th>{t`Status`}</th>
                <th>{t`Attempts`}</th>
                <th>{t`Duplicate deliveries`}</th>
                <th>{t`Actions`}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.receivedAt).toLocaleString()}</td>
                  <td>
                    {row.name}
                    <br />
                    <code>{row.leadgenId}</code>
                    <br />
                    {t`Revision`} {row.revision} ·{' '}
                    {row.source === 'HISTORICAL'
                      ? t`Historical import`
                      : row.source === 'RECOVERY'
                        ? t`Recovered`
                        : t`Webhook`}
                  </td>
                  <td>
                    {statuses[row.status] ?? row.status}
                    {row.reason && (
                      <>
                        <br />
                        <code>{row.reason}</code>
                      </>
                    )}
                    {row.status === 'RETRY' && (
                      <>
                        <br />
                        {new Date(row.nextAttemptAt).toLocaleString()}
                      </>
                    )}
                  </td>
                  <td>{row.attempts}</td>
                  <td>{row.duplicates}</td>
                  <td>
                    <StyledLeadCaptureToolbar>
                      <Button
                        title={t`Details`}
                        onClick={() => void show(row.id)}
                        disabled={busy}
                      />
                      {row.completedAt && (
                        <Button
                          title={t`Open Lead`}
                          onClick={() => void openRecord(row.id)}
                          disabled={busy}
                        />
                      )}
                      {['ERROR', 'REVIEW', 'RETRY'].includes(row.status) && (
                        <Button
                          title={t`Retry`}
                          onClick={() => void retry(row.id)}
                          disabled={busy}
                        />
                      )}
                    </StyledLeadCaptureToolbar>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </StyledResults>
      )}
      {rows.length === 50 && !loading && (
        <Button
          title={t`Next page`}
          onClick={() => {
            const params = new URLSearchParams(request);
            params.set('before', rows[rows.length - 1].id);
            load(params.toString());
          }}
        />
      )}
      {detail && (
        <section aria-label={t`Receipt details`}>
          <strong>{t`Receipt details`}</strong>
          {detail.attribution && (
            <dl>
              <dt>{t`Page`}</dt>
              <dd>
                {detail.attribution.original.pageName} ·{' '}
                {detail.attribution.original.pageId}
              </dd>
              <dt>{t`Form`}</dt>
              <dd>
                {detail.attribution.original.formName} ·{' '}
                {detail.attribution.original.formId}
              </dd>
              <dt>{t`Campaign`}</dt>
              <dd>
                {detail.attribution.graph?.campaignName}{' '}
                {detail.attribution.graph?.campaignId ??
                  detail.attribution.original.campaignId ??
                  t`Unavailable`}
              </dd>
              <dt>{t`Ad set`}</dt>
              <dd>
                {detail.attribution.graph?.adSetName}{' '}
                {detail.attribution.graph?.adSetId ??
                  detail.attribution.original.adSetId ??
                  t`Unavailable`}
              </dd>
              <dt>{t`Ad`}</dt>
              <dd>
                {detail.attribution.graph?.adName}{' '}
                {detail.attribution.graph?.adId ??
                  detail.attribution.original.adId ??
                  t`Unavailable`}
              </dd>
              {detail.attribution.original.adGroupId && (
                <>
                  <dt>{t`Webhook ad group ID`}</dt>
                  <dd>{detail.attribution.original.adGroupId}</dd>
                </>
              )}
              {detail.attribution.graph?.platform && (
                <>
                  <dt>{t`Platform`}</dt>
                  <dd>{detail.attribution.graph.platform}</dd>
                </>
              )}
            </dl>
          )}
          <ul>
            {detail.events.map((event, index) => (
              <li key={`${event.createdAt}-${index}`}>
                {new Date(event.createdAt).toLocaleString()} ·{' '}
                {statuses[event.event] ?? event.event}{' '}
                {event.detail.attempt ?? ''}{' '}
                {event.detail.reason && <code>{event.detail.reason}</code>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </StyledLeadCaptureRows>
  );
};
