import { type ConditionalFieldRule } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  type FieldDependency,
  getDependencyOptionKeys,
} from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export const assertDependencyAllowsRequiredFieldRules = (
  rules: readonly ConditionalFieldRule[],
  dependencies: readonly FieldDependency[],
  fields: readonly Pick<
    FieldMetadataEntity,
    'id' | 'type' | 'isActive' | 'options'
  >[],
) => {
  for (const rule of rules) {
    const dependency = dependencies.find(
      (candidate) => candidate.dependentFieldId === rule.fieldId,
    );
    if (rule.required === 'optional' || !dependency) continue;

    const controller = fields.find(
      (field) => field.id === dependency.controllerFieldId,
    );
    const eligible = controller ? [...getDependencyOptionKeys(controller)] : [];
    const applicable =
      rule.required === 'when' &&
      rule.condition?.controllerFieldId === controller?.id
        ? eligible.filter((key) => key === rule.condition?.optionKey)
        : eligible;

    if (
      !applicable.length ||
      applicable.some(
        (key) =>
          !dependency.pairs.some((pair) => pair.controllerOptionKey === key),
      )
    ) {
      throw new UserInputError(
        'A required dependent field must have an allowed option for every applicable controlling option.',
      );
    }
  }
};
