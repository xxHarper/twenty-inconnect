import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  MessagingConversationFinance,
  MessagingCostIndicator,
  MessagingMessageFinance,
} from '@/inconnect-messaging/components/financial/MessagingConversationFinance';
import {
  formatMessagingDecimal,
  sumMessagingAmountsByCurrency,
} from '@/inconnect-messaging/utils/messagingFinancialAmounts';
import { getMessagingFinancialAccess } from '@/inconnect-messaging/hooks/useMessagingFinancialAccess';
import { graphWidgetHiddenLegendIdsComponentState } from '@/page-layout/widgets/graph/states/graphWidgetHiddenLegendIdsComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import {
  InconnectFinancialConnectionsDocument,
  InconnectFinancialConversationDocument,
} from '~/generated-metadata/messaging-finance';
import {
  buildMessagingDashboardDates,
  SettingsMessagingFinancialDashboard,
} from '~/pages/settings/messaging/SettingsMessagingFinancialDashboard';
import {
  buildMessagingTariffInput,
  SettingsMessagingPricing,
} from '~/pages/settings/messaging/SettingsMessagingPricing';
import { messages as spanishMessages } from '~/locales/generated/es-ES';

const mockUseQuery = jest.fn();
const mockRefresh = jest.fn();
const mockRefetch = jest.fn();
const skipQuery = Symbol('skip query');

jest.mock('@apollo/client/react', () => ({
  get skipToken() {
    return skipQuery;
  },
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
  useMutation: () => [mockRefresh, { loading: false }],
}));

jest.mock(
  '@/page-layout/widgets/graph/graph-widget-line-chart/components/GraphWidgetLineChart',
  () => ({
    GraphWidgetLineChart: () => {
      const graphWidgetHiddenLegendIds = useAtomComponentStateValue(
        graphWidgetHiddenLegendIdsComponentState,
      );

      return (
        <div data-testid="messaging-activity-chart">
          {graphWidgetHiddenLegendIds.length}
        </div>
      );
    },
  }),
);

jest.mock('@/settings/components/layout/SettingsPageLayout', () => ({
  SettingsPageLayout: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/settings/components/SettingsPageContainer', () => ({
  SettingsPageContainer: ({ children }: { children: React.ReactNode }) =>
    children,
}));

const totals = {
  messageCount: '3',
  pricingEvidenceMessageCount: '2',
  pricingClassificationAvailable: true,
  unclassifiedPricingMessageCount: '0',
  evaluatedMessageCount: '2',
  freeMessageCount: '0',
  billableMessageCount: '2',
  noEvidenceMessageCount: '1',
  unratedMessageCount: '0',
  contradictoryMessageCount: '0',
  needsEstimationCount: '0',
  unestimatedMessageCount: '1',
  estimatedMessageCount: '2',
  fullyObservedMessageCount: '0',
  reconciliationConflictCount: '0',
  estimatedCoverageComplete: false,
  observedCoverageComplete: false,
  estimatedByCurrency: [
    {
      component: 'META_DIRECT',
      currency: 'USD',
      amount: '1.000000000001',
      components: '1',
    },
    {
      component: 'TWILIO_HANDLING',
      currency: 'MXN',
      amount: '19.123456789123',
      components: '1',
    },
  ],
  observedByCurrency: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  i18n.load('en', {});
  i18n.activate('en');
  mockRefetch.mockResolvedValue({});
});

describe('Messaging financial experience', () => {
  it('requests pending dashboard costs explicitly and keeps the latest estimate scoped to the report', async () => {
    mockUseQuery.mockReturnValue({
      data: {
        inconnectMessagingCostDashboard: {
          ...totals,
          periods: [],
          dailyEstimated: [],
          byCategory: [],
          senders: [],
          channels: [],
          pendingCostMessageCount: '2',
          lastCostUpdateAt: '2026-12-16T19:30:50.123456Z',
          nextScheduledCostAt: '2026-12-16T20:00:00Z',
          canRequestCostUpdate: true,
        },
      },
      refetch: mockRefetch,
    });
    mockRefresh.mockResolvedValue({
      data: {
        requestInconnectMessagingCostUpdate: { queued: 2, alreadyRequested: 0 },
      },
    });
    render(
      <I18nProvider i18n={i18n}>
        <SettingsMessagingFinancialDashboard />
      </I18nProvider>,
    );
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Latest confirmed estimate in this view/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Next scheduled cost update/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /^Request cost update/ }),
    );

    await screen.findByText('Cost update requested.');
    expect(mockRefresh).toHaveBeenCalledWith({
      variables: {
        filters: expect.objectContaining({ timeZone: expect.any(String) }),
      },
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the dashboard read-only without cost update authority', () => {
    mockUseQuery.mockReturnValue({
      data: {
        inconnectMessagingCostDashboard: {
          ...totals,
          periods: [],
          dailyEstimated: [],
          byCategory: [],
          senders: [],
          channels: [],
          pendingCostMessageCount: '2',
          canRequestCostUpdate: false,
        },
      },
    });
    render(
      <I18nProvider i18n={i18n}>
        <SettingsMessagingFinancialDashboard />
      </I18nProvider>,
    );
    expect(
      screen.queryByRole('button', { name: /^Request cost update/ }),
    ).toBeNull();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('requires explicit finance permissions and keeps catalog management independent of financial reading', () => {
    expect(getMessagingFinancialAccess([])).toEqual({
      canView: false,
      canManage: false,
    });
    expect(
      getMessagingFinancialAccess([
        'INCONNECT_MESSAGING',
        'SEND_INCONNECT_MESSAGING',
      ]),
    ).toEqual({ canView: false, canManage: false });
    expect(
      getMessagingFinancialAccess(['MANAGE_INCONNECT_MESSAGING_PRICING']),
    ).toEqual({ canView: false, canManage: true });
    expect(
      getMessagingFinancialAccess([
        'VIEW_INCONNECT_MESSAGING_COSTS',
        'INCONNECT_MESSAGING',
      ]),
    ).toEqual({ canView: true, canManage: false });
  });

  it('shows partial, exact, currency-separated amounts and updates only after an explicit action', async () => {
    const onRefresh = jest.fn();
    mockUseQuery.mockReturnValue({
      data: { inconnectMessagingConversationCosts: totals },
      refetch: mockRefetch,
    });
    mockRefresh.mockResolvedValue({
      data: {
        refreshInconnectMessagingConversationCosts: { updated: 19, failed: 1 },
      },
    });
    render(
      <I18nProvider i18n={i18n}>
        <MessagingConversationFinance
          conversationId="fixture-conversation"
          canManage
          onRefresh={onRefresh}
        />
      </I18nProvider>,
    );
    expect(screen.getAllByText('1.000000000001 USD')[0]).toBeVisible();
    expect(screen.getAllByText('19.123456789123 MXN')[0]).toBeVisible();
    expect(screen.getByText(/partial/i)).toBeVisible();
    expect(mockUseQuery).toHaveBeenCalledWith(
      InconnectFinancialConversationDocument,
      expect.objectContaining({ fetchPolicy: 'no-cache' }),
    );
    expect(mockRefresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /update estimates/i }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(screen.getByText(/retry this batch/i)).toBeVisible();
  });

  it('opens compact details only on selection and omits management controls for viewers', () => {
    const cost = {
      messageId: 'fixture-message',
      transport: 'META',
      estimates: [
        {
          component: 'META_DIRECT',
          classification: 'CONTRADICTORY',
          status: 'NEEDS_ESTIMATION',
        },
      ],
      reconciliation: [],
    };
    const onOpen = jest.fn();
    render(
      <I18nProvider i18n={i18n}>
        <MessagingCostIndicator cost={cost} onOpen={onOpen} />
      </I18nProvider>,
    );
    expect(mockUseQuery).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', {
        name: /cost detail.*conflicting evidence/i,
      }),
    );
    expect(onOpen).toHaveBeenCalledTimes(1);

    mockUseQuery.mockReturnValue({
      data: { inconnectMessagingMessageCost: cost },
    });
    render(
      <I18nProvider i18n={i18n}>
        <MessagingMessageFinance
          messageId={cost.messageId}
          canManage={false}
          onRefresh={jest.fn()}
        />
      </I18nProvider>,
    );
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: { messageId: cost.messageId },
        fetchPolicy: 'no-cache',
      }),
    );
    expect(
      screen.queryByRole('button', { name: /^Update estimate/ }),
    ).not.toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('separates evidence-only gratuity, an estimated currencyless zero and a reconciled zero', () => {
    mockUseQuery.mockReturnValue({
      data: {
        inconnectMessagingMessageCost: {
          estimates: [
            {
              component: 'META_DIRECT',
              classification: 'FREE',
              status: 'NEEDS_ESTIMATION',
              amount: null,
              currency: null,
            },
            {
              component: 'META_PASSTHROUGH',
              classification: 'FREE',
              status: 'FREE',
              amount: '0.000000',
              currency: null,
            },
            {
              component: 'TWILIO_HANDLING',
              classification: 'NO_EVIDENCE',
              status: 'INSUFFICIENT',
              amount: null,
              currency: null,
            },
          ],
          reconciliation: [
            {
              component: 'TWILIO_COMBINED',
              state: 'RECONCILED',
              certifiedCoverage: true,
              amount: '0',
              currency: 'MXN',
            },
          ],
        },
      },
    });
    render(
      <I18nProvider i18n={i18n}>
        <MessagingMessageFinance
          messageId="message"
          canManage
          onRefresh={jest.fn()}
        />
      </I18nProvider>,
    );
    expect(
      screen.getByText('Confirmed free · awaiting estimate'),
    ).toBeVisible();
    expect(
      screen.getByText('Estimated amount 0.000000 · currency unknown'),
    ).toBeVisible();
    expect(screen.getByText('Reconciled amount · 0 MXN')).toBeVisible();
    expect(screen.getByText('No evidence')).toBeVisible();
    expect(
      screen.getByRole('button', { name: /^Update estimate/ }),
    ).toBeVisible();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('adds component amounts with exact minor units separately by currency', () => {
    expect(
      sumMessagingAmountsByCurrency([
        { amount: '9007199254740993.000000000001', currency: 'USD' },
        { amount: '0.000000000002', currency: 'USD' },
        { amount: '0.000000000001', currency: 'MXN' },
      ]),
    ).toEqual([
      { currency: 'USD', amount: '9007199254740993.000000000003' },
      { currency: 'MXN', amount: '0.000000000001' },
    ]);
    expect(formatMessagingDecimal('19.123456789123', 'es-ES')).toBe(
      '19,123456789123',
    );
  });

  it('uses the selected period time zone and preserves an exact price as text', () => {
    expect(
      buildMessagingDashboardDates(
        '2026-03-08',
        '2026-03-09',
        'America/New_York',
      ),
    ).toEqual({
      from: '2026-03-08T05:00:00.000Z',
      until: '2026-03-09T04:00:00.000Z',
      timeZone: 'America/New_York',
    });
    const form = new FormData();
    form.set('amount', '9007199254740993.000000000001');
    form.set('effectiveFrom', '2026-12-15T00:00');
    form.set('observedAt', '2026-12-14T00:00');
    expect(buildMessagingTariffInput(form)).toMatchObject({
      amount: '9007199254740993.000000000001',
      effectiveUntil: null,
    });
  });

  it('renders dashboard activity and sends only applied filters', async () => {
    mockUseQuery.mockReturnValue({
      data: {
        inconnectMessagingCostDashboard: {
          ...totals,
          channels: [{ id: 'fixture-channel', label: 'Fixture channel' }],
          senders: [{ id: 'fixture-sender', label: 'Fixture sender' }],
          byCategory: [
            {
              category: 'utility',
              component: 'META_DIRECT',
              currency: 'USD',
              amount: '1.000000000001',
              components: '1',
            },
          ],
          periods: [
            {
              day: '2026-12-15',
              messageCount: '3',
              freeMessageCount: '0',
              billableMessageCount: '2',
              estimatedMessageCount: '2',
            },
            {
              day: '2026-12-16',
              messageCount: '1',
              freeMessageCount: '1',
              billableMessageCount: '0',
              estimatedMessageCount: '1',
            },
          ],
          dailyEstimated: [],
        },
      },
    });
    render(
      <I18nProvider i18n={i18n}>
        <SettingsMessagingFinancialDashboard />
      </I18nProvider>,
    );

    expect(await screen.findByTestId('messaging-activity-chart')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Provider'), {
      target: { value: 'META' },
    });
    fireEvent.change(screen.getByLabelText('Channel'), {
      target: { value: 'fixture-channel' },
    });
    fireEvent.change(screen.getByLabelText('Sender'), {
      target: { value: 'fixture-sender' },
    });
    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'utility' },
    });
    expect(mockUseQuery).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Apply filters/ }));
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        variables: {
          filters: expect.objectContaining({
            transport: 'META',
            communicationChannelId: 'fixture-channel',
            providerConnectionId: 'fixture-sender',
            category: 'utility',
          }),
        },
      }),
    );
    expect(screen.getByText('Dec 15, 2026')).toHaveAttribute(
      'datetime',
      '2026-12-15',
    );
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('renders cost coverage in Spanish using the compiled catalog', () => {
    i18n.load('es-ES', spanishMessages);
    i18n.activate('es-ES');
    mockUseQuery.mockReturnValue({
      data: { inconnectMessagingConversationCosts: totals },
      refetch: mockRefetch,
    });
    render(
      <I18nProvider i18n={i18n}>
        <MessagingConversationFinance
          conversationId="fixture-conversation"
          canManage={false}
          onRefresh={jest.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByText('Cobertura de estimaciones 2 / 3')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /actualizar estimaciones/i }),
    ).not.toBeInTheDocument();
  });

  it('opens and cancels an empty tariff draft without publishing a version', () => {
    mockUseQuery.mockImplementation((document: unknown) =>
      document === InconnectFinancialConnectionsDocument
        ? {
            data: {
              inconnectMessagingFinancialConnections: {
                nodes: [
                  {
                    id: 'fixture-connection',
                    displayName: 'Fixture connection',
                    provider: 'META',
                  },
                ],
              },
            },
          }
        : { data: { inconnectMessagingTariffVersions: { nodes: [] } } },
    );
    render(
      <I18nProvider i18n={i18n}>
        <SettingsMessagingPricing />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByLabelText('Provider connection'), {
      target: { value: 'fixture-connection' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /^New tariff version/ }),
    );
    expect(screen.getByLabelText('Exact unit price')).toHaveValue('');
    const model = screen.getByLabelText('Pricing model');
    expect(model).toBeRequired();
    expect(model.closest('details')).not.toHaveAttribute('open');
    fireEvent.invalid(model);
    expect(model.closest('details')).toHaveAttribute('open');
    const cancel = screen.getByRole('button', { name: /^Cancel/ });
    expect(cancel).toHaveAttribute('type', 'button');
    fireEvent.click(cancel);
    expect(screen.queryByLabelText('Exact unit price')).not.toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
