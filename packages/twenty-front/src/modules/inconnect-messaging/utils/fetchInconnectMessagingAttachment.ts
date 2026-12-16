import { getIsCookieAuthActive } from '@/apollo/utils/getIsCookieAuthActive';
import { getTokenPair } from '@/apollo/utils/getTokenPair';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

export const fetchInconnectMessagingAttachment = async ({
  attachmentId,
  accessUrl,
  contentType,
  signal,
}: {
  attachmentId: string;
  accessUrl: string;
  contentType: string;
  signal: AbortSignal;
}): Promise<Blob> => {
  const path = '/auth/inconnect-messaging/attachments/' + attachmentId;

  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(attachmentId) ||
    accessUrl !== path
  ) {
    throw new Error('Invalid attachment path');
  }

  const token = getIsCookieAuthActive()
    ? undefined
    : getTokenPair()?.accessOrWorkspaceAgnosticToken?.token;

  const response = await fetch(new URL(path, REACT_APP_SERVER_BASE_URL), {
    credentials: 'include',
    headers: token ? { Authorization: 'Bearer ' + token } : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal,
  });

  const receivedType = response.headers
    .get('Content-Type')
    ?.split(';')[0]
    .trim()
    .toLowerCase();

  if (!response.ok || receivedType !== contentType.toLowerCase()) {
    throw new Error('Attachment unavailable');
  }

  return response.blob();
};
