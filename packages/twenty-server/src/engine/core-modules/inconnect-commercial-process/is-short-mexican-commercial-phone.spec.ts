import { isShortMexicanCommercialPhone } from 'src/engine/core-modules/inconnect-commercial-process/is-short-mexican-commercial-phone';

describe('short Mexican phone exception', () => {
  it.each(['123456789', '(55) 12-34', '+52 55123', '7'])(
    'accepts a recognizable short national number (%s)',
    (primaryPhoneNumber) => {
      expect(isShortMexicanCommercialPhone({ primaryPhoneNumber })).toBe(true);
    },
  );

  it.each([
    null,
    '',
    '   ',
    '+52',
    '5512345678',
    '+52 5512345678',
    '+52 1 5512345678',
    '044 55 1234 5678',
    '01 55 1234 5678',
    '52 55 1234 5678',
    '+1 555 123',
    '+34 123456789',
    '00 52 5512',
    '55 (123',
    'unknown 123',
    'whatsapp:+52 123',
    '123 ext 45',
  ])('denies unqualified phone data (%s)', (primaryPhoneNumber) => {
    expect(isShortMexicanCommercialPhone({ primaryPhoneNumber })).toBe(false);
  });

  it('respects the composite country and calling code', () => {
    expect(
      isShortMexicanCommercialPhone({
        primaryPhoneNumber: '5512',
        primaryPhoneCountryCode: 'MX',
        primaryPhoneCallingCode: '+52',
      }),
    ).toBe(true);
    expect(
      isShortMexicanCommercialPhone({
        primaryPhoneNumber: '5512',
        primaryPhoneCountryCode: 'US',
        primaryPhoneCallingCode: '+1',
      }),
    ).toBe(false);
    expect(
      isShortMexicanCommercialPhone({
        primaryPhoneNumber: '+52 5512',
        primaryPhoneCountryCode: 'MX',
        primaryPhoneCallingCode: '+1',
      }),
    ).toBe(false);
  });
});
