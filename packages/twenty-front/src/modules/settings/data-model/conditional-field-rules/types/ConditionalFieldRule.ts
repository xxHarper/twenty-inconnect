import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { FieldMetadataType } from 'twenty-shared/types';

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

export type ConditionalFieldRuleInput = ConditionalFieldRule[];

export const isConditionalFieldRuleTarget = (field: FieldMetadataItem) =>
  field.isActive &&
  !field.isSystem &&
  (field.type === FieldMetadataType.TEXT ||
    field.type === FieldMetadataType.SELECT);

export const isConditionalFieldValuePresent = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0;

export const matchesConditionalFieldRule = (
  rule: ConditionalFieldRule,
  controller: FieldMetadataItem | undefined,
  value: unknown,
) =>
  !!rule.condition &&
  !!controller?.options?.some(
    (option) =>
      option.value === value &&
      getFieldDependencyOptionKey(option) === rule.condition?.optionKey,
  );
