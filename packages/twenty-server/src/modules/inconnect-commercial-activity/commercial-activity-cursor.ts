import { BadRequestException } from '@nestjs/common';

import { z } from 'zod';

const activityCursorSchema = z
  .object({
    occurredAt: z.iso.datetime({ precision: 6 }),
    channel: z.enum(['voice', 'whatsapp']),
    id: z.uuid(),
    communicationChannelId: z.uuid().optional(),
  })
  .strict();

export type CommercialActivityCursor = z.infer<typeof activityCursorSchema>;

export const COMMERCIAL_ACTIVITY_PAGE_SIZE = 20;

export const compareCommercialActivity = (
  left: CommercialActivityCursor,
  right: CommercialActivityCursor,
) => {
  if (left.occurredAt !== right.occurredAt)
    return left.occurredAt > right.occurredAt ? -1 : 1;
  if (left.channel !== right.channel)
    return left.channel > right.channel ? -1 : 1;
  if (left.id === right.id) return 0;
  return left.id > right.id ? -1 : 1;
};

export const encodeCommercialActivityCursor = ({
  occurredAt,
  channel,
  id,
  communicationChannelId,
}: CommercialActivityCursor) =>
  Buffer.from(
    JSON.stringify({ occurredAt, channel, id, communicationChannelId }),
  ).toString('base64url');

export const decodeCommercialActivityCursor = (encoded: unknown) => {
  if (encoded === undefined) return undefined;

  try {
    if (typeof encoded === 'string' && /^[A-Za-z0-9_-]{1,240}$/.test(encoded)) {
      return activityCursorSchema.parse(
        JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')),
      );
    }
  } catch {
    throw new BadRequestException('Invalid activity cursor');
  }

  throw new BadRequestException('Invalid activity cursor');
};
