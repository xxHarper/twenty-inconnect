import { compileTextFieldValidationPattern } from '@/utils/validation/compileTextFieldValidationPattern';

describe('compileTextFieldValidationPattern', () => {
  const pattern = compileTextFieldValidationPattern('^(ISO|INC)-[0-9]{6}$');

  it.each(['ISO-000000', 'ISO-123456', 'INC-000001', 'INC-999999'])(
    'accepts %j',
    (value) => expect(pattern?.test(value)).toBe(true),
  );

  it.each([
    'ISO123456',
    'INC-12345',
    'ISO-1234567',
    'iso-123456',
    'ABC-123456',
    'ISO-ABCDEF',
    ' ISO-123456',
    'ISO-123456 ',
    'ISO-123456\n',
    'ISO-１２３４５６',
    ' ',
  ])('rejects %j', (value) => expect(pattern?.test(value)).toBe(false));

  it.each([
    '',
    '[',
    '[z-a]',
    '^(a+)+$',
    '^(a|aa){32}$',
    '^[a-z]{1,64}$',
    'a{65}',
    '(a|b)(c|d)',
    '(?=a)a',
    '(a)\\1',
    'a'.repeat(257),
  ])('rejects unsupported pattern %j', (value) => {
    expect(compileTextFieldValidationPattern(value)).toBeNull();
  });

  it('matches the entire value even when anchors are omitted', () => {
    const alternative = compileTextFieldValidationPattern('A\\.B|C');

    expect(alternative?.test('A.B')).toBe(true);
    expect(alternative?.test('C')).toBe(true);
    expect(alternative?.test('prefixC')).toBe(false);
  });
});
