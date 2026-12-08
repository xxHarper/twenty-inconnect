import { type FieldMetadataSettings } from 'twenty-shared/types';

export const preserveTextFieldValidationSettings = (
  originalSettings: FieldMetadataSettings | undefined,
  sanitizedSettings: FieldMetadataSettings | undefined,
): FieldMetadataSettings | undefined => {
  if (
    !originalSettings ||
    typeof originalSettings !== 'object' ||
    !('textValidation' in originalSettings)
  ) {
    return sanitizedSettings;
  }

  // Whitespace can be part of a pattern or of the message shown to the user.
  return {
    ...sanitizedSettings,
    textValidation: originalSettings.textValidation,
  };
};
