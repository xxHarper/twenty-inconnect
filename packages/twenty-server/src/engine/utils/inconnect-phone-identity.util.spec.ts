import {
  lockInconnectPhoneIdentity,
  parseInconnectPhoneIdentity,
} from 'src/engine/utils/inconnect-phone-identity.util';

describe('INCONNECT canonical CRM phone identity', () => {
  it.each([
    '5512345678',
    '525512345678',
    '+525512345678',
    '+5215512345678',
    '+52 55 1234 5678',
  ])('uses the same CRM tuple for %s', (phone) => {
    expect(parseInconnectPhoneIdentity(phone, 'MX')).toEqual({
      canonicalIdentity: '+525512345678',
      countryCode: 'MX',
      callingCode: '+52',
      nationalNumber: '5512345678',
    });
  });

  it('preserves the actual international tuple and rejects invalid input', () => {
    expect(parseInconnectPhoneIdentity('+44 20 7946 0018', 'MX')).toEqual({
      canonicalIdentity: '+442079460018',
      countryCode: 'GB',
      callingCode: '+44',
      nationalNumber: '2079460018',
    });
    expect(parseInconnectPhoneIdentity('123', 'MX')).toBeNull();
    expect(parseInconnectPhoneIdentity('5512345678')).toBeNull();
  });

  it('preserves the F13 lock key, including workspace and object isolation', async () => {
    const runner = { query: jest.fn().mockResolvedValue([]) };
    await lockInconnectPhoneIdentity(
      runner,
      'workspace-a',
      'lead',
      '+525512345678',
    );
    await lockInconnectPhoneIdentity(
      runner,
      'workspace-b',
      'lead',
      '+525512345678',
    );
    expect(runner.query).toHaveBeenNthCalledWith(
      1,
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      ['["workspace-a","lead","+525512345678"]'],
    );
    expect(runner.query).toHaveBeenNthCalledWith(
      2,
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      ['["workspace-b","lead","+525512345678"]'],
    );
  });
});
