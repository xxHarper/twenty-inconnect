import { FieldMetadataType } from 'twenty-shared/types';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { getDependencyOptionKeys } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export type ConditionalFieldRule = {
  fieldId: string;
  visibility: 'always' | 'when';
  required: 'optional' | 'always' | 'when';
  condition: { controllerFieldId: string; optionKey: string } | null;
};

export type ConditionalFieldRuleSet = {
  revision: string | null;
  rules: ConditionalFieldRule[];
};

type RuleField = Pick<
  FieldMetadataEntity,
  'id' | 'name' | 'type' | 'isActive' | 'isSystem' | 'options'
>;

const invalid = (): never => {
  throw new UserInputError(
    'Use active TEXT or SELECT fields from this object and a valid SELECT option. A conditionally hidden field cannot be required at other times.',
  );
};

const asObject = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid();
  }

  return value as Record<string, unknown>;
};

export const parseConditionalFieldRules = (
  input: unknown,
  fields: readonly RuleField[],
): ConditionalFieldRule[] => {
  if (!Array.isArray(input) || input.length > 100) {
    return invalid();
  }

  const fieldsById = new Map(fields.map((field) => [field.id, field]));
  const seen = new Set<string>();
  const rules: ConditionalFieldRule[] = [];

  for (const item of input) {
    const { fieldId, visibility, required, condition } = asObject(item);
    const target = typeof fieldId === 'string' && fieldsById.get(fieldId);

    if (
      !target ||
      !target.isActive ||
      target.isSystem ||
      (target.type !== FieldMetadataType.TEXT &&
        target.type !== FieldMetadataType.SELECT) ||
      seen.has(target.id) ||
      (visibility !== 'always' && visibility !== 'when') ||
      (required !== 'optional' &&
        required !== 'always' &&
        required !== 'when') ||
      (required === 'always' && visibility === 'when')
    ) {
      return invalid();
    }

    seen.add(target.id);

    if (visibility === 'when' || required === 'when') {
      const { controllerFieldId, optionKey } = asObject(condition);
      const controller =
        typeof controllerFieldId === 'string' &&
        fieldsById.get(controllerFieldId);

      if (
        !controller ||
        controller.id === target.id ||
        typeof optionKey !== 'string'
      ) {
        return invalid();
      }

      let keys: Set<string>;

      try {
        keys = getDependencyOptionKeys(controller);
      } catch {
        return invalid();
      }

      if (!keys.has(optionKey)) {
        return invalid();
      }

      rules.push({
        fieldId: target.id,
        visibility,
        required,
        condition: { controllerFieldId: controller.id, optionKey },
      });
    } else {
      if (condition !== null) {
        return invalid();
      }

      if (required === 'always') {
        rules.push({ fieldId: target.id, visibility, required, condition });
      }
    }
  }

  const hiddenControllers = new Set(
    rules
      .filter((rule) => rule.visibility === 'when')
      .map((rule) => rule.fieldId),
  );

  if (
    rules.some(
      (rule) =>
        rule.condition &&
        hiddenControllers.has(rule.condition.controllerFieldId),
    )
  ) {
    return invalid();
  }

  return rules;
};
