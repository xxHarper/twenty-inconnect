import { FieldMetadataType } from 'twenty-shared/types';

import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export type FieldDependencyPair = {
  controllerOptionKey: string;
  dependentOptionKey: string;
};

export type FieldDependency = {
  controllerFieldId: string;
  dependentFieldId: string;
  pairs: FieldDependencyPair[];
};

export type FieldDependencySet = {
  revision: string | null;
  dependencies: FieldDependency[];
};

type SelectMetadata = Pick<
  FieldMetadataEntity,
  'id' | 'type' | 'isActive' | 'options'
>;

export class InvalidFieldDependencyError extends Error {}

const invalid = (): never => {
  throw new InvalidFieldDependencyError();
};

const asObject = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid();
  }

  return value as Record<string, unknown>;
};

const asList = (value: unknown, maximum: number): unknown[] => {
  if (!Array.isArray(value) || value.length > maximum) {
    return invalid();
  }

  return value;
};

const asString = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0 || value.length > 300) {
    return invalid();
  }

  return value;
};

export const getDependencyOptionKeys = (field: SelectMetadata): Set<string> => {
  if (
    field.type !== FieldMetadataType.SELECT ||
    !field.isActive ||
    !Array.isArray(field.options)
  ) {
    return invalid();
  }

  const keys = new Set<string>();
  const values = new Set<string>();

  for (const rawOption of field.options) {
    const option = asObject(rawOption);
    const value = asString(option.value);
    const key =
      option.id == null || option.id === ''
        ? `value:${value}`
        : `id:${asString(option.id)}`;

    if (keys.has(key) || values.has(value)) {
      return invalid();
    }

    keys.add(key);
    values.add(value);
  }

  return keys;
};

export const validateFieldDependencies = (
  input: unknown,
  fields: readonly SelectMetadata[],
): FieldDependency[] => {
  const fieldsById = new Map(fields.map((field) => [field.id, field]));
  const controllers = new Set<string>();
  const dependents = new Set<string>();

  const dependencies = asList(input, 100).map((item) => {
    const rule = asObject(item);
    const controllerFieldId = asString(rule.controllerFieldId);
    const dependentFieldId = asString(rule.dependentFieldId);
    const controller = fieldsById.get(controllerFieldId);
    const dependent = fieldsById.get(dependentFieldId);

    if (!controller || !dependent || dependents.has(dependentFieldId)) {
      return invalid();
    }

    controllers.add(controllerFieldId);
    dependents.add(dependentFieldId);

    const controllerKeys = getDependencyOptionKeys(controller);
    const dependentKeys = getDependencyOptionKeys(dependent);
    const seenPairs = new Set<string>();
    const pairs = asList(rule.pairs, 10000).map((item) => {
      const pair = asObject(item);
      const controllerOptionKey = asString(pair.controllerOptionKey);
      const dependentOptionKey = asString(pair.dependentOptionKey);
      const pairKey = JSON.stringify([controllerOptionKey, dependentOptionKey]);

      if (
        !controllerKeys.has(controllerOptionKey) ||
        !dependentKeys.has(dependentOptionKey) ||
        seenPairs.has(pairKey)
      ) {
        return invalid();
      }

      seenPairs.add(pairKey);

      return { controllerOptionKey, dependentOptionKey };
    });

    return { controllerFieldId, dependentFieldId, pairs };
  });

  if ([...controllers].some((fieldId) => dependents.has(fieldId))) {
    return invalid();
  }

  return dependencies;
};
