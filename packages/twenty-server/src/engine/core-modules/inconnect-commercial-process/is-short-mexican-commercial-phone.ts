import { normalizePhoneIdentity } from 'twenty-shared/utils';

type CommercialPhone = {
  primaryPhoneNumber?: string | null;
  primaryPhoneCountryCode?: string | null;
  primaryPhoneCallingCode?: string | null;
};

export const isShortMexicanCommercialPhone = ({
  primaryPhoneNumber,
  primaryPhoneCountryCode,
  primaryPhoneCallingCode,
}: CommercialPhone): boolean => {
  if (
    (primaryPhoneCountryCode && primaryPhoneCountryCode !== 'MX') ||
    (primaryPhoneCallingCode &&
      !['+52', '52'].includes(primaryPhoneCallingCode))
  ) {
    return false;
  }

  const number = primaryPhoneNumber?.trim();

  if (!number || normalizePhoneIdentity(number, { defaultCountry: 'MX' })) {
    return false;
  }

  // Identify short input only. F13 remains the authority for canonical identity.
  // An unknown international form, extension or legacy dialing prefix is ambiguous.
  if (
    !/^\+?(?:[0-9]|\([0-9]+\))(?:[0-9 -]|\([0-9]+\))*$/.test(number) ||
    !/[0-9)]$/.test(number)
  ) {
    return false;
  }

  const compact = number.replace(/[ ()-]/g, '');
  const national = compact.startsWith('+52') ? compact.slice(3) : compact;

  return /^[1-9][0-9]{0,8}$/.test(national);
};
