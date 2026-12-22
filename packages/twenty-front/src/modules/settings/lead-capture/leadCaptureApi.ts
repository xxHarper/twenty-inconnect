import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { getTokenPair } from '@/apollo/utils/getTokenPair';
import { z } from 'zod';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

const option = z.object({ label: z.string(), value: z.string() });
const named = z.object({ id: z.string(), name: z.string() });
const value = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
]);
const assignment = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FIXED'), memberId: z.string() }),
  z.object({ kind: z.literal('ROUND_ROBIN'), teamId: z.string() }),
]);
const metaKey = z.enum([
  'campaignId',
  'campaignName',
  'adSetId',
  'adSetName',
  'adId',
  'adName',
  'formId',
  'formName',
  'pageId',
  'pageName',
  'leadId',
  'createdTime',
  'platform',
  'organic',
]);
const mapping = z.object({
  fieldId: z.string(),
  question: z.string().optional(),
  meta: metaKey.optional(),
  fixed: value.optional(),
  fallback: value.optional(),
});
const configuration = z.object({
  identityQuestion: z.string(),
  unit: z.string(),
  assignee: assignment,
  mappings: z.array(mapping),
});
const savedForm = z.object({
  id: z.string(),
  pageId: z.string(),
  formId: z.string(),
  name: z.string(),
  active: z.boolean(),
  revision: z.string(),
  scanThrough: z.string().nullable(),
  scanError: z.string().nullable(),
  configuration,
});
const field = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
  options: z.array(option),
});
const settings = z.object({
  accounts: z.array(z.object({ accountId: z.string(), name: z.string() })),
  pages: z.array(
    z.object({
      accountId: z.string(),
      pageId: z.string(),
      name: z.string(),
      status: z.enum(['CONNECTED', 'SUBSCRIBED', 'RECONNECT_REQUIRED']),
    }),
  ),
  forms: z.array(savedForm),
  teams: z.array(named),
  members: z.array(named),
  fields: z.array(field),
  unit: field.omit({ id: true }),
  historicalEnabled: z.boolean(),
  historicalRuns: z.array(
    z.object({
      id: z.string(),
      formConfigId: z.string(),
      startAt: z.string(),
      endAt: z.string(),
      completedAt: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
});
const metaForm = named.extend({
  status: z.string(),
  questions: z.array(
    z.object({ key: z.string(), label: z.string(), type: z.string() }),
  ),
});
const row = z.object({
  id: z.string(),
  leadgenId: z.string(),
  status: z.string(),
  reason: z.string().nullable(),
  source: z.string(),
  attempts: z.number(),
  duplicates: z.string(),
  revision: z.string(),
  submittedAt: z.string(),
  nextAttemptAt: z.string(),
  receivedAt: z.string(),
  completedAt: z.string().nullable(),
  name: z.string(),
  pageId: z.string(),
  formConfigId: z.string(),
});
const events = z.array(
  z.object({
    event: z.string(),
    detail: z.object({
      reason: z.string().nullable().optional(),
      attempt: z.number().optional(),
    }),
    createdAt: z.string(),
  }),
);
const attributionValues = z.record(
  z.string(),
  z.union([z.string(), z.boolean(), z.null()]),
);
const receiptDetails = z.object({
  events,
  attribution: z
    .object({
      original: attributionValues,
      graph: attributionValues.nullable(),
    })
    .nullable(),
});

export type LeadCaptureSettingsData = z.infer<typeof settings>;
export type LeadCaptureForm = z.infer<typeof savedForm>;
export type LeadCaptureMetaForm = z.infer<typeof metaForm>;
export type LeadCaptureConfiguration = z.infer<typeof configuration>;
export type LeadCaptureMetaKey = z.infer<typeof metaKey>;
export type LeadCaptureMetaSamples = Partial<
  Record<LeadCaptureMetaKey, string | boolean>
>;
export type LeadCaptureMapping = z.infer<typeof mapping>;
export type LeadCaptureValue = z.infer<typeof value>;
export type LeadCaptureFieldOption = z.infer<typeof field>;
export type LeadCaptureHistoryRow = z.infer<typeof row>;
export type LeadCaptureHistoryDetails = z.infer<typeof receiptDetails>;

export class LeadCaptureRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const request = async <T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
  body?: object,
) => {
  const headers = new Headers();
  const token = getIsCookieAuthActive()
    ? undefined
    : getTokenPair()?.accessOrWorkspaceAgnosticToken?.token;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(
    `${REACT_APP_SERVER_BASE_URL}/auth/inconnect-lead-capture${path}`,
    {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers,
      signal,
    },
  );
  if (!response.ok) {
    const error = z
      .object({ code: z.string() })
      .safeParse(await response.json().catch(() => null));
    throw new LeadCaptureRequestError(
      error.data?.code ??
        (response.status === 403 ? 'FORBIDDEN' : 'REQUEST_FAILED'),
    );
  }
  return schema.parse(await response.json());
};

export const leadCaptureApi = {
  list: (signal?: AbortSignal) => request('', settings, signal),
  publishIdentity: (confirmed: true, signal?: AbortSignal) =>
    request(
      '/identity/publish',
      z.object({ published: z.literal(true) }),
      signal,
      { confirmed },
    ),
  start: (signal?: AbortSignal) =>
    request('/oauth/start', z.object({ url: z.url() }), signal, {}),
  complete: (code: string, state: string, signal?: AbortSignal) =>
    request('/oauth/complete', z.object({ accountId: z.string() }), signal, {
      code,
      state,
    }),
  pages: (accountId: string, signal?: AbortSignal) =>
    request(
      `/accounts/${encodeURIComponent(accountId)}/pages`,
      z.array(named),
      signal,
    ),
  connect: (accountId: string, pageId: string, signal?: AbortSignal) =>
    request('/pages', z.object({ pageId: z.string() }), signal, {
      accountId,
      pageId,
    }),
  subscribe: (pageId: string, signal?: AbortSignal) =>
    request(
      `/pages/${encodeURIComponent(pageId)}/subscribe`,
      z.object({ pageId: z.string() }),
      signal,
      {},
    ),
  forms: (pageId: string, signal?: AbortSignal) =>
    request(
      `/pages/${encodeURIComponent(pageId)}/forms`,
      z.array(metaForm),
      signal,
    ),
  save: (
    input: {
      pageId: string;
      formId: string;
      expectedRevision?: string;
      active: boolean;
      configuration: LeadCaptureConfiguration;
    },
    signal?: AbortSignal,
  ) =>
    request(
      '/forms',
      z.object({ id: z.string(), revision: z.string() }),
      signal,
      input,
    ),
  preview: (
    configuration: LeadCaptureConfiguration,
    answers: { name: string; values: string[] }[],
    metadata: LeadCaptureMetaSamples = {},
    signal?: AbortSignal,
  ) =>
    request(
      '/forms/preview',
      z.object({
        values: z.array(z.object({ label: z.string(), value: z.unknown() })),
      }),
      signal,
      { configuration, answers, metadata },
    ),
  pause: (form: LeadCaptureForm, signal?: AbortSignal) =>
    request(
      `/forms/${encodeURIComponent(form.id)}/pause`,
      z.object({ id: z.string() }),
      signal,
      { revision: form.revision },
    ),
  history: (query: URLSearchParams, signal?: AbortSignal) =>
    request(`/history?${query}`, z.object({ rows: z.array(row) }), signal),
  events: (receiptId: string, signal?: AbortSignal) =>
    request(
      `/history?${new URLSearchParams({ receiptId })}`,
      receiptDetails,
      signal,
    ),
  retry: (id: string, useCurrentRevision: boolean, signal?: AbortSignal) =>
    request(
      `/history/${encodeURIComponent(id)}/retry`,
      z.object({ id: z.string() }),
      signal,
      { useCurrentRevision },
    ),
  record: (id: string, signal?: AbortSignal) =>
    request(
      `/history/${encodeURIComponent(id)}/record`,
      z.object({ recordId: z.string(), objectNameSingular: z.string() }),
      signal,
    ),
  historical: (
    id: string,
    input: { startAt: string; endAt: string; confirmed: true },
    signal?: AbortSignal,
  ) =>
    request(
      `/forms/${encodeURIComponent(id)}/historical`,
      z.object({ id: z.string() }),
      signal,
      input,
    ),
};
