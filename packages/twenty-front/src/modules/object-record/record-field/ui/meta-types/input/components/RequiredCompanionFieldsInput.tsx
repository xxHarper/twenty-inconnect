import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type RequiredCompanionField } from '@/object-record/record-field/ui/meta-types/hooks/useSelectDependencyChange';

const StyledFields = styled.form`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 230px;
  padding: ${themeCssVariables.spacing[3]};

  label {
    display: grid;
    gap: ${themeCssVariables.spacing[1]};
  }

  select,
  textarea {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const StyledActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const RequiredCompanionFieldsInput = ({
  fields,
  onCancel,
  onSave,
}: {
  fields: RequiredCompanionField[];
  onCancel: () => void;
  onSave: (values: Record<string, string>) => Promise<void>;
}) => {
  const { t } = useLingui();
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const valid = fields.every(
    ({ field }) => (values[field.name] ?? '').trim() !== '',
  );

  return (
    <StyledFields
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving || !valid) return;
        setSaving(true);
        try {
          await onSave(values);
        } finally {
          setSaving(false);
        }
      }}
    >
      <strong>{t`Complete related required fields`}</strong>
      {fields.map(({ field, options }) => {
        const update = (value: string) =>
          setValues((previous) => ({ ...previous, [field.name]: value }));
        return (
          <label key={field.id}>
            {field.label}
            {field.type === FieldMetadataType.SELECT ? (
              <select
                value={values[field.name] ?? ''}
                onChange={(event) => update(event.target.value)}
                disabled={saving}
                required
              >
                <option value="">{t`Select an option`}</option>
                {options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <textarea
                value={values[field.name] ?? ''}
                onChange={(event) => update(event.target.value)}
                disabled={saving}
                rows={3}
                required
              />
            )}
          </label>
        );
      })}
      <StyledActions>
        <Button
          title={t`Cancel`}
          type="button"
          onClick={onCancel}
          disabled={saving}
          variant="secondary"
        />
        <Button
          title={t`Save changes`}
          type="submit"
          disabled={saving || !valid}
        />
      </StyledActions>
    </StyledFields>
  );
};
