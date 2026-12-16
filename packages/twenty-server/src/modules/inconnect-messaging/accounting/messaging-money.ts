import { z } from 'zod';

const FRACTION_DIGITS = 12;

// Keep the repository and PostgreSQL bounds identical. No rounding is implicit.
export const monetaryDecimal = z
  .string()
  .regex(/^-?(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,12})?$/)
  .transform((value) => {
    const canonical = value.includes('.')
      ? value.replace(/0+$/, '').replace(/\.$/, '')
      : value;

    return canonical === '-0' ? '0' : canonical;
  });

export const moneyCurrency = z.string().regex(/^[A-Z]{3}$/);

const units = (value: string): bigint => {
  const negative = value.startsWith('-');
  const [integer, fractional = ''] = (negative ? value.slice(1) : value).split(
    '.',
  );
  const magnitude = BigInt(integer + fractional.padEnd(FRACTION_DIGITS, '0'));

  return negative ? -magnitude : magnitude;
};

export const subtractMonetaryDecimals = (left: string, right: string) => {
  const difference = units(left) - units(right);
  const negative = difference < BigInt(0);
  const magnitude = (negative ? -difference : difference)
    .toString()
    .padStart(FRACTION_DIGITS + 1, '0');
  const integer = magnitude.slice(0, -FRACTION_DIGITS);
  const fractional = magnitude.slice(-FRACTION_DIGITS).replace(/0+$/, '');

  return `${negative ? '-' : ''}${integer}${fractional ? `.${fractional}` : ''}`;
};
