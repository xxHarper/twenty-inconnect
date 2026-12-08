import { FieldMetadataType } from 'twenty-shared/types';
import { extractAndSanitizeObjectStringFields } from 'twenty-shared/utils';

import { preserveTextFieldValidationSettings } from 'src/engine/metadata-modules/flat-field-metadata/utils/preserve-text-field-validation-settings.util';
import { validateTextFieldValidationSettings } from 'src/engine/metadata-modules/flat-field-metadata/validators/utils/validate-text-field-validation-settings.util';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';

const validSettings = {
  pattern: '^(ISO|INC)-[0-9]{6}$',
  errorMessage: 'Enter a valid folio number.',
};

const validate = (overrides: Record<string, unknown> = {}) =>
  validateTextFieldValidationSettings({
    type: FieldMetadataType.TEXT,
    isSystem: false,
    defaultValue: null,
    universalSettings: { textValidation: validSettings },
    ...overrides,
  } as UniversalFlatFieldMetadata);

describe('validateTextFieldValidationSettings', () => {
  it('preserves the exact pattern and message through metadata input sanitization', () => {
    const settings = {
      displayedMaxRows: 2,
      textValidation: { pattern: '^A  B$', errorMessage: 'Enter A  B.' },
    };
    const sanitized = extractAndSanitizeObjectStringFields({ settings }, [
      'settings',
    ]);

    expect(
      preserveTextFieldValidationSettings(settings, sanitized.settings),
    ).toEqual(settings);
  });

  it.each([null, '', "''"])(
    'accepts a compatible text field with empty default %j',
    (defaultValue) => expect(validate({ defaultValue })).toEqual([]),
  );

  it.each([null, { displayedMaxRows: 2 }, { textValidation: null }])(
    'accepts existing or disabled settings %j',
    (universalSettings) => expect(validate({ universalSettings })).toEqual([]),
  );

  it.each([
    { type: FieldMetadataType.NUMBER },
    { isSystem: true },
    { defaultValue: "'placeholder'" },
    { universalSettings: { textValidation: false } },
    {
      universalSettings: { textValidation: { ...validSettings, pattern: '[' } },
    },
    {
      universalSettings: {
        textValidation: { ...validSettings, errorMessage: '  ' },
      },
    },
  ])('rejects incompatible metadata %j', (overrides) => {
    expect(validate(overrides)).toEqual([
      expect.objectContaining({ code: 'INVALID_FIELD_INPUT' }),
    ]);
  });
});
