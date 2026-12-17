import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { getTokenPair } from '@/apollo/utils/getTokenPair';
import { communicationChannelOptionsSchema } from '@/inconnect-communication-channel/utils/communicationChannelOptionsSchema';
import { z } from 'zod';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

const unavailableState = z.enum(['denied', 'unavailable', 'error']);
const sourceState = z.enum(['available', 'denied', 'unavailable', 'error']);
const count = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ precision: 6 });
const commonMetrics = {
  total: count,
  inbound: count,
  outbound: count,
  lastActivityAt: timestamp.nullable(),
};

const channel = <Data extends z.ZodType>(data: Data) =>
  z.union([
    z.object({ state: z.literal('available'), data }),
    z.object({ state: unavailableState }),
  ]);

export const commercialSummarySchema = z.object({
  channels: communicationChannelOptionsSchema.optional(),
  voice: channel(
    z.object({
      ...commonMetrics,
      long: count,
      short: count,
      durationUnknown: count,
      durationSeconds: z.string().regex(/^\d+$/).nullable(),
    }),
  ),
  whatsapp: channel(z.object({ ...commonMetrics, failed: count })),
  email: z.object({ state: z.literal('unavailable') }),
  lastActivityAt: timestamp.nullable(),
});

export const commercialHistorySchema = z.object({
  channels: communicationChannelOptionsSchema.optional(),
  voice: sourceState,
  whatsapp: sourceState,
  email: z.literal('unavailable'),
  rows: z
    .array(
      z.object({
        channel: z.enum(['voice', 'whatsapp']),
        id: z.uuid(),
        direction: z.enum(['inbound', 'outbound']),
        occurredAt: timestamp,
        status: z.string(),
        durationSeconds: count.nullable(),
      }),
    )
    .max(20),
  nextCursor: z.string().nullable(),
});

export type CommercialSummary = z.infer<typeof commercialSummarySchema>;
export type CommercialHistory = z.infer<typeof commercialHistorySchema>;

export class CommercialActivityApiError extends Error {
  constructor(readonly status: number) {
    super('Commercial Activity request failed');
  }
}

export const getCommercialActivity = async <Data>(
  path: string,
  schema: z.ZodType<Data>,
  signal: AbortSignal,
): Promise<Data> => {
  const token = getIsCookieAuthActive()
    ? undefined
    : getTokenPair()?.accessOrWorkspaceAgnosticToken?.token;
  const response = await fetch(
    `${REACT_APP_SERVER_BASE_URL}/auth/inconnect-commercial-activity/${path}`,
    {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal,
    },
  );

  if (!response.ok) throw new CommercialActivityApiError(response.status);

  return schema.parse(await response.json());
};
