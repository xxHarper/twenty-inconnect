import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import {
  type ActiveCreationForm,
  type CreationValues,
} from '@/record-creation-form/recordCreationFormApi';
import { matchesConditionalFieldRule } from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import {
  getFieldDependencyOptionKey,
  isFieldDependencyPairAllowed,
} from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { FieldMetadataType } from '~/generated-metadata/graphql';

const literal = (value: unknown) =>
  typeof value === 'string'
    ? /^'(?:[^']|'')*'$/.test(value)
      ? value.slice(1, -1).replaceAll("''", "'")
      : undefined
    : (value ?? undefined);

export const getCreationFieldDefault = (field: FieldMetadataItem) => {
  const value: unknown = field.defaultValue;

  if (field.type === FieldMetadataType.RELATION) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map(literal).filter((entry) => entry !== undefined);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, literal(entry)]),
    );
  }
  return literal(value);
};

export const getCreationFieldState = (
  field: FieldMetadataItem,
  form: ActiveCreationForm,
  readableFields: FieldMetadataItem[],
  values: CreationValues,
) => {
  const effective = (candidate: FieldMetadataItem | undefined) =>
    candidate &&
    (Object.hasOwn(values, candidate.id)
      ? values[candidate.id]
      : getCreationFieldDefault(candidate));
  const rule = form.rules.find(({ fieldId }) => fieldId === field.id);
  const controller = readableFields.find(
    ({ id }) => id === rule?.condition?.controllerFieldId,
  );
  const matches =
    rule &&
    matchesConditionalFieldRule(rule, controller, effective(controller));
  const visible = rule?.visibility !== 'when' || matches === true;
  const required =
    form.requiredIds.includes(field.id) ||
    rule?.required === 'always' ||
    (rule?.required === 'when' && matches === true);
  const dependency = form.dependencies.find(
    ({ dependentFieldId }) => dependentFieldId === field.id,
  );
  const dependencyController = readableFields.find(
    ({ id }) => id === dependency?.controllerFieldId,
  );
  const controllerOption = dependencyController?.options?.find(
    ({ value }) => value === effective(dependencyController),
  );
  const options = (field.options ?? []).filter(
    (option) =>
      !dependency ||
      isFieldDependencyPairAllowed(
        dependency,
        controllerOption
          ? getFieldDependencyOptionKey(controllerOption)
          : undefined,
        getFieldDependencyOptionKey(option),
      ),
  );

  return { visible, required, options, value: effective(field) };
};

export const collectCreationValues = (
  fields: FieldMetadataItem[],
  readableFields: FieldMetadataItem[],
  form: ActiveCreationForm,
  values: CreationValues,
) =>
  Object.fromEntries(
    fields.flatMap((field) => {
      if (!Object.hasOwn(values, field.id)) {
        return [];
      }

      const state = getCreationFieldState(field, form, readableFields, values);
      if (!state.visible) {
        return [];
      }

      return [[field.id, values[field.id]]];
    }),
  );
