import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from 'twenty-ui/theme-constants';

import { InconnectMessagingEmojiPicker } from '@/inconnect-messaging/components/InconnectMessagingEmojiPicker';
import { messages } from '~/locales/generated/en';

it('loads the real catalog, searches, selects and persists the last emoji locally', async () => {
  // jsdom cannot measure intersections; Emoji Mart renders search independently.
  const intersectionObserver = Object.getOwnPropertyDescriptor(
    globalThis,
    'IntersectionObserver',
  );
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  i18n.load('en', messages);
  i18n.activate('en');
  const onSelect = jest.fn();
  const view = render(
    <ThemeProvider colorScheme="dark" applyToRoot={false}>
      <I18nProvider i18n={i18n}>
        <InconnectMessagingEmojiPicker
          onSelect={onSelect}
          onReturnFocus={jest.fn()}
        />
      </I18nProvider>
    </ThemeProvider>,
  );

  try {
    fireEvent.click(screen.getByRole('button', { name: 'Add emoji' }));
    const getPicker = () =>
      document.querySelector('em-emoji-picker')?.shadowRoot;
    const search = await waitFor(() => {
      const content = getPicker();
      expect(content?.querySelector('[data-theme="dark"]')).toBeTruthy();
      expect(
        content?.querySelector('.category[data-id="people"]'),
      ).toBeTruthy();
      expect(
        content?.querySelector('.category[data-id="nature"]'),
      ).toBeTruthy();
      expect(
        content?.querySelector('.category[data-id="frequent"]'),
      ).toBeTruthy();
      expect(content?.querySelector('.skin-tone-button')).toBeTruthy();

      const searchField = content?.querySelector('input[type="search"]');
      if (!searchField) throw new Error('Missing Emoji Mart search field');
      return searchField;
    });
    fireEvent.input(search, { target: { value: 'robot' } });

    const robot = await waitFor(() => {
      const option = getPicker()?.querySelector('button[aria-label="🤖"]');
      if (!option) throw new Error('Missing robot search result');
      return option;
    });
    fireEvent.click(robot);
    expect(onSelect).toHaveBeenCalledWith('🤖', expect.any(Event));
    expect(localStorage.getItem('emoji-mart.last')).toBe('"robot_face"');
  } finally {
    view.unmount();
    localStorage.removeItem('emoji-mart.last');
    localStorage.removeItem('emoji-mart.frequently');
    if (intersectionObserver) {
      Object.defineProperty(
        globalThis,
        'IntersectionObserver',
        intersectionObserver,
      );
    } else {
      Reflect.deleteProperty(globalThis, 'IntersectionObserver');
    }
  }
});
