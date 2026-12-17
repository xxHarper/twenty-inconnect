import { z } from 'zod';

export const communicationChannelOptionsSchema = z.array(
  z.object({ id: z.uuid(), name: z.string() }),
);
