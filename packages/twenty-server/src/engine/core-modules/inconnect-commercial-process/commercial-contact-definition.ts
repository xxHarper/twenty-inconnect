import { FieldMetadataType } from 'twenty-shared/types';
import { z } from 'zod';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

const optionKey = z
  .string()
  .max(303)
  .regex(/^id:.+$/);
const positiveInteger = z.number().int().positive().max(2_147_483_647);

const contactRequirementsSchema = z.strictObject({
  enabled: z.boolean(),
  originStageOptionKey: optionKey,
  sourceFieldId: z.uuid(),
  exemptSourceOptionKeys: z.array(optionKey),
  phoneFieldId: z.uuid(),
  longCallSeconds: positiveInteger,
  minimumLongCalls: positiveInteger,
  minimumShortCalls: positiveInteger,
  exemptExistingFolio: z.boolean(),
  exemptShortMexicanPhone: z.boolean(),
});

export type CommercialContactRequirements = z.infer<
  typeof contactRequirementsSchema
>;

export const invalidCommercialContactRequirements = () =>
  new UserInputError(
    'Contact requirements are unavailable. Check the published settings.',
  );

export const parseCommercialContactRequirements = (value: unknown) => {
  const parsed = contactRequirementsSchema.safeParse(value);

  if (!parsed.success) throw invalidCommercialContactRequirements();

  return parsed.data;
};

export const commercialContactOptionValue = (
  field: FieldMetadataEntity,
  key: string,
) => {
  const options = field.options as { id?: string; value: string }[] | null;
  const matches = options?.filter((option) => key === `id:${option.id}`);

  if (
    !matches ||
    matches.length !== 1 ||
    !matches[0].id ||
    !matches[0].value ||
    options?.filter(({ value }) => value === matches[0].value).length !== 1
  ) {
    throw invalidCommercialContactRequirements();
  }

  return matches[0].value;
};

export const resolveCommercialContactRequirements = (
  requirements: CommercialContactRequirements,
  stage: FieldMetadataEntity,
  phase: FieldMetadataEntity,
  fields: readonly FieldMetadataEntity[],
) => {
  const source = fields.find(({ id }) => id === requirements.sourceFieldId);
  const phone = fields.find(({ id }) => id === requirements.phoneFieldId);

  if (
    !source?.isActive ||
    source.isSystem ||
    source.objectMetadataId !== stage.objectMetadataId ||
    source.type !== FieldMetadataType.SELECT ||
    [stage.id, phase.id].includes(source.id) ||
    !phone?.isActive ||
    phone.isSystem ||
    phone.objectMetadataId !== stage.objectMetadataId ||
    phone.type !== FieldMetadataType.PHONES ||
    new Set(requirements.exemptSourceOptionKeys).size !==
      requirements.exemptSourceOptionKeys.length
  ) {
    throw invalidCommercialContactRequirements();
  }

  return {
    source,
    phone,
    originStage: commercialContactOptionValue(
      stage,
      requirements.originStageOptionKey,
    ),
    exemptSources: new Set(
      requirements.exemptSourceOptionKeys.map((key) =>
        commercialContactOptionValue(source, key),
      ),
    ),
  };
};
