import { z } from 'zod';

export const communicationChannelIdSchema = z
  .uuid()
  .transform((id) => id.toLowerCase());

const assignmentIdsSchema = z
  .array(communicationChannelIdSchema)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Assignments must be unique',
  });

export const createCommunicationChannelSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).nullable(),
  isActive: z.boolean(),
  teamIds: assignmentIdsSchema,
  workspaceMemberIds: assignmentIdsSchema,
});

export const updateCommunicationChannelSchema =
  createCommunicationChannelSchema.extend({
    revision: z
      .string()
      .regex(/^[1-9][0-9]{0,18}$/)
      .refine((value) => value.length < 19 || value < '9223372036854775807'),
  });

export type CommunicationChannelInput = z.infer<
  typeof createCommunicationChannelSchema
>;
