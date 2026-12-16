import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { z } from 'zod';

export const META_WHATSAPP_PROVIDER_KEY = {
  provider: 'META',
  channel: 'WHATSAPP',
} as const;

export const metaId = z.string().regex(/^[1-9][0-9]{0,39}$/);
export const metaWamid = z.string().regex(/^wamid\.[A-Za-z0-9_=+/-]{1,500}$/);
export const metaGraphVersion = z.enum(['v24.0', 'v25.0']);
export const metaApplicationSecrets = z.strictObject({
  accessToken: z.string().regex(/^[A-Za-z0-9_.~-]{16,4096}$/),
  appSecret: z.string().regex(/^[0-9a-fA-F]{32}$/),
  verifyToken: z.string().regex(/^[A-Za-z0-9_.~-]{16,256}$/),
});

export const metaSenderCredentials = metaApplicationSecrets.extend({
  appId: metaId,
  graphVersion: metaGraphVersion,
  wabaId: metaId,
  phoneNumberId: metaId,
});

export type MetaSenderCredentials = z.infer<typeof metaSenderCredentials>;

export const canonicalMetaPhone = (value: string) =>
  /^\+?[1-9][0-9]{6,15}$/.test(value)
    ? normalizePhoneIdentity(value.startsWith('+') ? value : `+${value}`)
    : null;

export const verifyMetaSignature = (
  body: Buffer,
  header: string,
  appSecret: string,
): boolean =>
  /^sha256=[a-fA-F0-9]{64}$/.test(header) &&
  timingSafeEqual(
    Buffer.from(header.slice(7), 'hex'),
    createHmac('sha256', appSecret).update(body).digest(),
  );

export const metaCallbackKey = (messageId: string, secret: string): string =>
  `inconnect:${messageId}:${createHmac('sha256', secret).update(`messaging-status:${messageId}`).digest('hex')}`;

export const verifyMetaToken = (actual: string, expected: string): boolean =>
  timingSafeEqual(
    createHash('sha256').update(actual).digest(),
    createHash('sha256').update(expected).digest(),
  );
