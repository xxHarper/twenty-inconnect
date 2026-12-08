import { createHash } from 'node:crypto';

import { MULTI_ITEM_FIELD_DEFAULT_MAX_VALUES } from 'twenty-shared/constants';
import { FieldMetadataType } from 'twenty-shared/types';
import { isValidUuid } from 'twenty-shared/utils';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { additionalFolioUnavailable } from 'src/engine/core-modules/inconnect-commercial-process/additional-folio-context';
import { isCommercialDate } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import {
  type CreationFields,
  invalidCreationForm,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-definition';

export const isCreationObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const buildAdditionalFolioValues = (
  values: Record<string, unknown>,
  fields: {
    relationFieldId: string;
    numberFieldId: string;
    dateFieldId: string;
  },
  leadRecordId: string,
) => {
  if (Object.prototype.hasOwnProperty.call(values, fields.relationFieldId)) {
    throw additionalFolioUnavailable();
  }
  const number = values[fields.numberFieldId];
  if (
    typeof number !== 'string' ||
    !number.trim() ||
    number.length > 300 ||
    !isCommercialDate(values[fields.dateFieldId])
  ) {
    throw new UserInputError('Enter a valid Folio number and date.', {
      subCode: 'INCONNECT_CREATION_VALUE_INVALID',
    });
  }

  return { ...values, [fields.relationFieldId]: leadRecordId };
};

const sortJson = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortJson);
  }

  if (isCreationObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortJson(value[key])]),
    );
  }

  return value;
};

export const hashCreationInput = (
  revision: string,
  values: Record<string, unknown>,
) =>
  createHash('sha256')
    .update(JSON.stringify([revision, sortJson(values)]))
    .digest('hex');

const stringList = (value: unknown) =>
  Array.isArray(value) &&
  value.every((entry: unknown) => typeof entry === 'string');

const isComposite = (
  value: unknown,
  keys: string[],
  listKey: string,
): value is Record<string, unknown> =>
  isCreationObject(value) &&
  Object.entries(value).every(([key, entry]) =>
    key === listKey
      ? entry === null || Array.isArray(entry)
      : keys.includes(key) && (typeof entry === 'string' || entry === null),
  );

const hasAllowedValueCount = (
  field: CreationFields[number],
  primary: unknown,
  additional: unknown,
) => {
  const maximum =
    field.settings && 'maxNumberOfValues' in field.settings
      ? (field.settings.maxNumberOfValues ??
        MULTI_ITEM_FIELD_DEFAULT_MAX_VALUES)
      : MULTI_ITEM_FIELD_DEFAULT_MAX_VALUES;
  const count =
    (typeof primary === 'string' && primary.trim() !== '' ? 1 : 0) +
    (Array.isArray(additional) ? additional.length : 0);

  return count <= maximum;
};

export const isCreationValue = (
  field: CreationFields[number],
  value: unknown,
) => {
  if (value === null) {
    return true;
  }

  switch (field.type) {
    case FieldMetadataType.TEXT:
    case FieldMetadataType.SELECT:
    case FieldMetadataType.DATE:
    case FieldMetadataType.DATE_TIME:
      return typeof value === 'string';
    case FieldMetadataType.MULTI_SELECT:
      return stringList(value);
    case FieldMetadataType.NUMBER:
      return typeof value === 'number' && Number.isFinite(value);
    case FieldMetadataType.BOOLEAN:
      return typeof value === 'boolean';
    case FieldMetadataType.RELATION:
      return typeof value === 'string' && isValidUuid(value);
    case FieldMetadataType.EMAILS:
      return (
        isComposite(value, ['primaryEmail'], 'additionalEmails') &&
        (value.additionalEmails == null ||
          stringList(value.additionalEmails)) &&
        hasAllowedValueCount(field, value.primaryEmail, value.additionalEmails)
      );
    case FieldMetadataType.PHONES:
      return (
        isComposite(
          value,
          [
            'primaryPhoneNumber',
            'primaryPhoneCallingCode',
            'primaryPhoneCountryCode',
          ],
          'additionalPhones',
        ) &&
        hasAllowedValueCount(
          field,
          value.primaryPhoneNumber,
          value.additionalPhones,
        ) &&
        (value.additionalPhones == null ||
          (Array.isArray(value.additionalPhones) &&
            value.additionalPhones.every(
              (phone: unknown) =>
                isCreationObject(phone) &&
                Object.keys(phone).length === 3 &&
                typeof phone.number === 'string' &&
                typeof phone.callingCode === 'string' &&
                typeof phone.countryCode === 'string',
            )))
      );
    default:
      throw invalidCreationForm();
  }
};
