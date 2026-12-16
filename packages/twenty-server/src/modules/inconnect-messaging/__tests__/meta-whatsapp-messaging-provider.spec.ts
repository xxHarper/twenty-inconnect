import { MetaGraphClient } from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import { metaCallbackKey } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';
import { MetaWhatsappMessagingProvider } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-messaging-provider';
import { InconnectMessagingProviderRegistry } from 'src/modules/inconnect-messaging/providers/messaging-provider-registry';
import { type InconnectMessagingDispatchRequest } from 'src/modules/inconnect-messaging/providers/messaging-provider';
import { type InconnectMessagingProviderMediaDeliveryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-provider-media-delivery.service';

const credentials = {
  accessToken: 'synthetic-test-token',
  appSecret: 'a'.repeat(32),
  verifyToken: 'synthetic-verify-token',
  graphVersion: 'v24.0',
  appId: '1001',
  wabaId: '1002',
  phoneNumberId: '1003',
};

const command: InconnectMessagingDispatchRequest = {
  workspaceId: 'test-workspace',
  providerConnectionId: 'test-connection',
  messageId: '6357c29e-4a9d-4ece-a18c-aa3332a442a1',
  externalAddressNormalized: '+525512345678',
  externalTransportAddress: '5215512345678',
  senderAddressNormalized: '+12025550100',
  callbackRoutingKey: 'test-route',
  content: { kind: 'FREEFORM_TEXT', body: 'Hola 🌎' },
  credentials,
};

const makeProvider = () => {
  const registry = new InconnectMessagingProviderRegistry();
  const graph = new MetaGraphClient();
  const request = jest.spyOn(graph, 'request');
  const readForDispatch = jest.fn().mockResolvedValue(Buffer.from('img'));
  const provider = new MetaWhatsappMessagingProvider(registry, graph, {
    readForDispatch,
  } as unknown as InconnectMessagingProviderMediaDeliveryService);
  provider.onModuleInit();

  return { registry, request, readForDispatch, provider };
};

describe('Meta WhatsApp provider', () => {
  it('registers directly and sends Unicode using the exact transport address and callback key', async () => {
    const { provider, request, registry } = makeProvider();
    request.mockResolvedValue(
      Response.json({ messages: [{ id: 'wamid.synthetic' }] }),
    );

    expect(registry.resolve({ provider: 'META', channel: 'WHATSAPP' })).toBe(
      provider,
    );
    expect(await provider.dispatch(command)).toEqual({
      kind: 'ACCEPTED',
      providerMessageId: 'wamid.synthetic',
      awaitDeliveryStatus: true,
    });
    const [url, , init] = request.mock.calls[0];
    expect(url.href).toBe('https://graph.facebook.com/v24.0/1003/messages');
    expect(JSON.parse(String(init?.body))).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '5215512345678',
      biz_opaque_callback_data: metaCallbackKey(
        command.messageId,
        credentials.appSecret,
      ),
      type: 'text',
      text: { body: 'Hola 🌎' },
    });
  });

  it('treats transport and malformed acceptance as ambiguous without retry', async () => {
    const { provider, request } = makeProvider();
    request
      .mockRejectedValueOnce(new Error('transport'))
      .mockResolvedValueOnce(Response.json({ messages: [] }));
    await expect(provider.dispatch(command)).resolves.toEqual({
      kind: 'UNKNOWN',
    });
    await expect(provider.dispatch(command)).resolves.toEqual({
      kind: 'UNKNOWN',
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('loads only approved supported templates through the WABA and uses the opaque next cursor', async () => {
    const { provider, request } = makeProvider();
    const simple = {
      id: '2001',
      name: 'bienvenida',
      language: 'es_MX',
      status: 'APPROVED',
      category: 'UTILITY',
      parameter_format: 'POSITIONAL',
      components: [{ type: 'BODY', text: 'Hola {{1}}' }],
    };
    request
      .mockResolvedValueOnce(
        Response.json({
          data: [simple, { ...simple, id: '2002', status: 'PAUSED' }],
          paging: {
            next: 'https://example.test/cannot-fetch',
            cursors: { after: 'opaque-cursor' },
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: [{ ...simple, id: '2003', components: [{ type: 'BUTTONS' }] }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ messages: [{ id: 'wamid.template' }] }),
      );

    const [template] = await provider.listTemplates({ credentials });
    expect(template.providerReference).toBe('2001:bienvenida:es_MX');
    expect(request.mock.calls[1][0].pathname).toBe(
      '/v24.0/1002/message_templates',
    );
    expect(request.mock.calls[1][0].searchParams.get('after')).toBe(
      'opaque-cursor',
    );
    await provider.dispatch({
      ...command,
      content: {
        kind: 'TEMPLATE',
        templateProviderReference: template.providerReference,
        variables: { '1': 'Alba' },
      },
    });
    expect(JSON.parse(String(request.mock.calls[2][2]?.body)).template).toEqual(
      {
        name: 'bienvenida',
        language: { code: 'es_MX' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: 'Alba' }] },
        ],
      },
    );
    await expect(
      provider.dispatch({
        ...command,
        content: {
          kind: 'TEMPLATE',
          templateProviderReference: template.providerReference,
          variables: { '2': 'Alba' },
        },
      }),
    ).resolves.toMatchObject({ kind: 'FAILED_BEFORE_SUBMIT' });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('uploads scoped stored media and uses a private media ID in the message', async () => {
    const { provider, readForDispatch, request } = makeProvider();
    request
      .mockResolvedValueOnce(Response.json({ id: '1004' }))
      .mockResolvedValueOnce(
        Response.json({ messages: [{ id: 'wamid.image' }] }),
      );
    const attachment = {
      attachmentId: 'image',
      type: 'IMAGE' as const,
      mimeType: 'image/png',
      size: 3,
      safeFilename: 'img.png',
    };
    await provider.dispatch({
      ...command,
      content: { kind: 'MEDIA', body: 'Foto', attachments: [attachment] },
    });

    expect(readForDispatch).toHaveBeenCalledWith({
      workspaceId: command.workspaceId,
      providerConnectionId: command.providerConnectionId,
      messageId: command.messageId,
      attachment,
    });
    expect(request.mock.calls[0][0].pathname).toBe('/v24.0/1003/media');
    expect(request.mock.calls[0][2]?.body).toBeInstanceOf(FormData);
    expect(JSON.parse(String(request.mock.calls[1][2]?.body)).image).toEqual({
      id: '1004',
      caption: 'Foto',
    });
  });

  it('sends a supported vCard as a structured contact without a media upload', async () => {
    const { provider, readForDispatch, request } = makeProvider();
    const card = Buffer.from(
      'BEGIN:VCARD\nVERSION:3.0\nFN:Alba\nTEL:+12025550101\nEND:VCARD',
    );
    readForDispatch.mockResolvedValueOnce(card);
    request.mockResolvedValueOnce(
      Response.json({ messages: [{ id: 'wamid.contact' }] }),
    );
    const attachment = {
      attachmentId: 'contact',
      type: 'CONTACT' as const,
      mimeType: 'text/vcard',
      size: card.length,
      safeFilename: 'contact.vcf',
    };
    await provider.dispatch({
      ...command,
      content: { kind: 'MEDIA', body: '', attachments: [attachment] },
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(request.mock.calls[0][2]?.body)).contacts).toEqual(
      [
        {
          name: { formatted_name: 'Alba', first_name: 'Alba' },
          phones: [{ phone: '+12025550101' }],
        },
      ],
    );
  });

  it('retrieves with the phone binding and rejects foreign destinations and oversized content', async () => {
    const { provider, request } = makeProvider();
    const metadata = {
      id: '1004',
      mime_type: 'image/png',
      file_size: 3,
      url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?id=1004',
    };
    const input = {
      credentials,
      providerMessageId: 'wamid.image',
      providerMediaLocator: '1004',
      declaredMimeType: 'image/png',
      maximumBytes: 3,
    };
    request
      .mockResolvedValueOnce(Response.json(metadata))
      .mockResolvedValueOnce(
        new Response('img', { headers: { 'Content-Type': 'image/png' } }),
      )
      .mockResolvedValueOnce(
        Response.json({
          ...metadata,
          url: 'https://localhost/whatsapp_business/attachments/',
        }),
      )
      .mockResolvedValueOnce(Response.json({ ...metadata, file_size: 4 }));
    await expect(provider.retrieveMedia(input)).resolves.toEqual({
      kind: 'SUCCESS',
      mimeType: 'image/png',
      content: Buffer.from('img'),
    });
    expect(request.mock.calls[0][0].searchParams.get('phone_number_id')).toBe(
      '1003',
    );
    await expect(provider.retrieveMedia(input)).resolves.toMatchObject({
      code: 'SECURITY_VALIDATION_FAILED',
    });
    await expect(provider.retrieveMedia(input)).resolves.toMatchObject({
      code: 'SIZE_LIMIT_EXCEEDED',
    });
    expect(request).toHaveBeenCalledTimes(4);
  });
});
