import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { isManyToOneRelationField } from '@/object-metadata/utils/isManyToOneRelationField';
import { FormBooleanFieldInput } from '@/object-record/record-field/ui/form-types/components/FormBooleanFieldInput';
import { FormDateFieldInput } from '@/object-record/record-field/ui/form-types/components/FormDateFieldInput';
import { FormDateTimeFieldInput } from '@/object-record/record-field/ui/form-types/components/FormDateTimeFieldInput';
import { FormMultiSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput';
import { FormNumberFieldInput } from '@/object-record/record-field/ui/form-types/components/FormNumberFieldInput';
import { FormSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormSelectFieldInput';
import { FormSingleRecordPicker } from '@/object-record/record-field/ui/form-types/components/FormSingleRecordPicker';
import { EmailsValueEditor } from '@/object-record/record-field/ui/meta-types/input/components/EmailsFieldInput';
import { PhonesValueEditor } from '@/object-record/record-field/ui/meta-types/input/components/PhonesFieldInput';
import { RecordFieldComponentInstanceContext } from '@/object-record/record-field/ui/states/contexts/RecordFieldComponentInstanceContext';
import { emailsFieldValueSchema } from '@/object-record/record-field/ui/validation-schemas/emailsFieldValueSchema';
import { phonesFieldValueSchema } from '@/object-record/record-field/ui/validation-schemas/phonesFieldValueSchema';
import { getCreationFieldDefault } from '@/record-creation-form/creationFormFields';
import { InputLabel } from '@/ui/input/components/InputLabel';
import { TextInput } from '@/ui/input/components/TextInput';
import { type Ref, useId, useRef } from 'react';
import { type SelectOption } from 'twenty-ui/input';
import { FieldMetadataType } from '~/generated-metadata/graphql';
import { stripSimpleQuotesFromString } from '~/utils/string/stripSimpleQuotesFromString';

type RecordCreationFieldProps = {
  field: FieldMetadataItem;
  required: boolean;
  value: unknown;
  options: SelectOption[];
  onChange: (value: unknown) => void;
  confirmPendingInputRef?: Ref<() => boolean>;
  onError: (message: string | undefined) => void;
  disabled?: boolean;
  ownerIds?: string[];
};

export const RecordCreationField = ({
  field,
  required,
  value,
  options,
  onChange,
  confirmPendingInputRef,
  onError,
  disabled,
  ownerIds,
}: RecordCreationFieldProps) => {
  const instanceId = useId();
  const previewInputRef = useRef<(() => boolean) | null>(null);
  const label = required ? `${field.label} *` : field.label;
  const stringValue = typeof value === 'string' ? value : undefined;

  switch (field.type) {
    case FieldMetadataType.TEXT:
      return (
        <TextInput
          label={field.label}
          value={stringValue ?? ''}
          onChange={onChange}
          fullWidth
          required={required}
          disabled={disabled}
        />
      );
    case FieldMetadataType.SELECT:
      return (
        <FormSelectFieldInput
          key={JSON.stringify(options.map(({ value }) => value))}
          label={label}
          defaultValue={stringValue}
          options={options}
          onChange={onChange}
          readonly={disabled}
          isNullable={!required}
          isDropdownInModal
        />
      );
    case FieldMetadataType.MULTI_SELECT:
      return (
        <FormMultiSelectFieldInput
          label={label}
          defaultValue={
            Array.isArray(value)
              ? value.filter(
                  (entry): entry is string => typeof entry === 'string',
                )
              : undefined
          }
          options={options}
          onChange={onChange}
          readonly={disabled}
        />
      );
    case FieldMetadataType.NUMBER:
      return (
        <FormNumberFieldInput
          label={label}
          defaultValue={typeof value === 'number' ? value : undefined}
          onChange={onChange}
          onError={onError}
          readonly={disabled}
        />
      );
    case FieldMetadataType.BOOLEAN:
      return (
        <FormBooleanFieldInput
          label={label}
          defaultValue={typeof value === 'boolean' ? value : undefined}
          onChange={onChange}
          readonly={disabled}
        />
      );
    case FieldMetadataType.DATE:
      return (
        <FormDateFieldInput
          isDropdownInModal
          label={label}
          defaultValue={stringValue}
          onChange={onChange}
          readonly={disabled}
        />
      );
    case FieldMetadataType.DATE_TIME:
      return (
        <FormDateTimeFieldInput
          isDropdownInModal
          label={label}
          defaultValue={stringValue}
          onChange={onChange}
          readonly={disabled}
        />
      );
    case FieldMetadataType.RELATION:
      return isManyToOneRelationField(field) ? (
        <FormSingleRecordPicker
          label={label}
          defaultValue={stringValue}
          onChange={onChange}
          onClear={() => onChange(null)}
          objectNameSingulars={[
            field.relation.targetObjectMetadata.nameSingular,
          ]}
          includedRecordIds={ownerIds}
          isDropdownInModal
          disabled={disabled}
        />
      ) : null;
    case FieldMetadataType.PHONES:
    case FieldMetadataType.EMAILS: {
      const maxNumberOfValues =
        field.settings && 'maxNumberOfValues' in field.settings
          ? field.settings.maxNumberOfValues
          : undefined;
      const defaultValue = getCreationFieldDefault(field);
      const defaultCountry =
        defaultValue &&
        typeof defaultValue === 'object' &&
        'primaryPhoneCountryCode' in defaultValue &&
        typeof defaultValue.primaryPhoneCountryCode === 'string'
          ? stripSimpleQuotesFromString(defaultValue.primaryPhoneCountryCode)
          : undefined;

      return (
        <RecordFieldComponentInstanceContext.Provider value={{ instanceId }}>
          <InputLabel>{label}</InputLabel>
          {field.type === FieldMetadataType.PHONES ? (
            <PhonesValueEditor
              fieldName={instanceId}
              label={label}
              draftValue={phonesFieldValueSchema.safeParse(value).data}
              defaultCountry={defaultCountry}
              maxNumberOfValues={maxNumberOfValues}
              setDraftValue={onChange}
              confirmPendingInputRef={confirmPendingInputRef ?? previewInputRef}
            />
          ) : (
            <EmailsValueEditor
              fieldName={instanceId}
              label={label}
              draftValue={emailsFieldValueSchema.safeParse(value).data}
              maxNumberOfValues={maxNumberOfValues}
              setDraftValue={onChange}
              confirmPendingInputRef={confirmPendingInputRef ?? previewInputRef}
            />
          )}
        </RecordFieldComponentInstanceContext.Provider>
      );
    }
    default:
      return null;
  }
};
