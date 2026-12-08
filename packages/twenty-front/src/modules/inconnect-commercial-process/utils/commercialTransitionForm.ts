import {
  type CommercialDefinition,
  type CommercialRecordState,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import {
  type ConditionalFieldRule,
  isConditionalFieldValuePresent,
  matchesConditionalFieldRule,
} from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import {
  type FieldDependency,
  getFieldDependencyOptionKey,
  isFieldDependencyPairAllowed,
} from '@/settings/data-model/field-dependencies/utils/fieldDependencies';

export const currentCommercialDate = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join('-');
};

export const permittedCommercialPhases = (
  dependency: FieldDependency | undefined,
  phase: FieldMetadataItem,
  stageKey: string,
) =>
  (phase.options ?? []).filter(
    (option) =>
      !!dependency &&
      isFieldDependencyPairAllowed(
        dependency,
        stageKey,
        getFieldDependencyOptionKey(option),
      ),
  );

export const commercialCompanions = (
  definition: CommercialDefinition,
  fields: FieldMetadataItem[],
  rules: ConditionalFieldRule[],
  current: CommercialRecordState,
  stageKey: string,
  stageValue: string,
  phaseValue: string,
  values: Record<string, string>,
) => {
  const isDiscard = stageKey === definition.discardedOptionKey;
  const explicitIds = isDiscard
    ? [definition.discardDescriptionFieldId, definition.discardBusinessFieldId]
    : [];
  const valueFor = (id: string) =>
    id === definition.stageFieldId
      ? stageValue
      : id === definition.phaseFieldId
        ? phaseValue
        : (values[id] ?? current.values[id]);

  return fields.filter((field) => {
    if (
      field.id === definition.stageFieldId ||
      field.id === definition.phaseFieldId
    )
      return false;
    if (explicitIds.includes(field.id)) return true;
    if (isConditionalFieldValuePresent(current.values[field.id])) return false;
    return rules.some((rule) => {
      if (rule.fieldId !== field.id || rule.required === 'optional')
        return false;
      if (rule.required === 'always') return true;
      const controller = fields.find(
        ({ id }) => id === rule.condition?.controllerFieldId,
      );
      return (
        !!controller &&
        matchesConditionalFieldRule(rule, controller, valueFor(controller.id))
      );
    });
  });
};
