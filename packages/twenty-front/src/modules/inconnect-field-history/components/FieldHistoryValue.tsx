import { useLingui } from '@lingui/react/macro';

export const FieldHistoryValue = ({
  value,
  label,
  type,
}: {
  value: string | null;
  label: string | null;
  type: string;
}) => {
  const { t, i18n } = useLingui();
  if (value === null) return <span>{t`Null value`}</span>;
  if (value === '') return <span>{t`Empty text`}</span>;
  if (label !== null) return <span title={value}>{label}</span>;
  if (type === 'BOOLEAN')
    return <span>{value === 'true' ? t`Yes` : t`No`}</span>;
  if (type === 'DATE_TIME' && Number.isFinite(Date.parse(value))) {
    return (
      <span title={value}>
        {new Intl.DateTimeFormat(i18n.locale, {
          dateStyle: 'medium',
          timeStyle: 'medium',
        }).format(new Date(value))}
      </span>
    );
  }
  if (type === 'MULTI_SELECT') {
    try {
      const values: unknown = JSON.parse(value);
      if (
        Array.isArray(values) &&
        values.every((item) => typeof item === 'string')
      )
        return <span>{values.join(', ')}</span>;
    } catch {
      // Preserve the stored value when its format cannot be displayed as a list.
    }
  }
  return <span>{value}</span>;
};
