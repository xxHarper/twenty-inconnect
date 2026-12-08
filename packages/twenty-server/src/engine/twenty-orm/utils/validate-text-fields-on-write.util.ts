import { FieldMetadataType } from 'twenty-shared/types';
import {
  isDefined,
  TEXT_FIELD_VALIDATION_VALUE_MAX_LENGTH,
} from 'twenty-shared/utils';

import { getFlatFieldsFromFlatObjectMetadata } from 'src/engine/api/graphql/workspace-schema-builder/utils/get-flat-fields-for-flat-object-metadata.util';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { compileTextFieldValidationSettings } from 'src/engine/metadata-modules/flat-field-metadata/utils/compile-text-field-validation-settings.util';
import { isFlatFieldMetadataOfType } from 'src/engine/metadata-modules/flat-field-metadata/utils/is-flat-field-metadata-of-type.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TextFieldValidationException,
  TwentyORMException,
  TwentyORMExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';

export const validateTextFieldsOnWrite = ({
  objectMetadata,
  flatFieldMetadataMaps,
  records,
  hasRawConflictClause = false,
}: {
  objectMetadata: FlatObjectMetadata;
  flatFieldMetadataMaps: FlatEntityMaps<FlatFieldMetadata>;
  records: readonly (Record<string, unknown> | undefined)[];
  hasRawConflictClause?: boolean;
}): void => {
  const fields = getFlatFieldsFromFlatObjectMetadata(
    objectMetadata,
    flatFieldMetadataMaps,
  );

  for (const field of fields) {
    if (
      !isFlatFieldMetadataOfType(field, FieldMetadataType.TEXT) ||
      !isDefined(field.settings?.textValidation)
    ) {
      continue;
    }

    if (hasRawConflictClause) {
      throw new TwentyORMException(
        'Raw conflict clauses are unsupported with text validation.',
        TwentyORMExceptionCode.INVALID_INPUT,
      );
    }

    const values = records
      .map((record) => record?.[field.name])
      .filter((value) => value !== undefined && value !== null && value !== '');

    if (values.length === 0) {
      continue;
    }

    const validation = compileTextFieldValidationSettings(
      field.settings.textValidation,
    );

    if (!validation) {
      throw new TwentyORMException(
        'Text field validation settings are invalid.',
        TwentyORMExceptionCode.MALFORMED_METADATA,
      );
    }

    const { regex, errorMessage } = validation;

    if (
      values.some(
        (value) =>
          typeof value !== 'string' ||
          value.length > TEXT_FIELD_VALIDATION_VALUE_MAX_LENGTH ||
          !regex.test(value),
      )
    ) {
      throw new TextFieldValidationException(errorMessage);
    }
  }
};
