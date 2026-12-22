import {
  type CountryCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js';
import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { type QueryRunner } from 'typeorm';

export const parseInconnectPhoneIdentity = (
  input: string | null | undefined,
  defaultCountry?: CountryCode,
) => {
  const canonicalIdentity = normalizePhoneIdentity(input, { defaultCountry });

  if (canonicalIdentity === null) return null;

  const parsedPhone = parsePhoneNumberFromString(canonicalIdentity);

  // Twenty's PHONES composite requires a real country, including for
  // international numbers with a shared calling code.
  if (parsedPhone?.isValid() !== true || parsedPhone.country === undefined) {
    return null;
  }

  return {
    canonicalIdentity,
    countryCode: parsedPhone.country,
    callingCode: `+${parsedPhone.countryCallingCode}`,
    nationalNumber: parsedPhone.nationalNumber,
  };
};

export const lockInconnectPhoneIdentity = async (
  queryRunner: Pick<QueryRunner, 'query'>,
  workspaceId: string,
  objectMetadataId: string,
  canonicalIdentity: string,
) => {
  // Keep the original F13 advisory key so existing participating writers
  // retain their common lock during a rolling source upgrade.
  await queryRunner.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [JSON.stringify([workspaceId, objectMetadataId, canonicalIdentity])],
  );
};
