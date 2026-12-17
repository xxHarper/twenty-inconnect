import { CommercialActivityWidget } from '@/inconnect-commercial-activity/CommercialActivityWidget';
import { type CommercialSummary } from '@/inconnect-commercial-activity/commercialActivityApi';
import { useCommercialActivity } from '@/inconnect-commercial-activity/useCommercialActivity';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, within } from '@testing-library/react';

jest.mock('@/inconnect-commercial-activity/useCommercialActivity');
jest.mock('@/object-metadata/hooks/useObjectMetadataItems', () => ({
  useObjectMetadataItems: () => ({
    objectMetadataItems: [{ id: 'lead-object', nameSingular: 'lead' }],
  }),
}));
jest.mock('@/ui/layout/contexts/LayoutRenderingContext', () => ({
  useLayoutRenderingContext: () => ({
    targetRecordIdentifier: {
      id: 'lead-record',
      targetObjectNameSingular: 'lead',
    },
  }),
}));

const lastActivityAt = '2026-12-04T19:00:00.000000Z';
const summary: CommercialSummary = {
  lastActivityAt,
  voice: {
    state: 'available',
    data: {
      total: 23,
      inbound: 18,
      outbound: 5,
      long: 3,
      short: 18,
      durationUnknown: 2,
      durationSeconds: '48',
      lastActivityAt,
    },
  },
  whatsapp: {
    state: 'available',
    data: { total: 4, inbound: 1, outbound: 3, failed: 1, lastActivityAt },
  },
  email: { state: 'unavailable' },
};

const renderSummary = (data: CommercialSummary) => {
  jest.mocked(useCommercialActivity).mockReturnValue({
    state: 'available',
    data,
  });

  render(
    <I18nProvider i18n={i18n}>
      <CommercialActivityWidget />
    </I18nProvider>,
  );
};

describe('Commercial Activity summary', () => {
  it('shows each available total with its secondary metrics and keeps the activity controls', () => {
    renderSummary(summary);

    const phone = within(screen.getByRole('region', { name: 'Phone' }));
    const whatsapp = within(screen.getByRole('region', { name: 'WhatsApp' }));

    expect(phone.getByText('Total').nextElementSibling).toHaveTextContent('23');
    for (const [label, value] of [
      ['Incoming', '18'],
      ['Outgoing', '5'],
      ['10 s or more', '3'],
      ['Under 10 s', '18'],
      ['Confirmed duration', '48'],
      ['Duration unconfirmed', '2'],
    ]) {
      expect(phone.getByText(label).nextElementSibling).toHaveTextContent(
        value,
      );
    }
    expect(whatsapp.getByText('Total').nextElementSibling).toHaveTextContent(
      '4',
    );
    expect(whatsapp.getByText('Failed').nextElementSibling).toHaveTextContent(
      '1',
    );
    expect(
      screen.getByText('Last activity').nextElementSibling,
    ).toHaveAttribute('datetime', lastActivityAt);
    expect(screen.getByRole('button', { name: 'History' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeVisible();
  });

  it('presents empty and inaccessible channels as different states', () => {
    renderSummary({
      ...summary,
      voice: { state: 'denied' },
      whatsapp: {
        state: 'available',
        data: {
          total: 0,
          inbound: 0,
          outbound: 0,
          failed: 0,
          lastActivityAt: null,
        },
      },
    });

    const phone = within(screen.getByRole('region', { name: 'Phone' }));
    const whatsapp = within(screen.getByRole('region', { name: 'WhatsApp' }));
    const email = within(screen.getByRole('region', { name: 'Email' }));

    expect(phone.getByRole('status')).toHaveTextContent('Access denied');
    expect(email.getByRole('status')).toHaveTextContent('Unavailable');
    expect(phone.queryByText('Total')).not.toBeInTheDocument();
    expect(email.queryByText('Total')).not.toBeInTheDocument();
    expect(whatsapp.getByText('Total').nextElementSibling).toHaveTextContent(
      '0',
    );
    expect(whatsapp.getByText('No activity yet.')).toBeVisible();
  });

  it('keeps the same channel on summary and history and resets the history cursor', () => {
    const channels = [
      { id: 'digital', name: 'Digital' },
      { id: 'sales', name: 'Sales' },
    ];
    const history = {
      channels,
      voice: 'available',
      whatsapp: 'available',
      email: 'unavailable',
      rows: [],
      nextCursor: 'cursor',
    };

    renderSummary({ ...summary, channels });
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Filter by channel' }),
      { target: { value: 'digital' } },
    );
    expect(useCommercialActivity).toHaveBeenLastCalledWith(
      'lead-object/lead-record?channelId=digital',
      expect.anything(),
      0,
    );

    jest
      .mocked(useCommercialActivity)
      .mockReturnValue({ state: 'available', data: history });
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(useCommercialActivity).toHaveBeenLastCalledWith(
      'lead-object/lead-record?view=history&channelId=digital',
      expect.anything(),
      0,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(useCommercialActivity).toHaveBeenLastCalledWith(
      'lead-object/lead-record?view=history&before=cursor&channelId=digital',
      expect.anything(),
      0,
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Filter by channel' }),
      { target: { value: 'sales' } },
    );
    expect(useCommercialActivity).toHaveBeenLastCalledWith(
      'lead-object/lead-record?view=history&channelId=sales',
      expect.anything(),
      0,
    );
  });
});
