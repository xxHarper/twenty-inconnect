import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from 'twenty-ui/theme-constants';

import { InconnectMessagingConversationListItem } from '@/inconnect-messaging/components/InconnectMessagingConversationListItem';

const conversation = {
  id: 'fixture-conversation',
  externalAddress: '+12025550100',
  isLinked: true,
  isFavorite: true,
  isUnread: false,
  isPending: false,
  lastInboundAt: '2026-12-16T09:00:00Z',
  createdAt: '2026-12-16T09:00:00Z',
};
const sender = {
  id: 'fixture-sender',
  channelId: 'fixture-channel',
  channelName: 'Canal ficticio',
  name: 'Remitente ficticio',
  number: '+12025550101',
  inboundReady: true,
  outboundReady: true,
  canSend: true,
};

it.each(['light', 'dark'] as const)(
  'renders the authorized name and generic fallback in %s mode',
  (colorScheme) => {
    i18n.load('en', {});
    i18n.activate('en');
    const card = (recordLabel?: string, isLinked = true) => (
      <I18nProvider i18n={i18n}>
        <ThemeProvider colorScheme={colorScheme} applyToRoot={false}>
          <InconnectMessagingConversationListItem
            conversation={{ ...conversation, isLinked }}
            recordLabel={recordLabel}
            sender={sender}
            isSelected={false}
            onSelect={jest.fn()}
          />
        </ThemeProvider>
      </I18nProvider>
    );
    const { rerender } = render(
      card('Persona ficticia con un nombre muy largo'),
    );
    expect(
      screen.getByTitle('Persona ficticia con un nombre muy largo'),
    ).toBeTruthy();
    expect(screen.getByText(conversation.externalAddress)).toBeTruthy();
    expect(screen.getByLabelText('Favorite')).toBeTruthy();
    expect(
      screen.getByText('Canal ficticio · Remitente ficticio'),
    ).toBeTruthy();
    expect(screen.queryByText('Linked conversation')).toBeNull();
    rerender(card());
    expect(screen.getByText('Linked conversation')).toBeTruthy();
    expect(
      screen.queryByTitle('Persona ficticia con un nombre muy largo'),
    ).toBeNull();
    rerender(card('Nombre anterior de un registro desvinculado', false));
    expect(screen.getByText('Unassigned')).toBeTruthy();
    expect(
      screen.queryByText('Nombre anterior de un registro desvinculado'),
    ).toBeNull();
  },
);
