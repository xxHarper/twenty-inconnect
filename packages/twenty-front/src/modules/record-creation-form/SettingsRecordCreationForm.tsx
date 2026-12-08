import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getCreationFieldDefault } from '@/record-creation-form/creationFormFields';
import { RecordCreationField } from '@/record-creation-form/RecordCreationField';
import {
  type CreationFormConfiguration,
  type CreationFormSettings,
  creationFormSettingsQuery,
  replaceCreationFormMutation,
} from '@/record-creation-form/recordCreationFormApi';
import { InputHint } from '@/ui/input/components/InputHint';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledEditor = styled.section`
  display: grid;
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    max-width: 100%;
    padding: ${themeCssVariables.spacing[2]};
  }

  ol {
    margin: 0;
    padding-inline-start: ${themeCssVariables.spacing[5]};
  }
`;

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[2]} 0;
`;

const StyledPreview = styled.fieldset`
  border: 0;
  padding: 0;
  min-width: 0;
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  margin-top: ${themeCssVariables.spacing[3]};
`;

type SettingsRecordCreationFormProps = {
  object: EnrichedObjectMetadataItem;
  readOnly: boolean;
};

export const SettingsRecordCreationForm = ({
  object,
  readOnly,
}: SettingsRecordCreationFormProps) => {
  const { t } = useLingui();
  const { data, loading, error, refetch } = useQuery(
    creationFormSettingsQuery,
    {
      variables: { objectId: object.id },
      fetchPolicy: 'network-only',
    },
  );

  if (loading) {
    return <p role="status">{t`Loading creation form…`}</p>;
  }
  if (!data || error) {
    return (
      <StyledRow>
        <InputHint
          danger
          role="alert"
        >{t`The creation form settings are unavailable.`}</InputHint>
        <Button
          title={t`Reload`}
          onClick={() => void refetch().catch(() => undefined)}
        />
      </StyledRow>
    );
  }

  const initial = data.inconnectRecordCreationFormSettings;

  return (
    <CreationFormSettingsEditor
      key={`${object.id}:${initial.revision}`}
      object={object}
      readOnly={readOnly}
      initial={initial}
      onReload={() => void refetch().catch(() => undefined)}
    />
  );
};

const CreationFormSettingsEditor = ({
  object,
  readOnly,
  initial,
  onReload,
}: SettingsRecordCreationFormProps & {
  initial: CreationFormSettings;
  onReload: () => void;
}) => {
  const { t } = useLingui();
  const [replace, { loading }] = useMutation(replaceCreationFormMutation);
  const [draft, setDraft] = useState<CreationFormConfiguration>(initial);
  const [option, setOption] = useState('');
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const saving = useRef(false);
  const disabled = readOnly || loading;
  const available = object.fields.filter(
    (field) =>
      initial.compatibleFieldIds.includes(field.id) &&
      !draft.fieldIds.includes(field.id),
  );
  const setFields = (update: (ids: string[]) => string[]) =>
    setDraft((previous) => ({
      ...previous,
      fieldIds: update(previous.fieldIds),
    }));

  const move = (index: number, direction: -1 | 1) =>
    setFields((ids) => {
      const next = [...ids];
      const target = index + direction;
      [next[index], next[target]] = [next[target], next[index]];

      return next;
    });

  const save = async () => {
    if (saving.current || disabled) {
      return;
    }
    saving.current = true;
    setStatus(undefined);
    try {
      const { data } = await replace({
        variables: {
          objectId: object.id,
          expectedRevision: draft.revision,
          enabled: draft.enabled,
          fieldIds: draft.fieldIds,
        },
      });
      if (data) {
        setDraft(data.replaceInconnectRecordCreationForm);
        setStatus({ text: t`Creation form saved.` });
      }
    } catch (error) {
      const code = CombinedGraphQLErrors.is(error)
        ? error.errors[0]?.extensions?.subCode
        : undefined;
      const text =
        code === 'INCONNECT_CREATION_FORM_STALE'
          ? t`Another change was saved. Reload the current configuration before trying again.`
          : code === 'INCONNECT_CREATION_FORM_REQUIRED'
            ? t`Include every required field without a usable default before enabling the form.`
            : code === 'INCONNECT_CREATION_FORM_COMMERCIAL_DEFAULTS'
              ? t`The commercial starting stage and phase need valid defaults before you can enable this form.`
              : t`The form could not be saved. Check that every selected field is compatible.`;
      setStatus({ text, error: true });
    } finally {
      saving.current = false;
    }
  };

  return (
    <StyledEditor>
      <label>
        <input
          type="checkbox"
          checked={draft.enabled}
          disabled={disabled}
          onChange={(event) => {
            const enabled = event.currentTarget.checked;
            setDraft((previous) => ({ ...previous, enabled }));
          }}
        />{' '}
        {t`Enable creation form`}
      </label>
      <StyledRow>
        <select
          aria-label={t`Compatible fields`}
          value={option}
          disabled={disabled}
          onChange={(event) => setOption(event.currentTarget.value)}
        >
          <option value="">{t`Choose a field`}</option>
          {available.map((field) => (
            <option key={field.id} value={field.id}>
              {field.label}
            </option>
          ))}
        </select>
        <Button
          title={t`Add field`}
          disabled={disabled || !available.some(({ id }) => id === option)}
          onClick={() => {
            setFields((ids) => [...ids, option]);
            setOption('');
          }}
        />
      </StyledRow>
      <ol aria-label={t`Creation form field order`}>
        {draft.fieldIds.map((id, index) => {
          const field = object.fields.find((candidate) => candidate.id === id);
          const compatible = initial.compatibleFieldIds.includes(id);
          const label = field?.label ?? t`Unavailable field`;

          return (
            <li key={id}>
              <StyledRow>
                <span>
                  {label}
                  {!compatible && field ? ` (${t`Unavailable`})` : ''}
                </span>
                <Button
                  title={t`Move ${label} up`}
                  disabled={disabled || index === 0}
                  variant="tertiary"
                  onClick={() => move(index, -1)}
                />
                <Button
                  title={t`Move ${label} down`}
                  disabled={disabled || index === draft.fieldIds.length - 1}
                  variant="tertiary"
                  onClick={() => move(index, 1)}
                />
                <Button
                  title={t`Remove ${label}`}
                  disabled={disabled}
                  variant="tertiary"
                  onClick={() =>
                    setFields((ids) => ids.filter((item) => item !== id))
                  }
                />
              </StyledRow>
            </li>
          );
        })}
      </ol>
      <details>
        <summary>{t`Preview`}</summary>
        <StyledPreview disabled>
          {draft.fieldIds.map((id) => {
            const field = object.readableFields.find(
              (candidate) => candidate.id === id,
            );
            return field && initial.compatibleFieldIds.includes(id) ? (
              <RecordCreationField
                key={id}
                field={field}
                required={field.isNullable === false}
                options={field.options ?? []}
                value={getCreationFieldDefault(field)}
                onChange={() => undefined}
                onError={() => undefined}
                disabled
              />
            ) : null;
          })}
        </StyledPreview>
      </details>
      <StyledRow>
        <Button
          title={t`Save`}
          accent="blue"
          disabled={disabled}
          isLoading={loading}
          onClick={save}
        />
        <Button
          title={t`Reload`}
          variant="secondary"
          disabled={loading}
          onClick={onReload}
        />
      </StyledRow>
      {status && (
        <InputHint
          danger={status.error}
          role={status.error ? 'alert' : 'status'}
        >
          {status.text}
        </InputHint>
      )}
    </StyledEditor>
  );
};
