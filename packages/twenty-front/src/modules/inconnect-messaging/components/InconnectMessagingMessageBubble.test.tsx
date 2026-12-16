import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { InconnectMessagingMessageBubble } from '@/inconnect-messaging/components/InconnectMessagingMessageBubble';
import type { InconnectMessagingMessage } from '@/inconnect-messaging/types/InconnectMessagingRead';
import { messages } from '~/locales/generated/en';

const attachmentId = '21303030-1111-4111-8111-111111111111';
const accessUrl = '/auth/inconnect-messaging/attachments/' + attachmentId;
const fetchAttachment = jest.fn();
const originalFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
const createObjectUrl = jest.fn().mockReturnValue('blob:mock-file');
const revokeObjectUrl = jest.fn();

jest.mock('@/apollo/utils/getIsCookieAuthActive', () => ({
  getIsCookieAuthActive: () => false,
}));

jest.mock('@/apollo/utils/getTokenPair', () => ({
  getTokenPair: () => ({
    accessOrWorkspaceAgnosticToken: { token: 'testing-session' },
  }),
}));

Object.defineProperties(URL, {
  createObjectURL: { configurable: true, value: createObjectUrl },
  revokeObjectURL: { configurable: true, value: revokeObjectUrl },
});

const responseFor = (contentType: string, ok = true) =>
  ({
    ok,
    headers: new Headers({ 'Content-Type': contentType }),
    blob: async () => new Blob(['mock content'], { type: contentType }),
  }) as Response;

const availableMedia = (
  overrides: Partial<InconnectMessagingMessage['media'][number]> = {},
) => ({
  id: attachmentId,
  type: 'IMAGE',
  filename: 'photo.jpg',
  contentType: 'image/jpeg',
  size: 3,
  availabilityState: 'AVAILABLE',
  accessUrl,
  ...overrides,
});

beforeAll(() => {
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: fetchAttachment,
  });
});

afterAll(() => {
  if (originalFetch) {
    Object.defineProperty(globalThis, 'fetch', originalFetch);
  } else {
    Reflect.deleteProperty(globalThis, 'fetch');
  }
});

beforeEach(() => {
  fetchAttachment.mockReset();
  createObjectUrl.mockClear();
  revokeObjectUrl.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const baseMessage: InconnectMessagingMessage = {
  id: 'message-id',
  direction: 'INBOUND',
  type: 'TEXT',
  body: 'Hello',
  sendMode: null,
  outboundState: null,
  displayAt: '2026-09-14T12:00:00.000Z',
  location: null,
  media: [],
  template: null,
};

const renderMessage = (message: InconnectMessagingMessage) => {
  i18n.load(SOURCE_LOCALE, messages);
  i18n.activate(SOURCE_LOCALE);
  return render(
    <I18nProvider i18n={i18n}>
      <InconnectMessagingMessageBubble message={message} />
    </I18nProvider>,
  );
};

describe('InconnectMessagingMessageBubble', () => {
  it('renders inbound text with direction', () => {
    renderMessage(baseMessage);
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByLabelText('Incoming message')).toBeInTheDocument();
  });

  it('renders emoji and Unicode text without normalization loss', () => {
    const body = '¡Hola, Jose\u0301! 👩🏽‍💻 مرحبا';

    renderMessage({ ...baseMessage, body });
    expect(screen.getByText(body)).toBeInTheDocument();
  });

  it.each([
    'QUEUED',
    'SENDING',
    'SENT',
    'DELIVERED',
    'READ',
    'FAILED',
    'UNKNOWN',
  ])('renders outbound state %s', (outboundState) => {
    renderMessage({ ...baseMessage, direction: 'OUTBOUND', outboundState });
    expect(screen.getByLabelText('Outgoing message')).toHaveTextContent(
      outboundState === 'UNKNOWN'
        ? 'Status unknown'
        : outboundState.charAt(0) + outboundState.slice(1).toLowerCase(),
    );
  });

  it.each(['INBOUND', 'OUTBOUND'])(
    'previews an authenticated %s image and allows it to be opened',
    async (direction) => {
      fetchAttachment.mockResolvedValue(responseFor('image/jpeg'));
      const { unmount } = renderMessage({
        ...baseMessage,
        direction,
        type: 'IMAGE',
        body: 'Media caption',
        media: [availableMedia()],
      });

      expect(screen.getByText('Media caption')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Loading preview');
      expect(
        await screen.findByRole('img', { name: 'photo.jpg' }),
      ).toHaveAttribute('src', 'blob:mock-file');
      expect(screen.getByRole('link', { name: 'Open image' })).toHaveAttribute(
        'href',
        'blob:mock-file',
      );
      expect(fetchAttachment).toHaveBeenCalledWith(
        expect.objectContaining({ pathname: accessUrl }),
        expect.objectContaining({
          credentials: 'include',
          redirect: 'error',
          headers: { Authorization: 'Bearer testing-session' },
        }),
      );
      unmount();
      expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mock-file');
    },
  );

  it('renders the authorized document name and size and downloads it on demand', async () => {
    fetchAttachment.mockResolvedValue(responseFor('application/pdf'));
    const downloads: string[] = [];
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
    renderMessage({
      ...baseMessage,
      type: 'DOCUMENT',
      media: [
        availableMedia({
          type: 'DOCUMENT',
          filename: 'report.pdf',
          contentType: 'application/pdf',
          size: 2048,
        }),
      ],
    });

    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    expect(screen.getByText('2 kB')).toBeInTheDocument();
    expect(fetchAttachment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(downloads).toEqual(['report.pdf']));
  });

  it('renders a private sticker preview', async () => {
    fetchAttachment.mockResolvedValue(responseFor('image/webp'));
    renderMessage({
      ...baseMessage,
      type: 'STICKER',
      media: [
        availableMedia({
          type: 'STICKER',
          filename: 'sticker.webp',
          contentType: 'image/webp',
        }),
      ],
    });

    expect(await screen.findByRole('img', { name: 'Sticker' })).toHaveAttribute(
      'src',
      'blob:mock-file',
    );
  });

  it.each([
    ['AUDIO', 'audio', 'Load audio', 'voice.ogg', 'audio/ogg'],
    ['VIDEO', 'video', 'Load video', 'clip.mp4', 'video/mp4'],
  ])(
    'loads the authorized %s player on request',
    async (type, elementName, action, filename, contentType) => {
      fetchAttachment.mockResolvedValue(responseFor(contentType));
      const { container } = renderMessage({
        ...baseMessage,
        type,
        media: [availableMedia({ type, filename, contentType })],
      });

      expect(fetchAttachment).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: action }));
      await waitFor(() =>
        expect(container.querySelector(elementName)).toHaveAttribute(
          'src',
          'blob:mock-file',
        ),
      );
      expect(container.querySelector(elementName)).toHaveAttribute('controls');
    },
  );

  it('rejects proxy HTML without creating a preview and can retry the request', async () => {
    fetchAttachment.mockResolvedValueOnce(responseFor('text/html'));
    fetchAttachment.mockResolvedValueOnce(responseFor('image/jpeg'));

    renderMessage({ ...baseMessage, type: 'IMAGE', media: [availableMedia()] });
    expect(await screen.findByText('Preview unavailable')).toBeInTheDocument();
    expect(createObjectUrl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry preview' }));
    expect(
      await screen.findByRole('img', { name: 'photo.jpg' }),
    ).toBeInTheDocument();
  });

  it('never requests an attachment URL outside the authorized route', async () => {
    renderMessage({
      ...baseMessage,
      type: 'IMAGE',
      media: [
        availableMedia({ accessUrl: 'https://untrusted.example/attachment' }),
      ],
    });

    expect(await screen.findByText('Preview unavailable')).toBeInTheDocument();
    expect(fetchAttachment).not.toHaveBeenCalled();
  });

  it('shows a structured contact in the message history without an attachment', () => {
    renderMessage({
      ...baseMessage,
      type: 'CONTACT',
      body: 'Test Contact\n+12025550101',
    });

    expect(screen.getByText('Shared contact')).toBeInTheDocument();
    expect(screen.getByLabelText('Incoming message')).toHaveTextContent(
      'Test Contact +12025550101',
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('presents a contact card with a protected vCard download action', () => {
    renderMessage({
      ...baseMessage,
      type: 'CONTACT',
      media: [
        availableMedia({
          type: 'CONTACT',
          filename: 'contact.vcf',
          contentType: 'text/vcard',
        }),
      ],
    });

    expect(screen.getByText('Shared contact')).toBeInTheDocument();
    expect(screen.getByText('contact.vcf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
    expect(fetchAttachment).not.toHaveBeenCalled();
  });

  it.each([
    ['PENDING', 'Processing attachment…'],
    ['PROCESSING', 'Processing attachment…'],
    ['FAILED', 'File unavailable'],
    ['EXPIRED', 'File unavailable'],
  ])('renders attachment state %s safely', (availabilityState, label) => {
    renderMessage({
      ...baseMessage,
      type: 'AUDIO',
      media: [
        {
          id: 'attachment-id',
          type: 'AUDIO',
          filename: 'voice.ogg',
          contentType: 'audio/ogg',
          size: null,
          availabilityState,
          accessUrl: null,
        },
      ],
    });

    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows structured location without a media link', () => {
    renderMessage({
      ...baseMessage,
      type: 'LOCATION',
      location: {
        latitude: '1',
        longitude: '2',
        label: 'Office',
        name: null,
        address: 'Main Street',
      },
    });
    expect(screen.getByText(/Office/)).toBeInTheDocument();
    expect(screen.getByText('Main Street')).toBeInTheDocument();
    expect(screen.getByText(/1, 2/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders the persisted template audit without consulting the catalog', () => {
    renderMessage({
      ...baseMessage,
      direction: 'OUTBOUND',
      sendMode: 'TEMPLATE',
      outboundState: 'SENT',
      body: 'Hola Ana',
      template: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        displayName: 'Appointment reminder',
        language: 'es',
        variables: [{ key: '1', value: 'Ana' }],
      },
    });

    expect(
      screen.getByText(/Template.*Appointment reminder.*es/),
    ).toBeInTheDocument();
    expect(screen.getByText('Hola Ana')).toBeInTheDocument();
  });
});
