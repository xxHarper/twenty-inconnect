import { useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { lazy, Suspense, useId, useState, type FormEvent } from 'react';
import { IconCurrencyDollar } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';

import {
  StyledFinancialActions,
  StyledFinancialBlock,
  StyledFinancialDetails,
  StyledFinancialField,
  StyledFinancialFields,
  StyledFinancialNote,
  StyledFinancialTable,
  StyledFinancialTableScroll,
} from '@/inconnect-messaging/components/financial/MessagingFinancialPrimitives';
import {
  MessagingFinancialSummary,
  useFinancialLabels,
  useMessagingFinancialAmount,
} from '@/inconnect-messaging/components/financial/MessagingFinancialSummary';
import { formatMessagingDecimal } from '@/inconnect-messaging/utils/messagingFinancialAmounts';
import { WidgetComponentInstanceContext } from '@/page-layout/widgets/states/contexts/WidgetComponentInstanceContext';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import {
  InconnectFinancialDashboardDocument,
  InconnectRequestFinancialCostUpdateDocument,
  type InconnectMessagingCostDashboardInput,
} from '~/generated-metadata/messaging-finance';

export const buildMessagingDashboardDates = (
  from: string,
  until: string,
  timeZone: string,
) => {
  new Intl.DateTimeFormat('en', { timeZone });

  return {
    from: fromZonedTime(`${from}T00:00:00`, timeZone).toISOString(),
    until: fromZonedTime(`${until}T00:00:00`, timeZone).toISOString(),
    timeZone,
  };
};

const NativeActivityChart = lazy(async () => ({
  default: (
    await import('@/page-layout/widgets/graph/graph-widget-line-chart/components/GraphWidgetLineChart')
  ).GraphWidgetLineChart,
}));

const periodForDays = (days: number, timeZone: string) => {
  const today = formatInTimeZone(new Date(), timeZone, 'yyyy-MM-dd');
  const localDate = new Date(today);
  const shifted = (offset: number) => {
    const day = new Date(localDate);
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  };
  return { from: shifted(1 - days), until: shifted(1) };
};

const initialFilters = () => {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  return { ...periodForDays(7, timeZone), timeZone };
};

export const SettingsMessagingFinancialDashboard = () => {
  const { t, i18n } = useLingui();
  const labels = useFinancialLabels();
  const displayAmount = useMessagingFinancialAmount();
  const chartId = useId();
  const formatDay = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
  const formatUpdate = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const count = (value?: string | null) =>
    value == null ? t`Unavailable` : formatMessagingDecimal(value, i18n.locale);
  const [initial] = useState(initialFilters);
  const [filters, setFilters] = useState<InconnectMessagingCostDashboardInput>(
    () =>
      buildMessagingDashboardDates(
        initial.from,
        initial.until,
        initial.timeZone,
      ),
  );
  const [period, setPeriod] = useState(initial);
  const setQuickPeriod = (days: number) => {
    try {
      setPeriod({
        ...periodForDays(days, period.timeZone),
        timeZone: period.timeZone,
      });
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  };
  const [invalid, setInvalid] = useState(false);
  const [requestUpdate, { loading: requesting }] = useMutation(
    InconnectRequestFinancialCostUpdateDocument,
  );
  const [costRequest, setCostRequest] = useState<{
    filters: InconnectMessagingCostDashboardInput;
    state: 'accepted' | 'empty' | 'failed';
  }>();
  const query = useQuery(InconnectFinancialDashboardDocument, {
    variables: { filters },
    fetchPolicy: 'no-cache',
  });
  const requestCostUpdate = async () => {
    try {
      const { data } = await requestUpdate({ variables: { filters } });
      const result = data?.requestInconnectMessagingCostUpdate;

      setCostRequest({
        filters,
        state:
          result && result.queued + result.alreadyRequested > 0
            ? 'accepted'
            : 'empty',
      });
    } catch {
      setCostRequest({ filters, state: 'failed' });

      return;
    }

    await query.refetch().catch(() => undefined);
  };
  const localRequestState =
    costRequest?.filters === filters ? costRequest.state : undefined;
  const report = query.data?.inconnectMessagingCostDashboard;
  const options = query.error
    ? undefined
    : (report ?? query.previousData?.inconnectMessagingCostDashboard);
  const chartData = report?.periods.map((day) => ({
    x: formatDay.format(new Date(day.day)),
    y: Number(day.messageCount),
  }));
  const dailyTotals = new Map<
    string,
    NonNullable<typeof report>['dailyEstimated']
  >();
  for (const estimate of report?.dailyEstimated ?? []) {
    const items = dailyTotals.get(estimate.day) ?? [];
    items.push(estimate);
    dailyTotals.set(estimate.day, items);
  }

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const objectMetadataId = value('objectMetadataId');
    const recordId = value('recordId');

    try {
      const dates = buildMessagingDashboardDates(
        value('from'),
        value('until'),
        value('timeZone'),
      );
      if (
        dates.from >= dates.until ||
        Date.parse(value('until')) - Date.parse(value('from')) >
          93 * 86_400_000 ||
        Boolean(objectMetadataId) !== Boolean(recordId) ||
        (objectMetadataId &&
          ![objectMetadataId, recordId].every((id) =>
            /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
          ))
      ) {
        throw new Error('Incomplete filters');
      }
      setInvalid(false);
      setFilters({
        ...dates,
        transport: value('transport') || undefined,
        providerConnectionId: value('sender') || undefined,
        communicationChannelId: value('channel') || undefined,
        category: value('category') || undefined,
        linkedRecord: recordId ? { objectMetadataId, recordId } : undefined,
      });
    } catch {
      setInvalid(true);
    }
  };

  return (
    <SettingsPageLayout
      title={t`Messaging costs`}
      icon={<IconCurrencyDollar />}
      links={[{ children: t`Messaging costs` }]}
    >
      <SettingsPageContainer>
        <form onSubmit={apply}>
          <StyledFinancialBlock>
            <StyledFinancialActions>
              <Button
                type="button"
                title={t`Last 7 days`}
                onClick={() => setQuickPeriod(7)}
              />
              <Button
                type="button"
                title={t`Last 30 days`}
                onClick={() => setQuickPeriod(30)}
              />
              <Button
                type="button"
                title={t`Last 90 days`}
                onClick={() => setQuickPeriod(90)}
              />
            </StyledFinancialActions>
            <StyledFinancialFields>
              <StyledFinancialField>
                {t`From`}
                <input
                  name="from"
                  type="date"
                  value={period.from}
                  onChange={(event) =>
                    setPeriod({ ...period, from: event.currentTarget.value })
                  }
                  required
                />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Until (exclusive)`}
                <input
                  name="until"
                  type="date"
                  value={period.until}
                  onChange={(event) =>
                    setPeriod({ ...period, until: event.currentTarget.value })
                  }
                  required
                />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Time zone`}
                <input
                  name="timeZone"
                  value={period.timeZone}
                  onChange={(event) =>
                    setPeriod({
                      ...period,
                      timeZone: event.currentTarget.value,
                    })
                  }
                  list={chartId + '-zones'}
                  required
                  maxLength={80}
                />
                <datalist id={chartId + '-zones'}>
                  {Intl.supportedValuesOf('timeZone').map((zone) => (
                    <option key={zone} value={zone} />
                  ))}
                </datalist>
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Provider`}
                <select name="transport">
                  <option value="">{t`All providers`}</option>
                  <option value="META">Meta</option>
                  <option value="TWILIO">Twilio</option>
                </select>
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Channel`}
                <select name="channel">
                  <option value="">{t`All channels`}</option>
                  {(options?.channels ?? []).map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Sender`}
                <select name="sender">
                  <option value="">{t`All senders`}</option>
                  {(options?.senders ?? []).map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Category`}
                <input
                  name="category"
                  maxLength={64}
                  list={chartId + '-categories'}
                />
                <datalist id={chartId + '-categories'}>
                  {[
                    ...new Set(
                      (options?.byCategory ?? []).flatMap(({ category }) =>
                        category ? [category] : [],
                      ),
                    ),
                  ].map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </StyledFinancialField>
            </StyledFinancialFields>
            <StyledFinancialDetails>
              <summary>{t`Linked CRM record filter`}</summary>
              <StyledFinancialNote>{t`Enter both IDs to limit the report to an exact CRM record you can access.`}</StyledFinancialNote>
              <StyledFinancialFields>
                <StyledFinancialField>
                  {t`CRM object ID`}
                  <input name="objectMetadataId" maxLength={36} />
                </StyledFinancialField>
                <StyledFinancialField>
                  {t`CRM record ID`}
                  <input name="recordId" maxLength={36} />
                </StyledFinancialField>
              </StyledFinancialFields>
            </StyledFinancialDetails>
            <Button type="submit" title={t`Apply filters`} />
            {invalid && (
              <StyledFinancialNote role="alert">{t`Check the period, time zone and paired CRM filters.`}</StyledFinancialNote>
            )}
          </StyledFinancialBlock>
        </form>
        {query.loading && (
          <StyledFinancialBlock role="status">{t`Loading financial report…`}</StyledFinancialBlock>
        )}
        {query.error && (
          <StyledFinancialBlock role="alert">{t`The financial report is unavailable. Check the filters and try again.`}</StyledFinancialBlock>
        )}
        {!query.loading && !query.error && !report && (
          <StyledFinancialBlock role="status">{t`The financial report is unavailable.`}</StyledFinancialBlock>
        )}
        {!query.loading && !query.error && report && (
          <>
            {report.pendingCostMessageCount != null && (
              <StyledFinancialBlock>
                <StyledFinancialNote>
                  {t`Messages with pending cost work`}{' '}
                  {count(report.pendingCostMessageCount)}
                </StyledFinancialNote>
                {report.lastCostUpdateAt && (
                  <StyledFinancialNote>
                    {t`Latest confirmed estimate in this view`}{' '}
                    {formatUpdate.format(new Date(report.lastCostUpdateAt))}
                  </StyledFinancialNote>
                )}
                {report.nextScheduledCostAt && (
                  <StyledFinancialNote>
                    {t`Next scheduled cost update`}{' '}
                    {formatUpdate.format(new Date(report.nextScheduledCostAt))}
                  </StyledFinancialNote>
                )}
                {report.canRequestCostUpdate && (
                  <StyledFinancialActions>
                    <Button
                      type="button"
                      title={t`Request cost update`}
                      disabled={
                        requesting || report.pendingCostMessageCount === '0'
                      }
                      onClick={requestCostUpdate}
                    />
                  </StyledFinancialActions>
                )}
                {report.costRequestState === 'PROCESSING' && (
                  <StyledFinancialNote role="status">{t`Cost update in progress.`}</StyledFinancialNote>
                )}
                {(report.costRequestState === 'PENDING' ||
                  (report.costRequestState !== 'PROCESSING' &&
                    localRequestState === 'accepted')) && (
                  <StyledFinancialNote role="status">{t`Cost update requested.`}</StyledFinancialNote>
                )}
                {localRequestState === 'empty' && (
                  <StyledFinancialNote role="status">{t`There is no pending cost work in this view.`}</StyledFinancialNote>
                )}
                {localRequestState === 'failed' && (
                  <StyledFinancialNote role="alert">{t`The cost update could not be requested.`}</StyledFinancialNote>
                )}
              </StyledFinancialBlock>
            )}
            {report.messageCount === '0' && (
              <StyledFinancialBlock role="status">{t`No messages match this period and these filters.`}</StyledFinancialBlock>
            )}
            <MessagingFinancialSummary report={report} />
            {report.byCategory.length > 0 && (
              <StyledFinancialBlock>
                <strong>{t`Category and component`}</strong>
                <StyledFinancialTableScroll>
                  <StyledFinancialTable>
                    <thead>
                      <tr>
                        <th scope="col">{t`Category`}</th>
                        <th scope="col">{t`Component`}</th>
                        <th scope="col">{t`Components`}</th>
                        <th scope="col">{t`Known estimate`}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byCategory.map((row) => (
                        <tr
                          key={JSON.stringify([
                            row.category,
                            row.component,
                            row.currency,
                          ])}
                        >
                          <td>{row.category ?? t`Unknown category`}</td>
                          <td>{labels.component(row.component)}</td>
                          <td>{count(row.components)}</td>
                          <td>{displayAmount(row.amount, row.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </StyledFinancialTable>
                </StyledFinancialTableScroll>
              </StyledFinancialBlock>
            )}
            {report.periods.length > 0 && (
              <StyledFinancialBlock>
                <strong>{t`Daily activity`}</strong>
                {chartData &&
                  chartData.length > 1 &&
                  chartData.every(({ y }) => Number.isSafeInteger(y)) && (
                    <div style={{ height: '260px', minWidth: 0 }}>
                      <Suspense
                        fallback={
                          <StyledFinancialNote role="status">{t`Loading chart…`}</StyledFinancialNote>
                        }
                      >
                        <WidgetComponentInstanceContext.Provider
                          value={{ instanceId: chartId }}
                        >
                          <NativeActivityChart
                            id={chartId}
                            data={[
                              {
                                key: 'messages',
                                label: t`Eligible messages`,
                                data: chartData,
                              },
                            ]}
                            colorMode="automaticPalette"
                            displayType="number"
                            showLegend={false}
                            rangeMin={0}
                            decimals={0}
                          />
                        </WidgetComponentInstanceContext.Provider>
                      </Suspense>
                    </div>
                  )}
                <StyledFinancialDetails>
                  <summary>{t`Daily figures`}</summary>
                  <StyledFinancialTableScroll>
                    <StyledFinancialTable>
                      <thead>
                        <tr>
                          <th scope="col">{t`Date`}</th>
                          <th scope="col">{t`Messages`}</th>
                          <th scope="col">{t`Free`}</th>
                          <th scope="col">{t`Billable`}</th>
                          <th scope="col">{t`Estimated`}</th>
                          <th scope="col">{t`Known estimates by currency`}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.periods.map((row) => (
                          <tr key={row.day}>
                            <th scope="row">
                              <time dateTime={row.day}>
                                {formatDay.format(new Date(row.day))}
                              </time>
                            </th>
                            <td>{count(row.messageCount)}</td>
                            <td>{count(row.freeMessageCount)}</td>
                            <td>{count(row.billableMessageCount)}</td>
                            <td>{count(row.estimatedMessageCount)}</td>
                            <td>
                              {(dailyTotals.get(row.day) ?? []).map(
                                (estimate) => (
                                  <div
                                    key={`${estimate.currency}-${estimate.component}`}
                                  >
                                    {labels.component(estimate.component)} ·{' '}
                                    {displayAmount(
                                      estimate.amount,
                                      estimate.currency,
                                    )}
                                  </div>
                                ),
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </StyledFinancialTable>
                  </StyledFinancialTableScroll>
                </StyledFinancialDetails>
              </StyledFinancialBlock>
            )}
          </>
        )}
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};
