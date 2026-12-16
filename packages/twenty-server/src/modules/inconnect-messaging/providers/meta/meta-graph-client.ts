import { Injectable } from '@nestjs/common';

import { type MetaSenderCredentials } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';

const graphOrigin = 'https://graph.facebook.com';

export const metaGraphUrl = (
  credentials: MetaSenderCredentials,
  path: string,
) => new URL(`/${credentials.graphVersion}/${path}`, graphOrigin);

export const metaMediaUrl = (value: string): URL | null => {
  const url = URL.parse(value);

  return url?.origin === 'https://lookaside.fbsbx.com' &&
    url.pathname.startsWith('/whatsapp_business/') &&
    url.username === '' &&
    url.password === '' &&
    url.hash === ''
    ? url
    : null;
};

@Injectable()
export class MetaGraphClient {
  request(url: URL, credentials: MetaSenderCredentials, init?: RequestInit) {
    if (
      (url.origin !== graphOrigin ||
        url.username ||
        url.password ||
        url.hash) &&
      metaMediaUrl(url.href) === null
    ) {
      throw new Error('Untrusted Meta destination');
    }
    return fetch(url, {
      ...init,
      headers: {
        ...init?.headers,
        Authorization: `Bearer ${credentials.accessToken}`,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  }
}

export const readMetaBytes = async (
  response: Response,
  maximumBytes: number,
) => {
  if (response.body === null) throw new Error('Missing Meta response');

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let length = 0;

  try {
    if (Number(response.headers.get('content-length')) > maximumBytes)
      return null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > maximumBytes) return null;
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
};

export const readMetaJson = async (response: Response): Promise<unknown> => {
  const bytes = await readMetaBytes(response, 1024 * 1024);
  if (bytes === null) throw new Error('Meta response too large');

  return JSON.parse(bytes.toString('utf8')) as unknown;
};
