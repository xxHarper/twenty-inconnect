import { createHmac } from 'node:crypto';

import { FieldMetadataType } from 'twenty-shared/types';
import { type DataSource } from 'typeorm';

import { leadCaptureFormConfiguration } from './lead-capture-input';
import {
  buildLeadCaptureInitialIntake,
  decideLeadCaptureIdentity,
  mapLeadCaptureAnswers,
  normalizeLeadCaptureEmail,
} from './lead-capture-mapping';
import {
  LeadCaptureMeta,
  parseLeadCaptureNotifications,
  verifyLeadCaptureSignature,
} from './lead-capture-meta';
import { LeadCaptureStore } from './lead-capture-store';

const fieldId = '00000000-0000-4000-8000-000000000001';
const memberId = '00000000-0000-4000-8000-000000000002';
const workspaceId = '00000000-0000-4000-8000-000000000003';
const config = {
  identityQuestion: 'phone',
  unit: 'EDENRED',
  assignee: { kind: 'FIXED' as const, memberId },
  mappings: [],
};
const select = {
  id: fieldId,
  name: 'source',
  label: 'Source',
  type: FieldMetadataType.SELECT,
  options: [{ value: 'META', label: 'Meta' }],
};

const raw = Buffer.from(
  '{"object":"page","entry":[{"id":12345678901234567890,"changes":[{"field":"leadgen","value":{"page_id":12345678901234567890,"form_id":987654321987654321,"leadgen_id":998877665544332211,"created_time":1760000000}}]}]}',
);

describe('Lead Capture source behavior', () => {
  it('authenticates the exact bytes and retains all Meta ID digits', () => {
    const secret = 'synthetic-app-secret';
    const signature = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
    expect(verifyLeadCaptureSignature(raw, signature, secret)).toBe(true);
    expect(
      verifyLeadCaptureSignature(
        Buffer.concat([raw, Buffer.from(' ')]),
        signature,
        secret,
      ),
    ).toBe(false);
    expect(verifyLeadCaptureSignature(raw, 'sha256=00', secret)).toBe(false);
    expect(parseLeadCaptureNotifications(raw)).toEqual([
      {
        pageId: '12345678901234567890',
        formId: '987654321987654321',
        leadgenId: '998877665544332211',
        submittedAt: '2025-10-09T08:53:20.000Z',
      },
    ]);
  });

  it('rejects conflicting page identity and ignores unrelated signed fields', () => {
    expect(() =>
      parseLeadCaptureNotifications(
        Buffer.from(
          raw
            .toString()
            .replace('"page_id":12345678901234567890', '"page_id":14'),
        ),
      ),
    ).toThrow('META_PAGE_MISMATCH');
    expect(
      parseLeadCaptureNotifications(
        Buffer.from(
          raw.toString().replace('"field":"leadgen"', '"field":"feed"'),
        ),
      ),
    ).toEqual([]);
  });

  it('binds encrypted credentials to the workspace and provider resource', () => {
    const previous = process.env.INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY;
    process.env.INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY = 'ad'.repeat(32);
    try {
      const meta = new LeadCaptureMeta();
      const scope = `${workspaceId}:page:99`;
      const secret = 'synthetic-page-token';
      const encrypted = meta.seal(secret, scope);
      expect(encrypted).not.toContain(secret);
      expect(meta.open(encrypted, scope)).toBe(secret);
      expect(() => meta.open(encrypted, `${workspaceId}:page:100`)).toThrow();
    } finally {
      if (previous === undefined)
        delete process.env.INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY;
      else process.env.INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY = previous;
    }
  });

  it('normalizes Mexican identity and applies a typed fallback only to absent answers', () => {
    const definitions = new Map([[fieldId, select]]);
    const draft = leadCaptureFormConfiguration.parse({
      ...config,
      mappings: [{ question: 'source', fieldId, fallback: 'META' }],
    });
    const reply = { name: 'phone', values: ['+5215512345678'] };
    expect(mapLeadCaptureAnswers(draft, [reply], definitions)).toEqual({
      phone: '+525512345678',
      payload: { source: 'META' },
    });
    expect(() =>
      mapLeadCaptureAnswers(
        draft,
        [reply, { name: 'source', values: ['INVALID_OPTION'] }],
        definitions,
      ),
    ).toThrow('INVALID_FIELD_VALUE');
    expect(() =>
      mapLeadCaptureAnswers(draft, [reply, reply], definitions),
    ).toThrow('AMBIGUOUS_ANSWERS');
    expect(
      mapLeadCaptureAnswers(
        draft,
        [{ name: 'phone', values: ['+12025550123'] }],
        definitions,
      ).phone,
    ).toBe('+12025550123');
    expect(() =>
      mapLeadCaptureAnswers(
        draft,
        [{ name: 'phone', values: ['123'] }],
        definitions,
      ),
    ).toThrow('INVALID_PHONE_IDENTITY');
    expect(() => mapLeadCaptureAnswers(draft, [reply], new Map())).toThrow(
      'MAPPING_FIELD_UNAVAILABLE',
    );
  });

  it('normalizes only exact email addresses without provider-specific aliases', () => {
    expect(normalizeLeadCaptureEmail('  A.Example+tag@Example.com ')).toBe(
      'a.example+tag@example.com',
    );
    expect(normalizeLeadCaptureEmail('aexample@example.com')).not.toBe(
      'a.example+tag@example.com',
    );
    expect(normalizeLeadCaptureEmail('a example@example.com')).toBeNull();
    expect(normalizeLeadCaptureEmail('')).toBeNull();
    const email = { ...select, type: FieldMetadataType.EMAILS, name: 'email' };
    const draft = leadCaptureFormConfiguration.parse({
      ...config,
      mappings: [{ question: 'email', fieldId }],
    });
    const phone = { name: 'phone', values: ['5512345678'] };
    expect(
      mapLeadCaptureAnswers(
        draft,
        [phone, { name: 'email', values: ['INVALID'] }],
        new Map([[fieldId, email]]),
      ),
    ).toEqual({ phone: '+525512345678', payload: {} });
    expect(
      mapLeadCaptureAnswers(
        draft,
        [phone, { name: 'email', values: [' A@Example.com '] }],
        new Map([[fieldId, email]]),
      ).payload,
    ).toEqual({
      email: { primaryEmail: 'a@example.com', additionalEmails: [] },
    });
  });

  it('keeps an email-only correlation for review and does not choose between different records', () => {
    const emailMatch = {
      id: 'email-target',
      live: true,
      unit: 'NORMAL',
      phoneMatches: false,
    };
    const phoneMatch = {
      id: 'phone-target',
      live: true,
      unit: 'NORMAL',
      phoneMatches: true,
    };
    expect(() => decideLeadCaptureIdentity([emailMatch], 'NORMAL')).toThrow(
      'EMAIL_MATCH_REQUIRES_REENTRY_UPDATE',
    );
    expect(() =>
      decideLeadCaptureIdentity([emailMatch, phoneMatch], 'NORMAL'),
    ).toThrow('AMBIGUOUS_IDENTITY');
    expect(() =>
      decideLeadCaptureIdentity([{ ...emailMatch, live: false }], 'NORMAL'),
    ).toThrow('DELETED_IDENTITY');
    expect(decideLeadCaptureIdentity([phoneMatch], 'NORMAL')).toBe(
      'phone-target',
    );
  });

  it('builds initial intake values from authoritative time or durable reception', () => {
    const fields = {
      date: { ...select, type: FieldMetadataType.DATE_TIME, name: 'date' },
      type: { ...select, name: 'intakeType' },
      count: { ...select, type: FieldMetadataType.NUMBER, name: 'counter' },
      newOptionValue: 'configured-new',
    };
    expect(
      buildLeadCaptureInitialIntake(
        fields,
        '2026-12-20T23:55:00-06:00',
        '2026-12-21T12:00:00Z',
      ),
    ).toEqual({
      timestampSource: 'SUBMITTED_AT',
      data: {
        date: '2026-12-21T05:55:00.000Z',
        intakeType: 'configured-new',
        counter: 0,
      },
    });
    expect(
      buildLeadCaptureInitialIntake(fields, undefined, '2026-12-21T12:00:00Z'),
    ).toEqual({
      timestampSource: 'RECEIVED_AT',
      data: {
        date: '2026-12-21T12:00:00.000Z',
        intakeType: 'configured-new',
        counter: 0,
      },
    });
    expect(() =>
      buildLeadCaptureInitialIntake(fields, undefined, undefined),
    ).toThrow('INTAKE_TIMESTAMP_UNAVAILABLE');
  });

  it('persists intake timestamp provenance in the committed result audit', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'receipt' }])
      .mockResolvedValue([]);
    const store = new LeadCaptureStore({} as DataSource);
    const claim = {
      id: 'receipt',
      workspaceId,
      formConfigId: 'form',
      formId: '42',
      pageId: '99',
      credential: '',
      generation: 'generation',
      lease: 'current',
      leadgenId: '123',
      attempts: 1,
    };
    await expect(
      store.complete({ query }, claim, 'CREATED', undefined, {
        recordId: 'lead',
        objectMetadataId: 'object',
        intakeTimestampSource: 'RECEIVED_AT',
      }),
    ).resolves.toBe(true);
    expect(query.mock.calls[1][1][4]).toEqual({
      reason: undefined,
      attempt: 1,
      intakeTimestampSource: 'RECEIVED_AT',
    });
  });

  it('uses the one matching identity only when the commercial unit agrees', () => {
    const existing = {
      id: 'existing',
      unit: 'NORMAL',
      live: true,
      phoneMatches: true,
    };
    expect(decideLeadCaptureIdentity([], 'EDENRED')).toBeNull();
    expect(decideLeadCaptureIdentity([existing], 'NORMAL')).toBe('existing');
    expect(() => decideLeadCaptureIdentity([existing], 'EDENRED')).toThrow(
      'BUSINESS_UNIT_CONFLICT',
    );
    expect(() =>
      decideLeadCaptureIdentity([{ ...existing, unit: null }], 'NORMAL'),
    ).toThrow('BUSINESS_UNIT_CONFLICT');
    expect(() =>
      decideLeadCaptureIdentity([{ ...existing, live: false }], 'NORMAL'),
    ).toThrow('DELETED_IDENTITY');
    expect(() =>
      decideLeadCaptureIdentity(
        [existing, { ...existing, id: 'other' }],
        'NORMAL',
      ),
    ).toThrow('AMBIGUOUS_IDENTITY');
  });

  it('requests an atomic receipt upsert and audits the original and replay separately', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([
        { id: 'receipt', workspaceId, duplicates: '0', revision: '1' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'receipt', workspaceId, duplicates: '1', revision: '1' },
      ])
      .mockResolvedValueOnce([]);
    const dataSource = {
      transaction: (
        work: (manager: { query: typeof query }) => Promise<void>,
      ) => work({ query }),
    } as unknown as DataSource;
    const store = new LeadCaptureStore(dataSource);
    await store.accept(parseLeadCaptureNotifications(raw));
    await store.accept(parseLeadCaptureNotifications(raw));
    expect(query.mock.calls[0][0]).toContain(
      'ON CONFLICT ("workspaceId", "leadgenId")',
    );
    expect(query.mock.calls[0][1][2]).toBe('998877665544332211');
    expect(query.mock.calls[1][1]).toEqual([
      workspaceId,
      'receipt',
      null,
      'RECEIVED',
      { source: 'WEBHOOK', revision: '1' },
    ]);
    expect(query.mock.calls[3][1]).toEqual([
      workspaceId,
      'receipt',
      null,
      'DUPLICATE',
      { source: 'WEBHOOK', revision: '1' },
    ]);
  });

  it('does not append an outbox or audit result after a lease is lost', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const manager = { query } as unknown as DataSource['manager'];
    const store = new LeadCaptureStore({} as DataSource);
    const claim = {
      id: 'receipt',
      workspaceId,
      formConfigId: 'form',
      formId: '42',
      pageId: '99',
      credential: '',
      generation: 'generation',
      lease: 'stale',
      leadgenId: '123',
      attempts: 1,
    };
    await expect(
      store.complete(manager, claim, 'CREATED', undefined, {
        recordId: 'lead',
        objectMetadataId: 'object',
      }),
    ).resolves.toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('lease=$3');
  });

  it('writes the terminal result, audit and outbox through the supplied manager', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'receipt' }])
      .mockResolvedValue([]);
    const manager = { query } as unknown as DataSource['manager'];
    const store = new LeadCaptureStore({} as DataSource);
    const claim = {
      id: 'receipt',
      workspaceId,
      formConfigId: 'form',
      formId: '42',
      pageId: '99',
      credential: '',
      generation: 'generation',
      lease: 'current',
      leadgenId: '123',
      attempts: 1,
    };
    await expect(
      store.complete(manager, claim, 'REENTRY', undefined, {
        recordId: 'lead',
        objectMetadataId: 'object',
      }),
    ).resolves.toBe(true);
    expect(query.mock.calls[0][1]).toEqual([
      workspaceId,
      'receipt',
      'current',
      'REENTRY',
      null,
      'lead',
      'object',
    ]);
    expect(query.mock.calls[1][1]).toEqual([
      workspaceId,
      'receipt',
      null,
      'REENTRY',
      { reason: undefined, attempt: 1 },
    ]);
    expect(query.mock.calls[2][0]).toContain('inconnectLeadCaptureOutbox');
    expect(query.mock.calls[2][1]).toEqual([workspaceId, 'receipt', 'REENTRY']);
  });

  it('rebuilds Graph requests with bounded dates and the persisted cursor only', async () => {
    const environment = jest.replaceProperty(process, 'env', {
      ...process.env,
      INCONNECT_LEAD_CAPTURE_META_APP_ID: '123',
      INCONNECT_LEAD_CAPTURE_META_APP_SECRET: 'synthetic-secret',
      INCONNECT_LEAD_CAPTURE_META_REDIRECT_URI:
        'https://capture.example.invalid/callback',
      INCONNECT_LEAD_CAPTURE_META_GRAPH_VERSION: 'v27.0',
    });
    const provider = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: '444', form_id: '42', created_time: '2025-10-09T08:53:20Z' },
          ],
          paging: {
            next: 'https://ignored.example.invalid/provider-url',
            cursors: { after: 'next-cursor' },
          },
        }),
      ),
    );
    try {
      const meta = new LeadCaptureMeta();
      await expect(
        meta.recover(
          '42',
          '1759999900',
          '1760000100',
          'page-token',
          'saved-cursor',
        ),
      ).resolves.toMatchObject({ after: 'next-cursor' });
      const [request, options] = provider.mock.calls[0];
      const url = new URL(String(request));
      expect(url.origin).toBe('https://graph.facebook.com');
      expect(url.pathname).toBe('/v27.0/42/leads');
      expect(url.searchParams.get('after')).toBe('saved-cursor');
      expect(JSON.parse(url.searchParams.get('filtering') ?? '[]')).toEqual([
        {
          field: 'time_created',
          operator: 'GREATER_THAN_OR_EQUAL',
          value: 1759999900,
        },
        { field: 'time_created', operator: 'LESS_THAN', value: 1760000100 },
      ]);
      expect(options?.headers).toEqual({ Authorization: 'Bearer page-token' });
    } finally {
      provider.mockRestore();
      environment.restore();
    }
  });

  it('accepts the value-less Meta inbox marker without losing form answers or attribution', async () => {
    const environment = jest.replaceProperty(process, 'env', {
      ...process.env,
      INCONNECT_LEAD_CAPTURE_META_APP_ID: '123',
      INCONNECT_LEAD_CAPTURE_META_APP_SECRET: 'synthetic-secret',
      INCONNECT_LEAD_CAPTURE_META_REDIRECT_URI:
        'https://capture.example.invalid/callback',
      INCONNECT_LEAD_CAPTURE_META_GRAPH_VERSION: 'v27.0',
    });
    const answers = [
      { name: 'full_name', values: ['Test Lead'] },
      { name: 'phone_number', values: ['+12025550147'] },
      { name: 'email', values: ['test@example.invalid'] },
      { name: '¿cuál_es_tu_giro?', values: ['Abarrotes'] },
    ];
    const base = {
      id: '444',
      form_id: '42',
      created_time: '2026-12-22T18:39:04+0000',
      is_organic: true,
    };
    const provider = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ...base,
          field_data: [...answers, { name: 'inbox_url' }],
        }),
      ),
    );
    try {
      const meta = new LeadCaptureMeta();
      await expect(meta.lead('444', 'page-token')).resolves.toMatchObject({
        ...base,
        field_data: answers,
        attributionStatus: 'GRAPH_RETURNED',
      });
      expect(provider).toHaveBeenCalledTimes(1);

      for (const malformed of [
        { name: 'email' },
        { name: 'inbox_url', values: [42] },
      ]) {
        provider.mockResolvedValueOnce(
          new Response(JSON.stringify({ ...base, field_data: [malformed] })),
        );
        await expect(meta.lead('444', 'page-token')).rejects.toThrow(
          'META_RESPONSE_INVALID',
        );
      }
    } finally {
      provider.mockRestore();
      environment.restore();
    }
  });
});
