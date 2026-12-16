import { createHmac } from 'node:crypto';

import { MetaWhatsappWebhookIngress } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-webhook-ingress';
import { metaCallbackKey } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

const secret = 'b'.repeat(32);
const workspaceId = 'workspace-1';
const key = '499533f5-b7dd-4e09-b9ea-16e3fcba30fb';
const messageId = '6357c29e-4a9d-4ece-a18c-aa3332a442a1';
const now = new Date('2026-12-14T18:00:00.000Z');
const secrets = {
  accessToken: 'synthetic-test-token',
  appSecret: secret,
  verifyToken: 'synthetic-verify-token',
};
const app = {
  appId: '101',
  workspaceId,
  routingKey: key,
  encryptedCredentials: 'enc:v2:fixture',
  graphVersion: 'v24.0',
  revision: '1',
};
const one = { id: 'sender-1', workspaceId };
const two = { id: 'sender-2', workspaceId };
const message = {
  id: 'wamid.synthetic1',
  from: '5215512345678',
  timestamp: '1797264000',
  type: 'text',
  text: { body: '¡México!' },
};

const envelope = (
  entries: {
    wabaId: string;
    phone: string;
    messages?: object[];
    statuses?: object[];
  }[],
) =>
  Buffer.from(
    JSON.stringify({
      object: 'whatsapp_business_account',
      entry: entries.map(({ wabaId, phone, messages, statuses }) => ({
        id: wabaId,
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: phone },
              messages,
              statuses,
            },
          },
        ],
      })),
    }),
  );
const sign = (body: Buffer) =>
  'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

const build = () => {
  const query = jest.fn(async (_sql: string, args: string[]) =>
    args.length === 1
      ? [app]
      : args[0] === workspaceId && args[1] === '101' && args[2] === '201'
        ? args[3] === '301'
          ? [one]
          : args[3] === '302'
            ? [two]
            : []
        : [],
  );
  const persist = jest.fn().mockResolvedValue(undefined);
  const service = new MetaWhatsappWebhookIngress(
    { query } as never,
    {
      decryptVersionedOrThrow: jest
        .fn()
        .mockReturnValue(JSON.stringify(secrets)),
    } as never,
    { persistAndRequestProcessing: persist } as never,
  );
  return { service, query, persist };
};

describe('Meta WhatsApp ingress', () => {
  it('keeps each authenticated pricing variant and deduplicates a reordered retry', async () => {
    const { service, persist } = build();
    const status = {
      id: 'wamid.pricing',
      status: 'delivered',
      recipient_id: '525512345678',
      timestamp: '1797264000',
    };
    const observations = [
      status,
      {
        ...status,
        pricing: {
          billable: false,
          type: 'free_entry_point',
          pricing_model: 'PMP',
          category: 'utility',
          ignored: 'unrelated data',
        },
      },
      {
        ...status,
        pricing: {
          category: 'utility',
          pricing_model: 'PMP',
          type: 'free_entry_point',
          billable: false,
        },
      },
      {
        ...status,
        pricing: {
          billable: true,
          type: 'free_entry_point',
          pricing_model: 'PMP',
          category: 'utility',
        },
      },
    ];
    const body = envelope([
      { wabaId: '201', phone: '301', statuses: observations },
      { wabaId: '202', phone: '301', statuses: observations },
      { wabaId: '201', phone: '303', statuses: observations },
    ]);

    await service.accept(key, body, sign(body), now);

    expect(persist).toHaveBeenCalledTimes(4);
    const [withoutPricing, free, duplicate, contradictory] =
      persist.mock.calls.map(([input]) => input);
    expect(withoutPricing.normalizedWebhook).not.toHaveProperty('pricing');
    expect(free).toMatchObject({
      workspaceId,
      providerConnectionId: one.id,
      normalizedWebhook: {
        pricing: {
          billable: false,
          type: 'free_entry_point',
          pricing_model: 'PMP',
          category: 'utility',
        },
      },
    });
    expect(free.rawBody).not.toContain('unrelated data');
    expect(free.normalizedWebhook.idempotencyKey).not.toBe(
      withoutPricing.normalizedWebhook.idempotencyKey,
    );
    expect(free.normalizedWebhook.idempotencyKey).toBe(
      duplicate.normalizedWebhook.idempotencyKey,
    );
    expect(free.rawBody).toBe(duplicate.rawBody);
    expect(free.normalizedWebhook.idempotencyKey).not.toBe(
      contradictory.normalizedWebhook.idempotencyKey,
    );
  });

  it('echoes the exact challenge only after matching mode and verify token', async () => {
    const { service, persist } = build();
    const query = {
      'hub.mode': 'subscribe',
      'hub.challenge': '00123',
      'hub.verify_token': secrets.verifyToken,
    };
    await expect(service.challenge(key, query)).resolves.toBe('00123');
    await expect(
      service.challenge(key, { ...query, 'hub.verify_token': 'different' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(persist).not.toHaveBeenCalled();
  });

  it('requires a raw byte signature before sender lookup or durable effects', async () => {
    const { service, persist, query } = build();
    const body = envelope([
      { wabaId: '201', phone: '301', messages: [message] },
    ]);
    await expect(
      service.accept(
        key,
        Buffer.concat([body, Buffer.from(' ')]),
        sign(body),
        now,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(query).toHaveBeenCalledTimes(1);
    expect(persist).not.toHaveBeenCalled();
  });

  it('routes independently by app, workspace, WABA and phone and preserves per-event deduplication across batches', async () => {
    const { service, persist, query } = build();
    const body = envelope([
      {
        wabaId: '201',
        phone: '301',
        messages: [message, { ...message, id: 'wamid.synthetic2' }],
      },
      {
        wabaId: '201',
        phone: '302',
        statuses: [
          {
            id: 'wamid.from-meta',
            timestamp: '1797264000',
            status: 'read',
            recipient_id: '525512345678',
            biz_opaque_callback_data: metaCallbackKey(messageId, secret),
          },
        ],
      },
      { wabaId: '202', phone: '301', messages: [message] },
    ]);
    await service.accept(key, body, sign(body), now);
    expect(persist).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[3][1]).toEqual([workspaceId, '101', '202', '301']);
    expect(persist.mock.calls[0][0]).toMatchObject({
      workspaceId,
      providerConnectionId: one.id,
      normalizedWebhook: {
        externalAddressNormalized: '+525512345678',
        waId: '5215512345678',
        body: '¡México!',
      },
    });
    expect(persist.mock.calls[2][0]).toMatchObject({
      workspaceId,
      providerConnectionId: two.id,
      normalizedWebhook: {
        normalizedStatus: 'READ',
        providerMessageId: 'wamid.from-meta',
        localMessageIdHint: messageId,
      },
    });

    const redelivery = envelope([
      { wabaId: '201', phone: '301', messages: [message] },
    ]);
    await service.accept(
      key,
      redelivery,
      sign(redelivery),
      new Date('2026-12-15T18:00:00.000Z'),
    );
    expect(persist.mock.calls[3][0].rawBody).toBe(
      persist.mock.calls[0][0].rawBody,
    );
  });

  it('retains the matched transport identifier and projects a structured location without exposing its URL', async () => {
    const { service, persist } = build();
    const body = Buffer.from(
      JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: '201',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  metadata: { phone_number_id: '301' },
                  contacts: [{ wa_id: '5215512345678', user_id: 'MX.fixture' }],
                  messages: [
                    {
                      ...message,
                      type: 'location',
                      from: '+525512345678',
                      from_user_id: 'MX.fixture',
                      location: {
                        latitude: 19.4,
                        longitude: -99.1,
                        name: 'Test Place',
                        url: 'https://example.test/location',
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    await service.accept(key, body, sign(body), now);
    const [{ normalizedWebhook }] = persist.mock.calls[0];
    expect(normalizedWebhook).toMatchObject({
      messageType: 'LOCATION',
      externalAddressNormalized: '+525512345678',
      waId: '5215512345678',
      providerMetadata: {
        location: { latitude: '19.4', longitude: '-99.1', name: 'Test Place' },
      },
    });
    expect(JSON.stringify(normalizedWebhook)).not.toContain(
      'https://example.test',
    );
  });

  it('checks the application snapshot again inside the receipt transaction', async () => {
    const { service, persist } = build();
    const body = envelope([
      { wabaId: '201', phone: '301', messages: [message] },
    ]);
    await service.accept(key, body, sign(body), now);
    await expect(
      persist.mock.calls[0][0].revalidateTransport({
        query: jest.fn().mockResolvedValue([{ revision: '2' }]),
      }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
