import { msg } from '@lingui/core/macro';
import { FieldMetadataType } from 'twenty-shared/types';

import { FieldMetadataExceptionCode } from 'src/engine/metadata-modules/field-metadata/field-metadata.exception';
import { type FlatFieldMetadataValidationError } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata-validation-error.type';
import { compileTextFieldValidationSettings } from 'src/engine/metadata-modules/flat-field-metadata/utils/compile-text-field-validation-settings.util';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';

export const validateTextFieldValidationSettings = ({
  type,
  isSystem,
  defaultValue,
  universalSettings,
}: UniversalFlatFieldMetadata): FlatFieldMetadataValidationError[] => {
  const settings =
    typeof universalSettings === 'object' &&
    universalSettings !== null &&
    'textValidation' in universalSettings
      ? universalSettings.textValidation
      : undefined;

  if (settings === null || settings === undefined) {
    return [];
  }

  if (type !== FieldMetadataType.TEXT || isSystem) {
    return [
      {
        code: FieldMetadataExceptionCode.INVALID_FIELD_INPUT,
        message: 'Pattern validation requires a non-system text field.',
        userFriendlyMessage: msg`Pattern validation is available for non-system text fields.`,
      },
    ];
  }

  if (
    defaultValue !== undefined &&
    defaultValue !== null &&
    defaultValue !== '' &&
    defaultValue !== "''"
  ) {
    return [
      {
        code: FieldMetadataExceptionCode.INVALID_FIELD_INPUT,
        message: 'Pattern validation requires an empty text default.',
        userFriendlyMessage: msg`Clear the default value before enabling pattern validation.`,
      },
    ];
  }

  if (!compileTextFieldValidationSettings(settings)) {
    return [
      {
        code: FieldMetadataExceptionCode.INVALID_FIELD_INPUT,
        message: 'Invalid text validation pattern or message.',
        userFriendlyMessage: msg`Enter a supported regular expression and an error message.`,
      },
    ];
  }

  return [];
};
