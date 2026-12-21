import { useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { FieldHistoryValue } from '@/inconnect-field-history/components/FieldHistoryValue';
import {
  type FieldHistoryPage,
  type FieldHistoryRow,
} from '@/inconnect-field-history/types/FieldHistory';
import { GetFieldHistoryDocument } from '~/generated-metadata/field-history';

const StyledHistory = styled.details`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  min-width: 0;
  overflow-x: auto;
  padding: ${themeCssVariables.spacing[4]};
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  form {
    align-items: end;
    display: flex;
    flex-wrap: wrap;
    gap: ${themeCssVariables.spacing[2]};
    margin: ${themeCssVariables.spacing[3]} 0;
  }
  label {
    display: grid;
    gap: ${themeCssVariables.spacing[1]};
  }
  input,
  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    max-width: 100%;
    min-width: 0;
    padding: ${themeCssVariables.spacing[2]};
  }
  table {
    border-collapse: collapse;
    min-width: 660px;
    table-layout: fixed;
    text-align: left;
    width: 100%;
  }
  th,
  td {
    border-bottom: 1px solid ${themeCssVariables.border.color.light};
    overflow-wrap: anywhere;
    padding: ${themeCssVariables.spacing[2]};
    vertical-align: top;
  }
  tbody th {
    background: ${themeCssVariables.background.secondary};
  }
  footer {
    display: flex;
    gap: ${themeCssVariables.spacing[2]};
    margin-top: ${themeCssVariables.spacing[3]};
  }
`;

type Filters = { fieldId?: string; actor?: string; from?: string; to?: string };

const localDateBoundary = (value: string, end: boolean) => {
  const date = new Date(`${value}T00:00:00`);
  if (end) date.setDate(date.getDate() + 1);
  return date.toISOString();
};

const HistoryContent = ({
  objectId,
  recordId,
}: {
  objectId: string;
  recordId: string;
}) => {
  const { t, i18n } = useLingui();
  const [draft, setDraft] = useState({
    fieldId: '',
    actor: '',
    from: '',
    to: '',
  });
  const [filters, setFilters] = useState<Filters>({});
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const query = useQuery(GetFieldHistoryDocument, {
    variables: {
      objectId,
      recordId,
      filter: { ...filters, ...(cursor ? { beforeId: cursor } : {}) },
    },
    fetchPolicy: 'no-cache',
  });
  const page = query.data?.inconnectFieldHistory as
    | FieldHistoryPage
    | undefined;
  const groups = new Map<string, FieldHistoryRow[]>();
  if (!query.loading && !query.error) {
    for (const row of page?.rows ?? []) {
      const group = groups.get(row.operationId) ?? [];
      group.push(row);
      groups.set(row.operationId, group);
    }
  }
  const origins: Record<string, string> = {
    MANUAL: t`Manual`,
    API: t`API`,
    APPLICATION: t`Application`,
    LEAD_CAPTURE: t`Lead Capture`,
    LEAD_DISTRIBUTOR: t`Lead Distributor`,
    COMMERCIAL_RULE: t`Commercial process`,
    WORKFLOW: t`Workflow`,
  };
  const dateTime = (value: string) =>
    Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(i18n.locale, {
          dateStyle: 'medium',
          timeStyle: 'medium',
        }).format(new Date(value))
      : value;
  const invalidRange = !!draft.from && !!draft.to && draft.from > draft.to;

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidRange) return;
          setFilters({
            ...(draft.fieldId ? { fieldId: draft.fieldId } : {}),
            ...(draft.actor.trim() ? { actor: draft.actor.trim() } : {}),
            ...(draft.from
              ? { from: localDateBoundary(draft.from, false) }
              : {}),
            ...(draft.to ? { to: localDateBoundary(draft.to, true) } : {}),
          });
          setCursors([null]);
        }}
      >
        <label>
          {t`Field`}
          <select
            value={draft.fieldId}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                fieldId: event.target.value,
              }))
            }
          >
            <option value="">{t`All fields`}</option>
            {(page?.availableFields ?? []).map((field) => (
              <option key={field.id} value={field.id}>
                {field.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t`Actor`}
          <input
            value={draft.actor}
            maxLength={150}
            placeholder={t`Name or ID`}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                actor: event.target.value,
              }))
            }
          />
        </label>
        <label>
          {t`From`}
          <input
            type="date"
            value={draft.from}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                from: event.target.value,
              }))
            }
          />
        </label>
        <label>
          {t`To`}
          <input
            type="date"
            value={draft.to}
            onChange={(event) =>
              setDraft((previous) => ({ ...previous, to: event.target.value }))
            }
          />
        </label>
        <Button
          type="submit"
          title={t`Apply filters`}
          disabled={invalidRange}
        />
        <Button
          type="button"
          title={t`Refresh`}
          disabled={query.loading}
          onClick={() => void query.refetch()}
        />
      </form>
      {query.loading && <p role="status">{t`Loading field history…`}</p>}
      {query.error && <p role="alert">{t`Field history is unavailable.`}</p>}
      {!query.loading && !query.error && page?.rows.length === 0 && (
        <p>{t`No tracked field changes found.`}</p>
      )}
      {!!groups.size && (
        <table>
          <thead>
            <tr>
              <th>{t`Field`}</th>
              <th>{t`Change type`}</th>
              <th>{t`Previous value`}</th>
              <th>{t`New value`}</th>
              <th>{t`Date and time`}</th>
              <th>{t`Actor`}</th>
              <th>{t`Source`}</th>
            </tr>
          </thead>
          {[...groups.entries()].map(([operationId, rows]) => (
            <tbody key={operationId}>
              <tr>
                <th colSpan={7}>
                  {t`Operation`} {operationId}
                </th>
              </tr>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td title={row.fieldLabelAtChange}>{row.fieldLabel}</td>
                  <td>
                    {row.changeKind === 'INSERT'
                      ? t`Initial value`
                      : t`Modification`}
                  </td>
                  <td>
                    <FieldHistoryValue
                      value={row.oldValue}
                      label={row.oldLabel}
                      type={row.fieldType}
                    />
                  </td>
                  <td>
                    <FieldHistoryValue
                      value={row.newValue}
                      label={row.newLabel}
                      type={row.fieldType}
                    />
                  </td>
                  <td>{dateTime(row.occurredAt)}</td>
                  <td>{row.actorName || row.actorId}</td>
                  <td>{origins[row.source] ?? row.source}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      )}
      <footer>
        <Button
          title={t`Previous page`}
          disabled={query.loading || cursors.length < 2}
          onClick={() => setCursors((previous) => previous.slice(0, -1))}
        />
        <Button
          title={t`Next page`}
          disabled={query.loading || !!query.error || !page?.nextCursor}
          onClick={() => {
            if (page?.nextCursor)
              setCursors((previous) => [...previous, page.nextCursor]);
          }}
        />
      </footer>
    </>
  );
};

export const LeadFieldHistory = ({
  objectId,
  recordId,
}: {
  objectId: string;
  recordId: string;
}) => {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  return (
    <StyledHistory onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t`Field change history`}</summary>
      {open && <HistoryContent objectId={objectId} recordId={recordId} />}
    </StyledHistory>
  );
};
