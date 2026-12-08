import { Controller, useFormContext } from 'react-hook-form';

import { useFieldMetadataItemById } from '@/object-metadata/hooks/useFieldMetadataItemById';
import { SettingsOptionCardContentSelect } from '@/settings/components/SettingsOptions/SettingsOptionCardContentSelect';
import { SettingsDataModelTextValidationForm } from '@/settings/data-model/fields/forms/components/text/SettingsDataModelTextValidationForm';
import { TEXT_DATA_MODEL_SELECT_OPTIONS } from '@/settings/data-model/fields/forms/components/text/constants/TextDataModelSelectOptions';
import { Select } from '@/ui/input/components/Select';
import { useLingui } from '@lingui/react/macro';
import {
  compileTextFieldValidationPattern,
  TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH,
} from 'twenty-shared/utils';
import { IconTextWrap } from 'twenty-ui/icon';
import { z } from 'zod';

type SettingsDataModelFieldTextFormProps = {
  disabled?: boolean;
  existingFieldMetadataId: string;
};

const textFieldSettingsSchema = z
  .object({
    displayedMaxRows: z.number().nullish(),
    textValidation: z
      .object({
        pattern: z
          .string()
          .refine((value) => !!compileTextFieldValidationPattern(value)),
        errorMessage: z
          .string()
          .max(TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH)
          .refine((value) => !!value.trim()),
      })
      .nullish(),
  })
  .passthrough();

export const settingsDataModelFieldTextFormSchema = z.object({
  settings: textFieldSettingsSchema,
});

export type SettingsDataModelFieldTextFormValues = z.infer<
  typeof settingsDataModelFieldTextFormSchema
>;

export const SettingsDataModelFieldTextForm = ({
  disabled,
  existingFieldMetadataId,
}: SettingsDataModelFieldTextFormProps) => {
  const { t } = useLingui();

  const { fieldMetadataItem: existingFieldMetadataItem } =
    useFieldMetadataItemById(existingFieldMetadataId);

  const { control } = useFormContext<SettingsDataModelFieldTextFormValues>();
  return (
    <Controller
      name="settings"
      defaultValue={{
        ...existingFieldMetadataItem?.settings,
        displayedMaxRows:
          existingFieldMetadataItem?.settings?.displayedMaxRows || 0,
      }}
      control={control}
      render={({ field: { onChange, value } }) => {
        const displayedMaxRows = value?.displayedMaxRows ?? 0;

        return (
          <>
            <SettingsOptionCardContentSelect
              Icon={IconTextWrap}
              title={t`Wrap on record pages`}
              description={t`Display text on multiple lines`}
            >
              <Select<number>
                dropdownId="text-wrap"
                value={displayedMaxRows}
                onChange={(rows) =>
                  onChange({ ...value, displayedMaxRows: rows })
                }
                disabled={disabled}
                options={TEXT_DATA_MODEL_SELECT_OPTIONS.map((option) => ({
                  ...option,
                  label: t(option.label),
                }))}
                selectSizeVariant="small"
              />
            </SettingsOptionCardContentSelect>
            {existingFieldMetadataItem &&
              !existingFieldMetadataItem.isSystem && (
                <SettingsDataModelTextValidationForm
                  disabled={disabled}
                  value={value?.textValidation}
                  onChange={(textValidation) =>
                    onChange({ ...value, textValidation })
                  }
                />
              )}
          </>
        );
      }}
    />
  );
};
