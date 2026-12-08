import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  defaultCommercialOptionKey,
  readLiteralDefault,
  resolveCommercialInitialState,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import { type CommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import { type ConditionalFieldRule } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import { type FieldDependency } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export type CreationForm = {
  revision: string | null;
  enabled: boolean;
  fieldIds: string[];
};

export type CreationFields = Pick<
  FieldMetadataEntity,
  | 'id'
  | 'name'
  | 'type'
  | 'isActive'
  | 'isSystem'
  | 'isSystemSideEffect'
  | 'isUIEditable'
  | 'isNullable'
  | 'defaultValue'
  | 'options'
  | 'settings'
  | 'relationTargetObjectMetadataId'
>[];

export const EMPTY_CREATION_FORM: CreationForm = {
  revision: null,
  enabled: false,
  fieldIds: [],
};

export const invalidCreationForm = () =>
  new UserInputError(
    'The creation form is unavailable. Reload it or contact your data model administrator.',
    {
      subCode: 'INCONNECT_CREATION_FORM_INVALID',
    },
  );

export const isCreationField = (field: CreationFields[number]) =>
  field.isActive &&
  !field.isSystem &&
  !field.isSystemSideEffect &&
  field.isUIEditable &&
  (field.type === FieldMetadataType.RELATION
    ? !!field.relationTargetObjectMetadataId &&
      !!field.settings &&
      'relationType' in field.settings &&
      field.settings.relationType === RelationType.MANY_TO_ONE
    : [
        FieldMetadataType.TEXT,
        FieldMetadataType.PHONES,
        FieldMetadataType.EMAILS,
        FieldMetadataType.SELECT,
        FieldMetadataType.MULTI_SELECT,
        FieldMetadataType.NUMBER,
        FieldMetadataType.BOOLEAN,
        FieldMetadataType.DATE,
        FieldMetadataType.DATE_TIME,
      ].includes(field.type));

export const hasRequiredDefault = (field: CreationFields[number]) => {
  if (
    field.type === FieldMetadataType.TEXT ||
    field.type === FieldMetadataType.SELECT
  ) {
    const value = readLiteralDefault(field.defaultValue);
    return typeof value === 'string' && value.trim().length > 0;
  }

  return field.defaultValue !== null && field.defaultValue !== undefined;
};

export const commercialCreationFields = (
  process: CommercialProcessDefinition | null,
) => new Set(process ? [process.stageFieldId, process.phaseFieldId] : []);

export const isRequiredCreationField = (
  field: CreationFields[number],
  rules: ConditionalFieldRule[],
  fields: CreationFields,
  editableFieldIds: ReadonlySet<string>,
) =>
  (field.isNullable === false &&
    !field.isSystem &&
    !field.isSystemSideEffect) ||
  rules.some((rule) => {
    if (rule.fieldId !== field.id || rule.required === 'optional') {
      return false;
    }
    if (rule.required === 'always') {
      return true;
    }
    const condition = rule.condition;
    return (
      !!condition &&
      (editableFieldIds.has(condition.controllerFieldId) ||
        defaultCommercialOptionKey(
          fields.find(({ id }) => id === condition.controllerFieldId),
        ) === condition.optionKey)
    );
  });

export const validateCreationForm = ({
  fields,
  fieldIds,
  process,
  rules,
  dependencies,
}: {
  fields: CreationFields;
  fieldIds: string[];
  process: CommercialProcessDefinition | null;
  rules: ConditionalFieldRule[];
  dependencies: FieldDependency[];
}) => {
  const reserved = commercialCreationFields(process);
  const available = new Map(
    fields.filter(isCreationField).map((field) => [field.id, field]),
  );
  const selected = new Set(fieldIds);

  if (
    selected.size === 0 ||
    selected.size !== fieldIds.length ||
    fieldIds.some((id) => !available.has(id) || reserved.has(id))
  ) {
    throw invalidCreationForm();
  }

  for (const field of fields) {
    if (
      isRequiredCreationField(field, rules, fields, selected) &&
      !hasRequiredDefault(field) &&
      !selected.has(field.id)
    ) {
      throw new UserInputError(
        'Include every required field that has no usable default before enabling the form.',
        {
          subCode: 'INCONNECT_CREATION_FORM_REQUIRED',
        },
      );
    }
  }

  if (
    process &&
    !resolveCommercialInitialState(
      process,
      [...available.values()],
      dependencies,
    )
  ) {
    throw new UserInputError(
      'Set a valid commercial starting stage and phase in the data model before enabling the creation form.',
      {
        subCode: 'INCONNECT_CREATION_FORM_COMMERCIAL_DEFAULTS',
      },
    );
  }
};
