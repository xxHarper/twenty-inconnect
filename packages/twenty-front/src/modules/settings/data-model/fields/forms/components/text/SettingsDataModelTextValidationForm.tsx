import { Separator } from '@/settings/components/Separator';
import { SettingsOptionCardContentSelect } from '@/settings/components/SettingsOptions/SettingsOptionCardContentSelect';
import { TextInput } from '@/ui/input/components/TextInput';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { type TextFieldValidationSettings } from 'twenty-shared/types';
import {
  compileTextFieldValidationPattern,
  TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH,
  TEXT_FIELD_VALIDATION_PATTERN_MAX_LENGTH,
} from 'twenty-shared/utils';
import { IconCheck } from 'twenty-ui/icon';
import { Toggle } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledInputs = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[3]};
`;

type SettingsDataModelTextValidationFormProps = {
  disabled?: boolean;
  value?: TextFieldValidationSettings | null;
  onChange: (value: TextFieldValidationSettings | null) => void;
};

export const SettingsDataModelTextValidationForm = ({
  disabled,
  value,
  onChange,
}: SettingsDataModelTextValidationFormProps) => {
  const { t } = useLingui();
  const title = t`Pattern validation`;

  return (
    <>
      <Separator />
      <SettingsOptionCardContentSelect
        Icon={IconCheck}
        title={title}
        description={t`Match the entire non-empty value against a regular expression`}
      >
        <Toggle
          aria-label={title}
          toggleSize="small"
          value={!!value}
          disabled={disabled}
          onChange={(enabled) =>
            onChange(enabled ? { pattern: '', errorMessage: '' } : null)
          }
        />
      </SettingsOptionCardContentSelect>
      {value && (
        <StyledInputs>
          <TextInput
            fullWidth
            preserveWhitespace
            label={t`Validation pattern`}
            value={value.pattern}
            maxLength={TEXT_FIELD_VALIDATION_PATTERN_MAX_LENGTH}
            disabled={disabled}
            error={
              !compileTextFieldValidationPattern(value.pattern)
                ? t`Enter a pattern with literals, character classes, alternatives, or fixed repetitions.`
                : undefined
            }
            onChange={(pattern) => onChange({ ...value, pattern })}
          />
          <TextInput
            fullWidth
            label={t`Error message`}
            value={value.errorMessage}
            maxLength={TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH}
            disabled={disabled}
            error={
              !value.errorMessage.trim()
                ? t`Enter the message to show when a value is rejected.`
                : undefined
            }
            onChange={(errorMessage) => onChange({ ...value, errorMessage })}
          />
        </StyledInputs>
      )}
    </>
  );
};
