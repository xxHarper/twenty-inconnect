import { useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { type ReactNode, useState } from 'react';
import { IconCurrencyDollar } from 'twenty-ui/icon';
import { H1Title, H1TitleFontColor } from 'twenty-ui/typography';
import { Button, IconButton } from 'twenty-ui/input';

import {
  StyledFinancialActions,
  StyledFinancialBlock,
  StyledFinancialDialogHeading,
  StyledFinancialDialogScroll,
  StyledFinancialNote,
} from '@/inconnect-messaging/components/financial/MessagingFinancialPrimitives';
import {
  MessagingFinancialSummary,
  useFinancialLabels,
  useMessagingFinancialAmount,
} from '@/inconnect-messaging/components/financial/MessagingFinancialSummary';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import {
  InconnectFinancialConversationDocument,
  InconnectFinancialMessageDocument,
  type InconnectFinancialMessageFragment,
  RefreshInconnectFinancialConversationDocument,
  RefreshInconnectFinancialMessageDocument,
} from '~/generated-metadata/messaging-finance';

export const MessagingFinancialDialog = ({
  children,
  title,
  modalInstanceId,
  onClose,
}: {
  children: ReactNode;
  title: string;
  modalInstanceId: string;
  onClose: () => void;
}) => {
  const { t } = useLingui();

  return (
    <ModalStatefulWrapper
      modalInstanceId={modalInstanceId}
      ariaLabel={title}
      trapFocus
      isClosable
      onClose={onClose}
      renderInDocumentBody
      width="min(720px, 94vw)"
      padding="medium"
      gap={3}
      autoHeight
    >
      <StyledFinancialDialogHeading>
        <H1Title title={title} fontColor={H1TitleFontColor.Primary} />
        <Button
          title={t`Close`}
          type="button"
          variant="secondary"
          onClick={onClose}
        />
      </StyledFinancialDialogHeading>
      {children}
    </ModalStatefulWrapper>
  );
};

export const MessagingConversationFinance = ({
  conversationId,
  canManage,
  onRefresh,
}: {
  conversationId: string;
  canManage: boolean;
  onRefresh: () => void;
}) => {
  const { t } = useLingui();
  const [cursor, setCursor] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const report = useQuery(InconnectFinancialConversationDocument, {
    variables: { conversationId },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  const [refresh, state] = useMutation(
    RefreshInconnectFinancialConversationDocument,
    { fetchPolicy: 'no-cache' },
  );
  const data = report.data?.inconnectMessagingConversationCosts;

  const update = async () => {
    setProgress(null);
    try {
      const result = await refresh({
        variables: { conversationId, after: cursor },
      });
      const page = result.data?.refreshInconnectMessagingConversationCosts;
      if (!page) return;
      if (page.failed === 0) setCursor(page.nextCursor ?? null);
      const { updated, failed } = page;
      setProgress(
        failed === 0
          ? t`${updated} messages processed.`
          : t`${updated} messages processed. ${failed} failed. Retry this batch.`,
      );
      onRefresh();
      void report.refetch().catch(() => undefined);
    } catch {
      setProgress(t`The estimates could not be updated.`);
    }
  };

  if (report.loading)
    return (
      <StyledFinancialBlock role="status">{t`Loading conversation costs…`}</StyledFinancialBlock>
    );
  if (report.error || !data)
    return (
      <StyledFinancialBlock role="alert">{t`Conversation costs are unavailable.`}</StyledFinancialBlock>
    );

  return (
    <>
      <StyledFinancialDialogScroll>
        <MessagingFinancialSummary report={data} />
      </StyledFinancialDialogScroll>
      {canManage && (
        <StyledFinancialActions>
          <Button
            title={
              cursor
                ? t`Update next 20 estimates`
                : t`Update estimates (up to 20 messages)`
            }
            type="button"
            onClick={() => void update()}
            disabled={state.loading}
          />
          {progress && (
            <StyledFinancialNote role="status">{progress}</StyledFinancialNote>
          )}
        </StyledFinancialActions>
      )}
    </>
  );
};

export const MessagingCostIndicator = ({
  cost,
  onOpen,
}: {
  cost?: InconnectFinancialMessageFragment;
  onOpen: () => void;
}) => {
  const { t } = useLingui();
  const labels = useFinancialLabels();
  const displayAmount = useMessagingFinancialAmount();
  const estimate = cost?.estimates.length === 1 ? cost.estimates[0] : undefined;
  const observed = cost?.reconciliation.find(
    ({ amount, state }) =>
      amount != null && (state === 'RECONCILED' || state === 'OBSERVED'),
  );
  const conflict = cost?.reconciliation.some(
    ({ state }) => state === 'CONFLICT',
  );
  const summary = conflict
    ? t`Conflicting evidence`
    : observed && cost?.reconciliation.length === 1
      ? displayAmount(observed.amount, observed.currency)
      : estimate?.amount != null && estimate.currency
        ? displayAmount(estimate.amount, estimate.currency)
        : estimate
          ? labels.status(estimate.status, estimate.classification)
          : undefined;

  const accessibleLabel = summary
    ? t`Cost detail · ${summary}`
    : t`Cost detail`;
  const hasAmount = observed?.amount != null || estimate?.amount != null;
  return (
    <span title={accessibleLabel}>
      {summary && (hasAmount || estimate?.classification === 'FREE') ? (
        <Button
          type="button"
          size="small"
          variant="tertiary"
          Icon={IconCurrencyDollar}
          title={summary}
          ariaLabel={accessibleLabel}
          onClick={onOpen}
        />
      ) : (
        <IconButton
          Icon={IconCurrencyDollar}
          ariaLabel={accessibleLabel}
          size="small"
          variant="tertiary"
          onClick={onOpen}
        />
      )}
    </span>
  );
};

export const MessagingMessageFinance = ({
  messageId,
  canManage,
  onRefresh,
}: {
  messageId: string;
  canManage: boolean;
  onRefresh: () => void;
}) => {
  const { t } = useLingui();
  const labels = useFinancialLabels();
  const displayAmount = useMessagingFinancialAmount();
  const [failed, setFailed] = useState(false);
  const detail = useQuery(InconnectFinancialMessageDocument, {
    variables: { messageId },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  const [refresh, mutation] = useMutation(
    RefreshInconnectFinancialMessageDocument,
    { fetchPolicy: 'no-cache' },
  );
  const data =
    detail.error || detail.loading
      ? undefined
      : detail.data?.inconnectMessagingMessageCost;

  const update = async () => {
    setFailed(false);
    try {
      await refresh({ variables: { messageId } });
      await detail.refetch();
      onRefresh();
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <StyledFinancialDialogScroll>
        {detail.loading && (
          <StyledFinancialNote role="status">{t`Loading cost detail…`}</StyledFinancialNote>
        )}
        {!detail.loading && !data && (
          <StyledFinancialNote role="alert">{t`Cost detail is unavailable.`}</StyledFinancialNote>
        )}
        {data?.estimates.map((row) => (
          <StyledFinancialBlock key={row.component}>
            <strong>{labels.component(row.component)}</strong>
            <span>{labels.status(row.status, row.classification)}</span>
            {row.amount != null && (
              <StyledFinancialNote>
                {t`Estimated amount`} {displayAmount(row.amount, row.currency)}
              </StyledFinancialNote>
            )}
          </StyledFinancialBlock>
        ))}
        {data?.reconciliation.map((row) => (
          <StyledFinancialBlock key={row.component}>
            <strong>{labels.component(row.component)}</strong>
            <span>
              {row.state === 'CONFLICT'
                ? t`Conflicting evidence`
                : row.state === 'RECONCILED'
                  ? t`Reconciled amount`
                  : row.state === 'OBSERVED'
                    ? t`Observed amount`
                    : t`Unresolved`}
              {row.amount != null &&
                ' · ' + displayAmount(row.amount, row.currency)}
            </span>
            {row.state === 'OBSERVED' && !row.certifiedCoverage && (
              <StyledFinancialNote>{t`Observed coverage is unverified.`}</StyledFinancialNote>
            )}
          </StyledFinancialBlock>
        ))}
      </StyledFinancialDialogScroll>
      {data && canManage && (
        <StyledFinancialActions>
          <Button
            title={t`Update estimate`}
            type="button"
            onClick={() => void update()}
            disabled={mutation.loading}
          />
          {failed && (
            <StyledFinancialNote role="alert">{t`The estimate could not be updated.`}</StyledFinancialNote>
          )}
        </StyledFinancialActions>
      )}
    </>
  );
};
