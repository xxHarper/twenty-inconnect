import { z } from 'zod';

export const leadCaptureUuid = z.string().uuid();
export const leadCaptureMetaId = z.string().regex(/^\d{1,32}$/);
export const leadCaptureRevision = z.string().regex(/^[1-9]\d{0,17}$/);

export const leadCaptureMetaKeys = [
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
] as const;

export const leadCaptureMetaKey = z.enum(leadCaptureMetaKeys);
export type LeadCaptureMetaKey = z.infer<typeof leadCaptureMetaKey>;

export const leadCaptureMetaValues = z.partialRecord(
  leadCaptureMetaKey,
  z.union([z.string().min(1).max(2000), z.boolean()]),
);
export type LeadCaptureMetaValues = z.infer<typeof leadCaptureMetaValues>;

const fieldValue = z.union([
  z.string().trim().min(1).max(2000),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().trim().min(1).max(200)).min(1).max(25),
]);

export const leadCaptureFormConfiguration = z
  .object({
    identityQuestion: z.string().min(1).max(250),
    unit: z.string().trim().min(1).max(200),
    assignee: z.discriminatedUnion('kind', [
      z
        .object({ kind: z.literal('FIXED'), memberId: leadCaptureUuid })
        .strict(),
      z
        .object({ kind: z.literal('ROUND_ROBIN'), teamId: leadCaptureUuid })
        .strict(),
    ]),
    mappings: z
      .array(
        z
          .object({
            fieldId: leadCaptureUuid,
            question: z.string().min(1).max(250).optional(),
            meta: leadCaptureMetaKey.optional(),
            fixed: fieldValue.optional(),
            fallback: fieldValue.optional(),
          })
          .strict()
          .refine((entry) =>
            entry.question !== undefined
              ? entry.fixed === undefined && entry.meta === undefined
              : entry.fallback === undefined &&
                (entry.meta !== undefined) !== (entry.fixed !== undefined),
          ),
      )
      .max(60),
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.mappings.map(({ fieldId }) => fieldId)).size ===
      input.mappings.length,
  );

export type LeadCaptureFormConfiguration = z.infer<
  typeof leadCaptureFormConfiguration
>;

export const leadCaptureFormInput = z
  .object({
    pageId: leadCaptureMetaId,
    formId: leadCaptureMetaId,
    expectedRevision: leadCaptureRevision.optional(),
    active: z.boolean(),
    configuration: leadCaptureFormConfiguration,
  })
  .strict();

export const leadCaptureWorkspaceBinding = z
  .object({
    workspaceId: leadCaptureUuid,
    objectId: leadCaptureUuid,
    phoneFieldId: leadCaptureUuid,
    emailIdentityFieldId: leadCaptureUuid.optional(),
    initialIntake: z
      .object({
        dateFieldId: leadCaptureUuid,
        typeFieldId: leadCaptureUuid,
        reentryCountFieldId: leadCaptureUuid,
        newOptionKey: z
          .string()
          .regex(/^(id|value):.+$/)
          .max(303),
      })
      .strict()
      .optional(),
    ownerFieldId: leadCaptureUuid,
    reentry: z
      .object({
        automationUserWorkspaceId: leadCaptureUuid,
        automationRoleId: leadCaptureUuid,
        reentryOptionKey: z
          .string()
          .regex(/^(id|value):.+$/)
          .max(303),
        profileFieldIds: z.array(leadCaptureUuid).max(100),
        sourceFieldId: leadCaptureUuid,
        whatsappSource: z
          .discriminatedUnion('kind', [
            z
              .object({
                kind: z.literal('TEXT'),
                value: z.string().trim().min(1).max(250),
              })
              .strict(),
            z
              .object({
                kind: z.literal('SELECT'),
                optionKey: z
                  .string()
                  .regex(/^(id|value):.+$/)
                  .max(303),
              })
              .strict(),
          ])
          .optional(),
        whatsappUnit: z
          .discriminatedUnion('kind', [
            z
              .object({
                kind: z.literal('TEXT'),
                value: z.string().trim().min(1).max(250),
              })
              .strict(),
            z
              .object({
                kind: z.literal('SELECT'),
                optionKey: z
                  .string()
                  .regex(/^(id|value):.+$/)
                  .max(303),
              })
              .strict(),
            z
              .object({ kind: z.literal('BOOLEAN'), value: z.boolean() })
              .strict(),
          ])
          .optional(),
        attributionFieldIds: z.array(leadCaptureUuid).max(40),
      })
      .strict()
      .optional(),
    unitFieldId: leadCaptureUuid,
    automationUserWorkspaceId: leadCaptureUuid,
    automationRoleId: leadCaptureUuid,
    mappedFieldIds: z.array(leadCaptureUuid).max(100),
  })
  .strict();

export type LeadCaptureWorkspaceBinding = z.infer<
  typeof leadCaptureWorkspaceBinding
>;

export const leadCaptureStatuses = [
  'RECEIVED',
  'PROCESSING',
  'RETRY',
  'REVIEW',
  'CREATED',
  'REENTRY',
  'ERROR',
] as const;

export type LeadCaptureStatus = (typeof leadCaptureStatuses)[number];

export class LeadCaptureReview extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
