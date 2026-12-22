import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';

import {
  leadCaptureMetaId,
  leadCaptureMetaKey,
  leadCaptureMetaValues,
  type LeadCaptureMetaValues,
} from './lead-capture-input';

const metaSeconds = z.coerce.number().int().min(1).max(253402300799);
const bearer = z.string().min(8).max(4096);
const leadCaptureScopes = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'ads_management',
  'pages_manage_ads',
  'leads_retrieval',
] as const;
const metaPermission = z.object({
  permission: z.string(),
  status: z.string(),
});
const pageScopes = leadCaptureScopes.filter(
  (scope) => scope !== 'ads_management',
);
const debugBatch = z
  .array(
    z.object({
      code: z.number().int(),
      body: z.string().max(1_000_000),
    }),
  )
  .length(1);
const debugToken = z.object({
  data: z.object({
    app_id: leadCaptureMetaId,
    is_valid: z.boolean(),
    granular_scopes: z
      .array(
        z.object({
          scope: z.string(),
          target_ids: z.array(leadCaptureMetaId).max(2000).optional(),
        }),
      )
      .max(100),
  }),
});
const metaPage = z.object({
  id: leadCaptureMetaId,
  name: z.string().max(250),
  access_token: bearer,
});
const metaForm = z.object({
  id: leadCaptureMetaId,
  name: z.string().max(250),
  status: z.string(),
  questions: z
    .array(
      z.object({
        key: z.string().min(1).max(250),
        label: z.string().max(500),
        type: z.string(),
      }),
    )
    .max(200),
});
export const leadCaptureAnswers = z
  .array(
    z.object({
      name: z.string().max(250),
      values: z.array(z.string().max(2000)).max(25),
    }),
  )
  .max(250);

// Meta can include an inbox_url marker without values in a form preview.
// It is provider metadata; keep the validation of actual answers strict.
const graphLeadAnswers = z
  .array(
    z.union([
      leadCaptureAnswers.element,
      z.object({ name: z.literal('inbox_url') }).strict(),
    ]),
  )
  .max(250)
  .transform((answers) => answers.filter((answer) => 'values' in answer));

const graphTimestamp = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d{4}$/));

const validSourceTime = (value: unknown) => {
  const parsed = graphTimestamp.safeParse(value);
  return parsed.success && Number.isFinite(Date.parse(parsed.data))
    ? parsed.data
    : null;
};

const graphLead = z.object({
  id: leadCaptureMetaId,
  form_id: leadCaptureMetaId,
  created_time: z.unknown().optional().transform(validSourceTime),
  field_data: graphLeadAnswers,
  ad_id: leadCaptureMetaId.nullish(),
  ad_name: z.string().max(1024).nullish(),
  adset_id: leadCaptureMetaId.nullish(),
  adset_name: z.string().max(1024).nullish(),
  campaign_id: leadCaptureMetaId.nullish(),
  campaign_name: z.string().max(1024).nullish(),
  platform: z.string().max(80).nullish(),
  is_organic: z.boolean().nullish(),
});
const batch = z.object({
  object: z.literal('page'),
  entry: z
    .array(
      z.object({
        id: leadCaptureMetaId,
        changes: z
          .array(z.object({ field: z.string(), value: z.unknown() }))
          .max(1000),
      }),
    )
    .max(1000),
});
const leadgen = z.object({
  page_id: leadCaptureMetaId,
  form_id: leadCaptureMetaId,
  leadgen_id: leadCaptureMetaId,
  created_time: metaSeconds,
  ad_id: leadCaptureMetaId.nullish(),
  adgroup_id: leadCaptureMetaId.nullish(),
  adset_id: leadCaptureMetaId.nullish(),
  campaign_id: leadCaptureMetaId.nullish(),
});
const paging = z
  .object({
    next: z.string().optional(),
    cursors: z.object({ after: z.string().max(2000).optional() }).optional(),
  })
  .optional();

export type LeadCaptureNotice = {
  pageId: string;
  formId: string;
  leadgenId: string;
  submittedAt: string;
  attribution?: {
    adId?: string;
    adGroupId?: string;
    adSetId?: string;
    campaignId?: string;
  };
};
export type LeadCaptureAnswers = z.infer<typeof leadCaptureAnswers>;

export const graphLeadCaptureAttribution = (
  lead: z.infer<typeof graphLead>,
) => ({
  adId: lead.ad_id ?? null,
  adName: lead.ad_name ?? null,
  adSetId: lead.adset_id ?? null,
  adSetName: lead.adset_name ?? null,
  campaignId: lead.campaign_id ?? null,
  campaignName: lead.campaign_name ?? null,
  platform: lead.platform ?? null,
  organic: lead.is_organic ?? null,
});

export type LeadCaptureGraphAttribution = ReturnType<
  typeof graphLeadCaptureAttribution
>;

export const leadCaptureMappingMetadata = (
  leadId: string,
  original: object,
  graph: object,
  admittedSourceTime?: string,
): LeadCaptureMetaValues => {
  const available = (snapshot: object) =>
    leadCaptureMetaValues.parse(
      Object.fromEntries(
        Object.entries(snapshot).filter(
          ([key, value]) =>
            leadCaptureMetaKey.safeParse(key).success &&
            value != null &&
            (typeof value !== 'string' || value.trim().length > 0),
        ),
      ),
    );
  const originalValues = available(original);
  const graphValues = available(graph);
  const submittedAt = leadCaptureSourceTime(graph, admittedSourceTime);

  return {
    ...originalValues,
    ...graphValues,
    leadId,
    ...(submittedAt
      ? { createdTime: new Date(submittedAt).toISOString() }
      : {}),
  };
};

export const leadCaptureSourceTime = (
  graph: object,
  admittedSourceTime?: string,
) =>
  validSourceTime((graph as { submittedAt?: unknown }).submittedAt) ??
  validSourceTime(admittedSourceTime);

export const attributionConflicts = (
  original: object,
  graph: LeadCaptureGraphAttribution,
) =>
  (['adId', 'adSetId', 'campaignId'] as const).some((key) => {
    const previous = (original as Partial<Record<typeof key, unknown>>)[key];
    return (
      typeof previous === 'string' &&
      graph[key] !== null &&
      previous !== graph[key]
    );
  });

export class LeadCaptureMetaError extends Error {
  constructor(
    readonly reason:
      | 'META_RECONNECT'
      | 'META_PERMISSIONS_REQUIRED'
      | 'META_NO_AUTHORIZED_PAGES'
      | 'META_UNAVAILABLE'
      | 'META_RESPONSE_INVALID'
      | 'META_LEAD_UNAVAILABLE'
      | 'META_CURSOR_INVALID',
  ) {
    super(reason);
  }
}

// Quoting JSON number tokens before decoding preserves Meta's numeric identifiers losslessly.
export const parseLeadCaptureNotifications = (
  body: Buffer,
): LeadCaptureNotice[] => {
  const json = body.toString('utf8');
  JSON.parse(json);
  const parsed = batch.parse(
    JSON.parse(
      json.replace(
        /"(?:\\[\s\S]|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
        (token) => (/^\d+$/.test(token) ? `"${token}"` : token),
      ),
    ),
  );
  return parsed.entry.flatMap((entry) =>
    entry.changes.flatMap(({ field, value }) => {
      if (field !== 'leadgen') return [];
      const event = leadgen.parse(value);

      if (entry.id !== event.page_id) throw new Error('META_PAGE_MISMATCH');

      const attribution = {
        adId: event.ad_id ?? undefined,
        adGroupId: event.adgroup_id ?? undefined,
        adSetId: event.adset_id ?? undefined,
        campaignId: event.campaign_id ?? undefined,
      };

      return [
        {
          pageId: entry.id,
          formId: event.form_id,
          leadgenId: event.leadgen_id,
          submittedAt: new Date(event.created_time * 1000).toISOString(),
          ...(Object.values(attribution).some(Boolean) ? { attribution } : {}),
        },
      ];
    }),
  );
};

export const equalLeadCaptureSecrets = (left: string, right: string) => {
  const first = Buffer.from(left);
  const second = Buffer.from(right);
  return first.length === second.length && timingSafeEqual(first, second);
};

export const verifyLeadCaptureSignature = (
  body: Buffer,
  signature: string,
  secret: string,
) =>
  /^sha256=[0-9a-f]{64}$/.test(signature) &&
  equalLeadCaptureSecrets(
    signature,
    `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
  );

const settings = () => {
  const appId = process.env.INCONNECT_LEAD_CAPTURE_META_APP_ID;
  const appSecret = process.env.INCONNECT_LEAD_CAPTURE_META_APP_SECRET;
  const redirectUri = process.env.INCONNECT_LEAD_CAPTURE_META_REDIRECT_URI;
  const version = process.env.INCONNECT_LEAD_CAPTURE_META_GRAPH_VERSION;

  if (
    !appId ||
    !leadCaptureMetaId.safeParse(appId).success ||
    !appSecret ||
    !redirectUri ||
    !/^https:\/\//.test(redirectUri) ||
    !version ||
    !/^v\d{1,2}\.0$/.test(version)
  ) {
    throw new ServiceUnavailableException(
      'LEAD_CAPTURE_META_CONFIGURATION_REQUIRED',
    );
  }

  return { appId, appSecret, redirectUri, version };
};

const storageKey = () => {
  const key = process.env.INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY;
  if (!key || !/^[0-9a-f]{64}$/i.test(key))
    throw new ServiceUnavailableException('LEAD_CAPTURE_KEY_REQUIRED');
  return Buffer.from(key, 'hex');
};

@Injectable()
export class LeadCaptureMeta {
  secret() {
    return settings().appSecret;
  }

  seal(value: string, associatedData: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', storageKey(), iv);
    cipher.setAAD(Buffer.from(associatedData));
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
      'base64url',
    );
  }

  open(value: string, associatedData: string) {
    const input = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      storageKey(),
      input.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(associatedData));
    decipher.setAuthTag(input.subarray(12, 28));
    return Buffer.concat([
      decipher.update(input.subarray(28)),
      decipher.final(),
    ]).toString('utf8');
  }

  authorize(state: string) {
    const { appId, redirectUri, version } = settings();
    const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
    url.search = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
      scope: leadCaptureScopes.join(','),
      auth_type: 'rerequest',
      display: 'popup',
    }).toString();
    return url.href;
  }

  async account(code: string) {
    const { appId, appSecret, redirectUri } = settings();
    const tokenSchema = z.object({ access_token: bearer });
    const short = await this.graph('oauth/access_token', tokenSchema, {
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    });
    const long = await this.graph('oauth/access_token', tokenSchema, {
      client_id: appId,
      client_secret: appSecret,
      grant_type: 'fb_exchange_token',
      fb_exchange_token: short.access_token,
    });
    const account = await this.graph(
      'me',
      z.object({ id: leadCaptureMetaId, name: z.string().max(250) }),
      { fields: 'id,name' },
      long.access_token,
    );
    return {
      accountId: account.id,
      name: account.name,
      token: long.access_token,
    };
  }

  async pages(token: string) {
    const permissions = await this.list(
      'me/permissions',
      metaPermission,
      'permission,status',
      token,
    );
    const granted = new Set(
      permissions
        .filter(({ status }) => status === 'granted')
        .map(({ permission }) => permission),
    );
    if (leadCaptureScopes.some((scope) => !granted.has(scope))) {
      throw new LeadCaptureMetaError('META_PERMISSIONS_REQUIRED');
    }

    const pages = await this.list(
      'me/accounts',
      metaPage,
      'id,name,access_token',
      token,
    );
    if (pages.length) return pages;

    // Business Login can grant granular Page targets while /me/accounts stays empty.
    // The provider's grant, not a caller-supplied Page ID, bounds direct Page discovery.
    const targets = await this.authorizedPageTargets(token);
    for (let offset = 0; offset < targets.length; offset += 10) {
      const resolved = await Promise.all(
        targets.slice(offset, offset + 10).map(async (id) => {
          const page = await this.graph(
            id,
            metaPage,
            { fields: 'id,name,access_token' },
            token,
          );
          if (page.id !== id)
            throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
          return page;
        }),
      );
      pages.push(...resolved);
    }
    if (!pages.length) {
      throw new LeadCaptureMetaError('META_NO_AUTHORIZED_PAGES');
    }
    return pages;
  }

  private async authorizedPageTargets(token: string) {
    const { appId, appSecret, version } = settings();
    const appToken = `${appId}|${appSecret}`;
    try {
      // Batch transport keeps both credentials in the HTTPS body. The sole
      // logical operation is Meta's read-only debug_token endpoint.
      const response = await fetch(`https://graph.facebook.com/${version}/`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({
          access_token: appToken,
          appsecret_proof: createHmac('sha256', appSecret)
            .update(appToken)
            .digest('hex'),
          include_headers: 'false',
          batch: JSON.stringify([
            {
              method: 'GET',
              relative_url: `debug_token?${new URLSearchParams({ input_token: token })}`,
            },
          ]),
        }),
      });
      if (!response.ok) throw new LeadCaptureMetaError('META_UNAVAILABLE');
      const batch = debugBatch.safeParse(await response.json());
      if (!batch.success)
        throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
      const [result] = batch.data;
      if (result.code !== 200) throw new LeadCaptureMetaError('META_RECONNECT');

      // Graph may emit numeric identifiers. Preserve every digit before parsing.
      const raw = result.body;
      JSON.parse(raw);
      const parsed = debugToken.safeParse(
        JSON.parse(
          raw.replace(
            /"(?:\\[\s\S]|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
            (value) => (/^\d+$/.test(value) ? `"${value}"` : value),
          ),
        ),
      );
      if (!parsed.success)
        throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
      const grant = parsed.data.data;
      if (!grant.is_valid || grant.app_id !== appId)
        throw new LeadCaptureMetaError('META_RECONNECT');

      const sets: Set<string>[] = [];
      for (const scope of pageScopes) {
        const rows = grant.granular_scopes.filter((row) => row.scope === scope);
        if (rows.length !== 1)
          throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
        if (rows[0].target_ids !== undefined)
          sets.push(new Set(rows[0].target_ids));
      }
      const [first, ...remaining] = sets;
      return first
        ? [...first].filter((id) => remaining.every((set) => set.has(id)))
        : [];
    } catch (error) {
      if (error instanceof LeadCaptureMetaError) throw error;
      throw new LeadCaptureMetaError('META_UNAVAILABLE');
    }
  }

  forms(pageId: string, token: string) {
    return this.list(
      `${pageId}/leadgen_forms`,
      metaForm,
      'id,name,status,questions',
      token,
    );
  }

  subscribe(pageId: string, token: string) {
    return this.graph(
      `${pageId}/subscribed_apps`,
      z.object({ success: z.literal(true) }),
      { subscribed_fields: 'leadgen' },
      token,
      'POST',
    );
  }

  lead(id: string, token: string) {
    return this.leadWithAttribution(id, token);
  }

  private async leadWithAttribution(id: string, token: string) {
    const fields = 'id,form_id,created_time,field_data';
    try {
      const lead = await this.graph(
        id,
        graphLead,
        {
          fields: `${fields},ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,is_organic,platform`,
        },
        token,
        'GET',
        true,
      );
      return { ...lead, attributionStatus: 'GRAPH_RETURNED' as const };
    } catch (error) {
      if (
        !(error instanceof LeadCaptureMetaError) ||
        !['META_RECONNECT', 'META_LEAD_UNAVAILABLE'].includes(error.reason)
      )
        throw error;
    }
    const lead = await this.graph(
      id,
      graphLead,
      { fields },
      token,
      'GET',
      true,
    );
    return { ...lead, attributionStatus: 'AD_FIELDS_UNAVAILABLE' as const };
  }

  async recover(
    formId: string,
    lowerEpoch: string,
    upperEpoch: string,
    token: string,
    cursor?: string,
  ) {
    const response = await this.graph(
      `${formId}/leads`,
      z.object({
        data: z
          .array(
            z.object({
              id: leadCaptureMetaId,
              form_id: leadCaptureMetaId,
              created_time: graphTimestamp.refine((value) =>
                Number.isFinite(Date.parse(value)),
              ),
            }),
          )
          .max(100),
        paging,
      }),
      {
        fields: 'id,form_id,created_time',
        limit: '100',
        filtering: JSON.stringify([
          {
            field: 'time_created',
            operator: 'GREATER_THAN_OR_EQUAL',
            value: Number(lowerEpoch),
          },
          {
            field: 'time_created',
            operator: 'LESS_THAN',
            value: Number(upperEpoch),
          },
        ]),
        ...(cursor ? { after: cursor } : {}),
      },
      token,
    );
    return { rows: response.data, after: this.next(response.paging) };
  }

  private next(value: z.infer<typeof paging>) {
    if (!value?.next) return undefined;
    if (!value.cursors?.after)
      throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
    return value.cursors.after;
  }

  private async list<T>(
    path: string,
    item: z.ZodType<T>,
    fields: string,
    token: string,
  ) {
    const results: T[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;

    do {
      const result = await this.graph(
        path,
        z.object({ data: z.array(item).max(100), paging }),
        {
          fields,
          limit: '100',
          ...(cursor ? { after: cursor } : {}),
        },
        token,
      );
      results.push(...result.data);
      cursor = this.next(result.paging);
      if (cursor && (seen.size >= 20 || seen.has(cursor)))
        throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
      if (cursor) seen.add(cursor);
    } while (cursor);

    return results;
  }

  private async graph<T>(
    path: string,
    schema: z.ZodType<T>,
    parameters: Record<string, string>,
    token?: string,
    method = 'GET',
    singleLead = false,
  ): Promise<T> {
    const { version, appSecret } = settings();
    const url = new URL(`https://graph.facebook.com/${version}/${path}`);
    const query = new URLSearchParams(parameters);
    if (token)
      query.set(
        'appsecret_proof',
        createHmac('sha256', appSecret).update(token).digest('hex'),
      );
    if (method === 'GET') url.search = query.toString();

    try {
      const response = await fetch(url, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: method === 'POST' ? query : undefined,
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const parsed = z
          .object({
            error: z.object({
              code: z.number(),
              is_transient: z.boolean().optional(),
            }),
          })
          .safeParse(payload);
        const code = parsed.success ? parsed.data.error.code : undefined;

        if (
          code === 190 ||
          code === 10 ||
          code === 200 ||
          response.status === 401
        )
          throw new LeadCaptureMetaError('META_RECONNECT');
        if (singleLead && (code === 100 || response.status === 404))
          throw new LeadCaptureMetaError('META_LEAD_UNAVAILABLE');
        if (code === 100 && parameters.after)
          throw new LeadCaptureMetaError('META_CURSOR_INVALID');
        throw new LeadCaptureMetaError('META_UNAVAILABLE');
      }

      const parsed = schema.safeParse(payload);
      if (!parsed.success)
        throw new LeadCaptureMetaError('META_RESPONSE_INVALID');
      return parsed.data;
    } catch (error) {
      if (error instanceof LeadCaptureMetaError) throw error;
      throw new LeadCaptureMetaError('META_UNAVAILABLE');
    }
  }
}
