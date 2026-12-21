import { useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type FieldHistoryConfiguration } from '@/inconnect-field-history/types/FieldHistory';
import {
  GetFieldHistoryConfigurationDocument,
  ReplaceFieldHistoryConfigurationDocument,
} from '~/generated-metadata/field-history';

const StyledSettings = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[4]};
  label {
    align-items: center;
    display: flex;
    gap: ${themeCssVariables.spacing[2]};
  }
  fieldset {
    border: 1px solid ${themeCssVariables.border.color.light};
    border-radius: ${themeCssVariables.border.radius.sm};
    display: grid;
    gap: ${themeCssVariables.spacing[2]};
  }
  input[type='search'] {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const SettingsFieldHistoryForm = ({
  objectId,
  configuration,
  readOnly,
  onSaved,
}: {
  objectId: string;
  configuration: FieldHistoryConfiguration;
  readOnly: boolean;
  onSaved: () => Promise<unknown>;
}) => {
  const { t } = useLingui();
  const [enabled, setEnabled] = useState(configuration.enabled);
  const [selected, setSelected] = useState(() =>
    configuration.fieldIds.filter((id) =>
      configuration.availableFields.some((field) => field.id === id),
    ),
  );
  const [search, setSearch] = useState('');
  const [error, setError] = useState(false);
  const [publish, { loading }] = useMutation(
    ReplaceFieldHistoryConfigurationDocument,
    { context: { disableAutomaticRetry: true } },
  );
  const save = async () => {
    setError(false);
    try {
      await publish({
        variables: {
          objectId,
          input: {
            enabled,
            fieldIds: selected,
            expectedRevision: configuration.revision,
          },
        },
      });
      await onSaved();
    } catch {
      setError(true);
    }
  };
  const disabled = readOnly || loading;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  return (
    <StyledSettings>
      <h3>{t`Field History Tracking`}</h3>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={disabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        {t`Track changes to Lead fields`}
      </label>
      <p>{t`Changes are tracked from activation. Disabling tracking preserves existing history.`}</p>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t`Search fields`}
        aria-label={t`Search fields`}
      />
      <fieldset disabled={disabled}>
        <legend>{t`Tracked fields`}</legend>
        {configuration.availableFields
          .filter(({ label, name }) =>
            `${label} ${name}`.toLocaleLowerCase().includes(normalizedSearch),
          )
          .map((field) => (
            <label key={field.id}>
              <input
                type="checkbox"
                checked={selected.includes(field.id)}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((ids) =>
                    checked
                      ? [...ids, field.id]
                      : ids.filter((id) => id !== field.id),
                  );
                }}
              />
              {field.label} <span>({field.name})</span>
            </label>
          ))}
      </fieldset>
      <div>
        <Button
          title={t`Save tracking settings`}
          accent="blue"
          disabled={disabled || (enabled && !selected.length)}
          onClick={() => void save()}
        />
      </div>
      {error && (
        <p role="alert">{t`Tracking settings could not be saved. Reload the configuration before trying again.`}</p>
      )}
    </StyledSettings>
  );
};

export const SettingsFieldHistory = ({
  objectId,
  readOnly,
}: {
  objectId: string;
  readOnly: boolean;
}) => {
  const { t } = useLingui();
  const query = useQuery(GetFieldHistoryConfigurationDocument, {
    variables: { objectId },
    fetchPolicy: 'no-cache',
  });
  const configuration = query.data?.inconnectFieldHistoryConfiguration as
    | FieldHistoryConfiguration
    | undefined;
  if (query.loading || query.error || !configuration) {
    return (
      <p role="status">
        {query.loading
          ? t`Loading field history settings…`
          : t`Field history administration is unavailable.`}
      </p>
    );
  }
  return (
    <SettingsFieldHistoryForm
      key={`${objectId}:${configuration.revision ?? ''}`}
      objectId={objectId}
      configuration={configuration}
      readOnly={readOnly}
      onSaved={() => query.refetch()}
    />
  );
};
