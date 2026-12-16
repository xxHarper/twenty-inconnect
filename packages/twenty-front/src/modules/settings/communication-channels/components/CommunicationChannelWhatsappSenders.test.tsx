import { CommunicationChannelWhatsappSenders } from '@/settings/communication-channels/components/CommunicationChannelWhatsappSenders';
import {
  fetchWhatsappSenders,
  saveWhatsappSender,
} from '@/settings/communication-channels/whatsappSendersApi';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';

jest.mock('@linaria/react', () => ({
  styled: new Proxy({}, { get: (_target, tag) => () => tag }),
}));
jest.mock('@/settings/communication-channels/whatsappSendersApi', () => ({
  fetchWhatsappSenders: jest.fn(),
  saveWhatsappSender: jest.fn(),
}));
jest.mock(
  '@/settings/components/SettingsOptions/SettingsOptionCardContentButton',
  () => ({
    SettingsOptionCardContentButton: ({
      title,
      description,
      Button,
    }: {
      title: string;
      description: string;
      Button: ReactNode;
    }) => (
      <div>
        {title} {description} {Button}
      </div>
    ),
  }),
);
jest.mock('@/settings/components/SettingsSkeletonLoader', () => ({
  SettingsSkeletonLoader: () => null,
}));
jest.mock('twenty-ui/input', () => ({
  Button: ({
    title,
    onClick,
    type,
    disabled,
  }: {
    title: string;
    onClick?: () => void;
    type?: 'button' | 'submit';
    disabled?: boolean;
  }) => (
    <button type={type ?? 'button'} onClick={onClick} disabled={disabled}>
      {title}
    </button>
  ),
}));
jest.mock('twenty-ui/layout', () => ({
  Section: ({ children }: { children: ReactNode }) => (
    <section>{children}</section>
  ),
}));
jest.mock('twenty-ui/surfaces', () => ({
  Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('twenty-ui/typography', () => ({
  H2Title: ({ title }: { title: string }) => <h2>{title}</h2>,
}));

const channel = {
  id: '0b2a94ed-52d3-4a32-9a4c-24ad08765ee4',
  name: 'Canal Digital',
  description: null,
  isActive: true,
  revision: '1',
  teamIds: [],
  workspaceMemberIds: [],
};
const app = {
  appId: '1001',
  routingKey: '6ab4c487-f2f0-465e-8f2f-2295fe3634fc',
  graphVersion: 'v25.0' as const,
  revision: '1',
};

describe('Communication Channel WhatsApp Settings', () => {
  it('shows the Meta application webhook and adds another sender without re-entering secrets', async () => {
    jest.mocked(fetchWhatsappSenders).mockResolvedValue({
      activated: false,
      senders: [],
      connections: [],
      metaApplications: [app],
    });
    jest.mocked(saveWhatsappSender).mockResolvedValue({ id: 'new-sender' });
    render(
      <I18nProvider i18n={i18n}>
        <CommunicationChannelWhatsappSenders
          channel={channel}
          onClose={jest.fn()}
          onAccessLost={() => false}
        />
      </I18nProvider>,
    );

    expect(
      await screen.findByText(
        `/webhooks/inconnect-messaging/meta/whatsapp/${app.routingKey}`,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New sender' }));
    expect(screen.getByLabelText('Twilio Account SID')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('WhatsApp provider'), {
      target: { value: 'META' },
    });
    expect(screen.getByLabelText('Meta App Secret')).toHaveAttribute(
      'type',
      'password',
    );
    fireEvent.change(screen.getByLabelText('Meta application'), {
      target: { value: app.appId },
    });
    expect(screen.queryByLabelText('Meta App Secret')).toBeNull();

    for (const [label, value] of Object.entries({
      'Sender name': 'Cloud sender',
      'WhatsApp number': '+12025550101',
      'WhatsApp Business Account ID': '2001',
      'Meta Phone Number ID': '3001',
    })) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save sender' }));
    await waitFor(() =>
      expect(saveWhatsappSender).toHaveBeenCalledWith(
        channel.id,
        {
          name: 'Cloud sender',
          kind: 'meta',
          number: '+12025550101',
          wabaId: '2001',
          phoneNumberId: '3001',
          application: { kind: 'existing', appId: '1001' },
          isActive: false,
          inbound: false,
          outbound: false,
          verified: false,
        },
        null,
        expect.any(AbortSignal),
      ),
    );
  });
});
