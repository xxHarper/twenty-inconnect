import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { useId, useState, type FormEvent } from 'react';
import { CurrencyCode } from 'twenty-shared/constants';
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
  useFinancialLabels,
  useMessagingFinancialAmount,
} from '@/inconnect-messaging/components/financial/MessagingFinancialSummary';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import {
  InconnectFinancialConnectionsDocument,
  InconnectFinancialTariffsDocument,
  type InconnectFinancialTariffsQuery,
  type InconnectMessagingPublishTariffInput,
  PublishInconnectFinancialTariffDocument,
} from '~/generated-metadata/messaging-finance';

type TariffVersion =
  InconnectFinancialTariffsQuery['inconnectMessagingTariffVersions']['nodes'][number];

export const buildMessagingTariffInput = (
  form: FormData,
  previous?: TariffVersion,
): InconnectMessagingPublishTariffInput => {
  const value = (name: string) => String(form.get(name) ?? '').trim();
  const until = value('effectiveUntil');

  return {
    component: previous?.component ?? value('component'),
    version: value('version'),
    amount: value('amount').replace(',', '.'),
    effectiveFrom:
      previous?.effectiveFrom ?? new Date(value('effectiveFrom')).toISOString(),
    effectiveUntil: previous
      ? (previous.effectiveUntil ?? null)
      : until
        ? new Date(until).toISOString()
        : null,
    supersedesId: previous?.id,
    scope: previous?.scope
      ? {
          market: previous.scope.market,
          category: previous.scope.category,
          pricingModel: previous.scope.pricingModel,
          pricingType: previous.scope.pricingType,
          volumeTier: previous.scope.volumeTier,
          contract: previous.scope.contract,
          direction: previous.scope.direction,
          currency: previous.scope.currency,
        }
      : {
          market: value('market'),
          category: value('category'),
          pricingModel: value('pricingModel'),
          pricingType: value('pricingType'),
          volumeTier: value('volumeTier'),
          contract: value('contract'),
          direction: value('direction'),
          currency: value('currency'),
        },
    source: {
      kind: value('sourceKind'),
      reference: value('reference'),
      item: value('item'),
      observedAt: new Date(value('observedAt')).toISOString(),
    },
  };
};

const TariffEditor = ({
  provider,
  previous,
  saving,
  onSubmit,
  onClose,
}: {
  provider: string;
  previous?: TariffVersion;
  saving: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) => {
  const { t } = useLingui();
  const currencyListId = useId();
  const dimensionPattern = '[A-Za-z0-9][A-Za-z0-9_.\\-]{0,63}';
  const referencePattern = '[A-Za-z0-9][A-Za-z0-9._:\\/\\-]{0,199}';

  return (
    <form
      onSubmit={onSubmit}
      onInvalidCapture={({ target }) => {
        if (target instanceof HTMLElement) {
          const group = target.closest('details');
          if (group) group.open = true;
        }
      }}
    >
      <StyledFinancialBlock>
        <strong>
          {previous ? t`Create tariff revision` : t`New tariff version`}
        </strong>
        <StyledFinancialNote>
          {t`Dates use your local time zone.`}{' '}
          {previous && t`The original version remains in the catalog.`}
        </StyledFinancialNote>
        <StyledFinancialFields>
          <fieldset
            disabled={previous !== undefined}
            style={{ display: 'contents' }}
          >
            <StyledFinancialField>
              {t`Economic component`}
              <select
                name="component"
                defaultValue={previous?.component ?? ''}
                required
              >
                <option value="">{t`Select a component`}</option>
                {provider === 'META' ? (
                  <option value="META_DIRECT">{t`Meta direct`}</option>
                ) : (
                  <>
                    <option value="META_PASSTHROUGH">{t`Meta passed through`}</option>
                    <option value="TWILIO_HANDLING">{t`Twilio fees`}</option>
                  </>
                )}
              </select>
            </StyledFinancialField>
            <StyledFinancialField>
              {t`Market`}
              <input
                name="market"
                defaultValue={previous?.scope.market}
                pattern={'(?:[A-Z]{2}|GLOBAL|REGION-[A-Z0-9\\-]{1,24})'}
                aria-label={t`Market`}
                aria-describedby={currencyListId + '-market'}
                maxLength={31}
                required
              />
              <span
                id={currencyListId + '-market'}
              >{t`Use the documented country code, GLOBAL, or REGION code.`}</span>
            </StyledFinancialField>
            <StyledFinancialField>
              {t`Category`}
              <input
                name="category"
                defaultValue={previous?.scope.category}
                pattern={dimensionPattern}
                maxLength={64}
                required
              />
            </StyledFinancialField>
            <StyledFinancialField>
              {t`Currency`}
              <input
                name="currency"
                defaultValue={previous?.scope.currency}
                list={currencyListId}
                pattern="[A-Z]{3}"
                maxLength={3}
                required
              />
              <datalist id={currencyListId}>
                {Object.values(CurrencyCode).map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
            </StyledFinancialField>
          </fieldset>
          <StyledFinancialField>
            {t`Exact unit price`}
            <input
              name="amount"
              aria-label={t`Exact unit price`}
              aria-describedby={currencyListId + '-amount'}
              type="text"
              inputMode="decimal"
              defaultValue={previous?.amount}
              required
              pattern="[0-9]{1,20}([.,][0-9]{1,12})?"
              maxLength={33}
            />
            <span
              id={currencyListId + '-amount'}
            >{t`Enter up to 12 decimal places without grouping separators.`}</span>
          </StyledFinancialField>
          {previous ? (
            <StyledFinancialNote>
              {t`Validity`}: {previous.effectiveFrom} –{' '}
              {previous.effectiveUntil ?? t`Open ended`}
            </StyledFinancialNote>
          ) : (
            <>
              <StyledFinancialField>
                {t`Effective from`}
                <input name="effectiveFrom" type="datetime-local" required />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Effective until (exclusive)`}
                <input name="effectiveUntil" type="datetime-local" />
              </StyledFinancialField>
            </>
          )}
          <StyledFinancialField>
            {t`Source type`}
            <select name="sourceKind" defaultValue="" required>
              <option value="">{t`Select a source type`}</option>
              <option value="CONTRACT">{t`Contract`}</option>
              <option value="PROVIDER_EXPORT">{t`Provider export`}</option>
            </select>
            <span>{t`Use a provider export to document a public rate, or a contract for an agreed rate. Enter the source’s exact scope below.`}</span>
          </StyledFinancialField>
          <StyledFinancialField>
            {t`Document reference`}
            <input
              name="reference"
              pattern={referencePattern}
              maxLength={200}
              required
            />
          </StyledFinancialField>
        </StyledFinancialFields>
        <StyledFinancialDetails>
          <summary>{t`Advanced pricing fields`}</summary>
          <StyledFinancialNote>{t`These dimensions must match the evidence exactly for a rate to apply.`}</StyledFinancialNote>
          <StyledFinancialFields>
            <StyledFinancialField>
              {t`Version`}
              <input
                name="version"
                pattern={dimensionPattern}
                required
                maxLength={64}
              />
            </StyledFinancialField>
            <fieldset
              disabled={previous !== undefined}
              style={{ display: 'contents' }}
            >
              <StyledFinancialField>
                {t`Pricing model`}
                <input
                  name="pricingModel"
                  defaultValue={previous?.scope.pricingModel}
                  pattern={dimensionPattern}
                  maxLength={64}
                  required
                />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Pricing type`}
                <input
                  name="pricingType"
                  defaultValue={previous?.scope.pricingType}
                  pattern={dimensionPattern}
                  maxLength={64}
                  required
                />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Volume tier`}
                <input
                  name="volumeTier"
                  defaultValue={previous?.scope.volumeTier}
                  pattern={dimensionPattern}
                  maxLength={64}
                  required
                />
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Contract scope`}
                <input
                  name="contract"
                  defaultValue={previous?.scope.contract}
                  pattern={dimensionPattern}
                  maxLength={64}
                  required
                />
                <span>{t`Enter the exact public scope or the private contract code from the source.`}</span>
              </StyledFinancialField>
              <StyledFinancialField>
                {t`Direction`}
                <select
                  name="direction"
                  defaultValue={previous?.scope.direction ?? ''}
                  required
                >
                  <option value="">{t`Select a direction`}</option>
                  <option value="OUTBOUND">{t`Outgoing`}</option>
                  <option value="INBOUND">{t`Incoming`}</option>
                </select>
              </StyledFinancialField>
            </fieldset>
            <StyledFinancialField>
              {t`Document item`}
              <input
                name="item"
                pattern={referencePattern}
                maxLength={200}
                required
              />
            </StyledFinancialField>
            <StyledFinancialField>
              {t`Source date`}
              <input name="observedAt" type="datetime-local" required />
            </StyledFinancialField>
          </StyledFinancialFields>
        </StyledFinancialDetails>
        <StyledFinancialActions>
          <Button type="submit" title={t`Publish version`} disabled={saving} />
          <Button
            type="button"
            title={t`Cancel`}
            onClick={onClose}
            disabled={saving}
          />
        </StyledFinancialActions>
      </StyledFinancialBlock>
    </form>
  );
};

export const SettingsMessagingPricing = () => {
  const { t, i18n } = useLingui();
  const displayAmount = useMessagingFinancialAmount();
  const dateFormat = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const now = Date.now();
  const labels = useFinancialLabels();
  const [connectionCursor, setConnectionCursor] = useState<string>();
  const [tariffCursor, setTariffCursor] = useState<string>();
  const [connection, setConnection] = useState<{
    id: string;
    provider: string;
  }>();
  const [showEditor, setShowEditor] = useState(false);
  const [previous, setPrevious] = useState<TariffVersion>();
  const [feedback, setFeedback] = useState<{
    success: boolean;
    message: string;
  }>();
  const connections = useQuery(InconnectFinancialConnectionsDocument, {
    variables: { after: connectionCursor },
    fetchPolicy: 'no-cache',
  });
  const tariffs = useQuery(
    InconnectFinancialTariffsDocument,
    connection
      ? {
          variables: { connectionId: connection.id, after: tariffCursor },
          fetchPolicy: 'no-cache',
        }
      : skipToken,
  );
  const [publish, publication] = useMutation(
    PublishInconnectFinancialTariffDocument,
    { fetchPolicy: 'no-cache' },
  );
  const page = tariffs.data?.inconnectMessagingTariffVersions;
  const connectionPage =
    connections.data?.inconnectMessagingFinancialConnections;

  const selectConnection = (id: string) => {
    setConnection(connectionPage?.nodes.find((item) => item.id === id));
    setTariffCursor(undefined);
    setShowEditor(false);
    setFeedback(undefined);
  };

  const edit = (rate?: TariffVersion) => {
    setPrevious(rate);
    setFeedback(undefined);
    setShowEditor(true);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!connection) return;
    try {
      await publish({
        variables: {
          connectionId: connection.id,
          tariff: buildMessagingTariffInput(
            new FormData(event.currentTarget),
            previous,
          ),
        },
      });
      setShowEditor(false);
      setTariffCursor(undefined);
      setFeedback({ success: true, message: t`Tariff version published.` });
      void tariffs
        .refetch({ connectionId: connection.id, after: undefined })
        .catch(() => undefined);
    } catch {
      setFeedback({
        success: false,
        message: t`The tariff could not be published. Check the contract fields, version and validity.`,
      });
    }
  };

  return (
    <SettingsPageLayout
      title={t`Messaging pricing`}
      icon={<IconCurrencyDollar />}
      links={[{ children: t`Messaging pricing` }]}
    >
      <SettingsPageContainer>
        <StyledFinancialBlock>
          {connections.loading && (
            <StyledFinancialNote role="status">{t`Loading connections…`}</StyledFinancialNote>
          )}
          {connections.error && (
            <StyledFinancialNote role="alert">{t`Messaging pricing is unavailable.`}</StyledFinancialNote>
          )}
          {connectionPage && (
            <>
              <StyledFinancialField>
                {t`Provider connection`}
                <select
                  value={connection?.id ?? ''}
                  onChange={(event) =>
                    selectConnection(event.currentTarget.value)
                  }
                  disabled={publication.loading}
                >
                  <option value="">{t`Select a connection`}</option>
                  {connectionPage.nodes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.displayName} · {item.provider}
                    </option>
                  ))}
                </select>
              </StyledFinancialField>
              <StyledFinancialActions>
                {connectionCursor && (
                  <Button
                    title={t`First connections`}
                    onClick={() => {
                      selectConnection('');
                      setConnectionCursor(undefined);
                    }}
                  />
                )}
                {connectionPage.nextCursor && (
                  <Button
                    title={t`More connections`}
                    onClick={() => {
                      selectConnection('');
                      setConnectionCursor(
                        connectionPage.nextCursor ?? undefined,
                      );
                    }}
                  />
                )}
              </StyledFinancialActions>
              {connectionPage.nodes.length === 0 && (
                <StyledFinancialNote>{t`No WhatsApp provider connections found.`}</StyledFinancialNote>
              )}
            </>
          )}
        </StyledFinancialBlock>
        {connection && (
          <StyledFinancialBlock>
            <StyledFinancialActions>
              <Button
                title={t`New tariff version`}
                onClick={() => edit()}
                disabled={publication.loading}
              />
            </StyledFinancialActions>
            {feedback && (
              <StyledFinancialNote role={feedback.success ? 'status' : 'alert'}>
                {feedback.message}
              </StyledFinancialNote>
            )}
            {showEditor && (
              <TariffEditor
                key={`${connection.id}/${previous?.id ?? 'new'}`}
                provider={connection.provider}
                previous={previous}
                saving={publication.loading}
                onSubmit={(event) => void submit(event)}
                onClose={() => setShowEditor(false)}
              />
            )}
            {tariffs.loading && (
              <StyledFinancialNote role="status">{t`Loading tariff history…`}</StyledFinancialNote>
            )}
            {tariffs.error && (
              <StyledFinancialNote role="alert">{t`Tariff history is unavailable.`}</StyledFinancialNote>
            )}
            {!tariffs.loading && page && page.nodes.length === 0 && (
              <StyledFinancialNote>{t`No tariff versions in this page.`}</StyledFinancialNote>
            )}
            {!tariffs.loading && page && page.nodes.length > 0 && (
              <StyledFinancialTableScroll>
                <StyledFinancialTable>
                  <thead>
                    <tr>
                      <th scope="col">{t`Version`}</th>
                      <th scope="col">{t`Component and scope`}</th>
                      <th scope="col">{t`Unit price`}</th>
                      <th scope="col">{t`Validity`}</th>
                      <th scope="col">{t`Source`}</th>
                      <th scope="col">{t`Revision`}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.nodes.map((rate) => (
                      <tr key={rate.id}>
                        <th scope="row">
                          {rate.version}
                          <StyledFinancialNote>
                            {rate.superseded
                              ? t`Superseded`
                              : Date.parse(rate.effectiveFrom) > now
                                ? t`Scheduled`
                                : rate.effectiveUntil &&
                                    Date.parse(rate.effectiveUntil) <= now
                                  ? t`Expired`
                                  : t`Current`}
                          </StyledFinancialNote>
                        </th>
                        <td>
                          {connection.provider} ·{' '}
                          {labels.component(rate.component)}
                          <StyledFinancialNote>
                            {rate.scope.market} · {rate.scope.category} ·{' '}
                            {rate.scope.direction} · {rate.scope.pricingModel} ·{' '}
                            {rate.scope.pricingType} · {rate.scope.volumeTier} ·{' '}
                            {rate.scope.contract}
                          </StyledFinancialNote>
                        </td>
                        <td>
                          {displayAmount(rate.amount, rate.scope.currency)}
                        </td>
                        <td>
                          <time
                            dateTime={rate.effectiveFrom}
                            title={rate.effectiveFrom}
                          >
                            {dateFormat.format(new Date(rate.effectiveFrom))}
                          </time>
                          <StyledFinancialNote>
                            {rate.effectiveUntil ? (
                              <time
                                dateTime={rate.effectiveUntil}
                                title={rate.effectiveUntil}
                              >
                                {dateFormat.format(
                                  new Date(rate.effectiveUntil),
                                )}
                              </time>
                            ) : (
                              t`Open ended`
                            )}
                          </StyledFinancialNote>
                        </td>
                        <td>
                          {rate.source.reference}
                          <StyledFinancialNote>
                            {rate.source.kind === 'CONTRACT'
                              ? t`Contract`
                              : rate.source.kind === 'PROVIDER_EXPORT'
                                ? t`Provider export`
                                : rate.source.kind}
                            {' · '}
                            {rate.source.item}
                            {' · '}
                            <time
                              dateTime={rate.source.observedAt}
                              title={rate.source.observedAt}
                            >
                              {dateFormat.format(
                                new Date(rate.source.observedAt),
                              )}
                            </time>
                          </StyledFinancialNote>
                        </td>
                        <td>
                          {!rate.superseded && (
                            <Button
                              title={t`Revise`}
                              onClick={() => edit(rate)}
                              disabled={publication.loading}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </StyledFinancialTable>
              </StyledFinancialTableScroll>
            )}
            <StyledFinancialActions>
              {tariffCursor && (
                <Button
                  title={t`First versions`}
                  onClick={() => setTariffCursor(undefined)}
                />
              )}
              {page?.nextCursor && (
                <Button
                  title={t`More versions`}
                  onClick={() => setTariffCursor(page.nextCursor ?? undefined)}
                />
              )}
            </StyledFinancialActions>
          </StyledFinancialBlock>
        )}
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};
