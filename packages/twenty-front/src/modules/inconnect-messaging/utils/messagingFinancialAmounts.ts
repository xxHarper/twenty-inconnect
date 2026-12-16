const SCALE = 10n ** 12n;

export const formatMessagingDecimal = (amount: string, locale: string) => {
  const [integer, fraction] = amount.split('.');
  const formatter = new Intl.NumberFormat(locale);
  const sign = integer.startsWith('-')
    ? (formatter.formatToParts(-1).find(({ type }) => type === 'minusSign')
        ?.value ?? '-')
    : '';
  const whole = formatter.format(BigInt(integer.replace(/^-/, '')));
  if (!fraction) return sign + whole;

  const decimal =
    formatter.formatToParts(0.1).find(({ type }) => type === 'decimal')
      ?.value ?? '.';
  const digits = [...fraction].map((digit) => formatter.format(BigInt(digit)));
  return sign + whole + decimal + digits.join('');
};

export const sumMessagingAmountsByCurrency = (
  rows: readonly { amount: string; currency: string }[],
) => {
  const totals = new Map<string, bigint>();
  for (const { amount, currency } of rows) {
    const [integer, fraction = ''] = amount.split('.');
    const unsigned =
      BigInt(integer.replace(/^-/, '')) * SCALE +
      BigInt(fraction.padEnd(12, '0'));
    const minor = amount.startsWith('-') ? -unsigned : unsigned;
    totals.set(currency, (totals.get(currency) ?? 0n) + minor);
  }

  return [...totals].map(([currency, total]) => {
    const absolute = total < 0n ? -total : total;
    const fraction = String(absolute % SCALE)
      .padStart(12, '0')
      .replace(/0+$/, '');
    const amount = (total < 0n ? '-' : '') + String(absolute / SCALE);
    return { currency, amount: fraction ? amount + '.' + fraction : amount };
  });
};

export const isMessagingZero = (amount: string) =>
  /^0+(?:[.]0+)?$/.test(amount);
