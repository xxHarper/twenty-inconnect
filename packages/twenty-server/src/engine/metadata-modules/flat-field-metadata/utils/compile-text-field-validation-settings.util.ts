import {
  compileTextFieldValidationPattern,
  TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH,
} from 'twenty-shared/utils';

export const compileTextFieldValidationSettings = (settings: unknown) => {
  if (
    typeof settings !== 'object' ||
    settings === null ||
    Array.isArray(settings) ||
    !('pattern' in settings) ||
    typeof settings.pattern !== 'string' ||
    !('errorMessage' in settings) ||
    typeof settings.errorMessage !== 'string' ||
    settings.errorMessage.length > TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH ||
    !settings.errorMessage.trim()
  ) {
    return null;
  }

  const regex = compileTextFieldValidationPattern(settings.pattern);

  return regex ? { regex, errorMessage: settings.errorMessage } : null;
};
