import { useLingui } from '@lingui/react/macro';

import {
  StyledFinancialBlock,
  StyledFinancialDetails,
  StyledFinancialFields,
  StyledFinancialKpis,
  StyledFinancialNote,
  StyledFinancialTable,
  StyledFinancialTableScroll,
} from '@/inconnect-messaging/components/financial/MessagingFinancialPrimitives';
import {
  formatMessagingDecimal,
  isMessagingZero,
  sumMessagingAmountsByCurrency,
} from '@/inconnect-messaging/utils/messagingFinancialAmounts';
import { type InconnectFinancialSubtotalFragment } from '~/generated-metadata/messaging-finance';

export const useFinancialLabels = () => {
  const { t } = useLingui();
  const components: Record<string, string> = {
    META_DIRECT: t`Meta direct`,
    META_PASSTHROUGH: t`Meta passed through`,
    TWILIO_HANDLING: t`Twilio fees`,
    TWILIO_COMBINED: t`Twilio combined`,
  };
  const statuses: Record<string, string> = {
    FREE: t`Confirmed free`,
    BILLABLE_UNRATED: t`Billable without a rate`,
    ESTIMATED: t`Billable · estimated`,
    CONTRADICTORY: t`Conflicting evidence`,
    NEEDS_ESTIMATION: t`Pending calculation`,
  };

  return {
    component: (key: string) => components[key] ?? key,
    status: (status: string, classification: string) => {
      if (classification === 'NO_EVIDENCE') return t`No evidence`;
      if (classification === 'UNKNOWN' && status !== 'NEEDS_ESTIMATION')
        return t`Unknown`;
      if (classification === 'CONTRADICTORY') return t`Conflicting evidence`;
      if (status === 'NEEDS_ESTIMATION' && classification === 'FREE') {
        return t`Confirmed free · awaiting estimate`;
      }
      if (status === 'NEEDS_ESTIMATION' && classification === 'BILLABLE') {
        return t`Billable · awaiting estimate`;
      }

      return statuses[status] ?? t`Insufficient evidence`;
    },
  };
};

export const useMessagingFinancialAmount = () => {
  const { t, i18n } = useLingui();
  return (
    amount: string | null | undefined,
    currency: string | null | undefined,
  ) => {
    if (amount == null) return t`Unavailable`;
    const formattedAmount = formatMessagingDecimal(amount, i18n.locale);
    if (currency == null) {
      return isMessagingZero(amount)
        ? t`${formattedAmount} · currency unknown`
        : t`Unavailable`;
    }
    return formattedAmount + ' ' + currency;
  };
};

export const MessagingFinancialSummary = ({
  report,
}: {
  report: InconnectFinancialSubtotalFragment;
}) => {
  const { t, i18n } = useLingui();
  const labels = useFinancialLabels();
  const displayAmount = useMessagingFinancialAmount();
  const displayCount = (count: string | null | undefined) =>
    count == null ? t`Unavailable` : formatMessagingDecimal(count, i18n.locale);
  const estimatesByCurrency = sumMessagingAmountsByCurrency(
    report.estimatedByCurrency,
  );
  const metrics = [
    [t`Eligible messages`, report.messageCount],
    [t`Confirmed free`, report.freeMessageCount],
    [t`Confirmed billable`, report.billableMessageCount],
    [t`Without pricing evidence`, report.noEvidenceMessageCount],
  ] as const;
  const advancedMetrics = [
    [t`With a complete current estimate`, report.estimatedMessageCount],
    [t`Pending calculation`, report.needsEstimationCount],
    [
      t`With unclassified pricing evidence`,
      report.unclassifiedPricingMessageCount,
    ],
    [
      t`Billable without an applicable rate`,
      report.evaluatedMessageCount === '0' && report.messageCount !== '0'
        ? null
        : report.unratedMessageCount,
    ],
    [t`Conflicting evidence`, report.contradictoryMessageCount],
    [t`Reconciliation conflicts`, report.reconciliationConflictCount],
  ] as const;

  return (
    <StyledFinancialBlock>
      <StyledFinancialKpis>
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{displayCount(value)}</dd>
          </div>
        ))}
      </StyledFinancialKpis>
      <strong>{t`Known estimated subtotals by currency`}</strong>
      {estimatesByCurrency.length === 0 ? (
        <StyledFinancialNote>{t`No estimated amounts with a known currency.`}</StyledFinancialNote>
      ) : (
        <StyledFinancialFields>
          {estimatesByCurrency.map(({ amount, currency }) => (
            <strong key={currency}>{displayAmount(amount, currency)}</strong>
          ))}
        </StyledFinancialFields>
      )}
      <StyledFinancialNote>
        {t`Estimation coverage`} {displayCount(report.estimatedMessageCount)} /{' '}
        {displayCount(report.messageCount)}
      </StyledFinancialNote>
      <StyledFinancialNote>
        {t`Pricing evidence coverage`}{' '}
        {displayCount(report.pricingEvidenceMessageCount)} /{' '}
        {displayCount(report.messageCount)}
      </StyledFinancialNote>
      {!report.estimatedCoverageComplete && report.messageCount !== '0' && (
        <StyledFinancialNote>{t`Partial estimated subtotals include only known amounts.`}</StyledFinancialNote>
      )}
      {!report.pricingClassificationAvailable && (
        <StyledFinancialNote>{t`Pricing classification is unavailable for this volume of evidence. Choose a narrower period or sender.`}</StyledFinancialNote>
      )}
      <StyledFinancialDetails>
        <summary>{t`Advanced cost details`}</summary>
        <StyledFinancialFields>
          {advancedMetrics.map(([label, value]) => (
            <div key={label}>
              <strong>{displayCount(value)}</strong>
              <StyledFinancialNote>{label}</StyledFinancialNote>
            </div>
          ))}
        </StyledFinancialFields>
        <StyledFinancialNote>{t`Without-rate counts cover calculated components. Unclassified evidence cannot establish whether a message is free or billable.`}</StyledFinancialNote>
        <StyledFinancialNote>
          {t`Observed coverage`}{' '}
          {displayCount(report.fullyObservedMessageCount)} /{' '}
          {displayCount(report.messageCount)}
        </StyledFinancialNote>
        {!report.observedCoverageComplete &&
          report.observedByCurrency.length > 0 && (
            <StyledFinancialNote>{t`Observed and reconciled subtotals have partial coverage.`}</StyledFinancialNote>
          )}
        {report.estimatedByCurrency.length + report.observedByCurrency.length >
          0 && (
          <StyledFinancialTableScroll>
            <StyledFinancialTable>
              <thead>
                <tr>
                  <th scope="col">{t`Type`}</th>
                  <th scope="col">{t`Component`}</th>
                  <th scope="col">{t`Subtotal`}</th>
                </tr>
              </thead>
              <tbody>
                {report.estimatedByCurrency.map((row) => (
                  <tr key={`estimate-${row.currency}-${row.component}`}>
                    <td>{t`Estimated`}</td>
                    <td>{labels.component(row.component)}</td>
                    <td>{displayAmount(row.amount, row.currency)}</td>
                  </tr>
                ))}
                {report.observedByCurrency.map((row) => (
                  <tr
                    key={`observed-${row.currency}-${row.component}-${row.reconciled}`}
                  >
                    <td>{row.reconciled ? t`Reconciled` : t`Observed`}</td>
                    <td>{labels.component(row.component)}</td>
                    <td>{displayAmount(row.amount, row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </StyledFinancialTable>
          </StyledFinancialTableScroll>
        )}
      </StyledFinancialDetails>
    </StyledFinancialBlock>
  );
};
