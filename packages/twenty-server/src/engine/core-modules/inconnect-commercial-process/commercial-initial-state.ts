import { type CommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import {
  type FieldDependency,
  getDependencyOptionKeys,
  InvalidFieldDependencyError,
  validateFieldDependencies,
} from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export type CommercialInitialField = Pick<
  FieldMetadataEntity,
  'id' | 'name' | 'type' | 'isActive' | 'isSystem' | 'defaultValue' | 'options'
>;

export const readLiteralDefault = (value: unknown) => {
  if (typeof value !== 'string') {
    return value ?? undefined;
  }

  // Metadata stores SQL literals. Expressions stay on the database server.
  return /^'(?:[^']|'')*'$/.test(value)
    ? value.slice(1, -1).replace(/''/g, "'")
    : undefined;
};

export const defaultCommercialOptionKey = (
  field: CommercialInitialField | undefined,
) => {
  const value = readLiteralDefault(field?.defaultValue);
  const option = field?.options?.find((item) => item.value === value);

  return option
    ? option.id
      ? `id:${option.id}`
      : `value:${option.value}`
    : undefined;
};

export const resolveCommercialInitialState = (
  definition: CommercialProcessDefinition,
  fields: readonly CommercialInitialField[],
  dependencies: readonly FieldDependency[],
) => {
  if (
    dependencies.some(
      (rule) => !rule || typeof rule.dependentFieldId !== 'string',
    )
  ) {
    return null;
  }
  const stage = fields.find(({ id }) => id === definition.stageFieldId);
  const phase = fields.find(({ id }) => id === definition.phaseFieldId);
  const phaseRules = dependencies.filter(
    ({ dependentFieldId }) => dependentFieldId === definition.phaseFieldId,
  );

  if (
    !stage ||
    !phase ||
    stage.id === phase.id ||
    stage.isSystem ||
    phase.isSystem ||
    stage.name === phase.name ||
    phaseRules.length !== 1 ||
    phaseRules[0].controllerFieldId !== stage.id
  ) {
    return null;
  }

  try {
    const [rule] = validateFieldDependencies(phaseRules, [stage, phase]);
    const stageKeys = getDependencyOptionKeys(stage);
    const stageKey = defaultCommercialOptionKey(stage);
    const phaseKey = defaultCommercialOptionKey(phase);
    const stageValue = readLiteralDefault(stage.defaultValue);
    const phaseValue = readLiteralDefault(phase.defaultValue);

    if (
      typeof stageValue !== 'string' ||
      typeof phaseValue !== 'string' ||
      !stageValue.trim() ||
      !phaseValue.trim() ||
      definition.completedOptionKey === definition.discardedOptionKey ||
      !stageKeys.has(definition.completedOptionKey) ||
      !stageKeys.has(definition.discardedOptionKey) ||
      stageKey === definition.completedOptionKey ||
      stageKey === definition.discardedOptionKey ||
      (definition.contactRequirements?.enabled &&
        stageKey !== definition.contactRequirements.originStageOptionKey) ||
      !rule.pairs.some(
        ({ controllerOptionKey, dependentOptionKey }) =>
          controllerOptionKey === stageKey && dependentOptionKey === phaseKey,
      )
    ) {
      return null;
    }

    return {
      stage: { name: stage.name, value: stageValue },
      phase: { name: phase.name, value: phaseValue },
    };
  } catch (error) {
    if (error instanceof InvalidFieldDependencyError) {
      return null;
    }
    throw error;
  }
};

export type CommercialInitialState = NonNullable<
  ReturnType<typeof resolveCommercialInitialState>
>;
