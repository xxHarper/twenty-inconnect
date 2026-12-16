import { extname } from 'node:path';

import { INCONNECT_MESSAGING_MEDIA_EXTENSION_BY_MIME } from 'src/modules/inconnect-messaging/constants/inconnect-messaging-media-policy.constant';

export const getInconnectMessagingDownloadFilename = (
  filename: string,
  mimeType: string | null,
): string => {
  const name = filename.trim().replace(/[<>:"/\\|?*]/g, '_') || 'attachment';
  const normalizedMime = mimeType?.toLowerCase() ?? '';
  const extension = Object.hasOwn(
    INCONNECT_MESSAGING_MEDIA_EXTENSION_BY_MIME,
    normalizedMime,
  )
    ? INCONNECT_MESSAGING_MEDIA_EXTENSION_BY_MIME[normalizedMime]
    : undefined;
  const existingExtension = extname(name).toLowerCase();

  if (
    extension === undefined ||
    existingExtension === '.' + extension ||
    (extension === 'jpg' && existingExtension === '.jpeg')
  ) {
    return name;
  }

  return name.replace(/\.+$/, '') + '.' + extension;
};
