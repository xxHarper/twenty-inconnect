import { useMutation } from '@apollo/client/react';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { Tag } from 'twenty-ui/data-display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { ReplaceFieldDependenciesDocument } from '~/generated-metadata/fieldDependencies';
import { useFieldDependencies } from '@/settings/data-model/field-dependencies/hooks/useFieldDependencies';
import {
  type FieldDependency,
  type FieldDependencySet,
  getFieldDependencyOptionKey,
  isFieldDependencyPairAllowed,
} from '@/settings/data-model/field-dependencies/utils/fieldDependencies';

const StyledSection = styled.section`
  display: grid;
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;
`;

const StyledFields = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[4]};

  label {
    display: grid;
    gap: ${themeCssVariables.spacing[2]};
  }

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const StyledMatrix = styled.div`
  overflow: auto;
  max-height: 60vh;

  table {
    border-collapse: collapse;
  }

  th,
  td {
    border: 1px solid ${themeCssVariables.border.color.medium};
    padding: ${themeCssVariables.spacing[2]};
    text-align: center;
  }
`;

type Props = {
  objectMetadataItem: EnrichedObjectMetadataItem;
  readonly: boolean;
};

export const SettingsObjectFieldDependencies = (props: Props) => {
  const { t } = useLingui();
  const { data, loading, error, refetch } = useFieldDependencies(
    props.objectMetadataItem.id,
  );

  if (!data) {
    return (
      <StyledSection>
        <div role="status">
          {loading
            ? t`Loading field dependencies…`
            : t`Field dependencies are unavailable.`}
        </div>
        {!!error && <Button title={t`Reload`} onClick={() => void refetch()} />}
      </StyledSection>
    );
  }

  return (
    <FieldDependenciesEditor
      {...props}
      initialSet={data.inconnectFieldDependencies}
      reload={async () => (await refetch()).data?.inconnectFieldDependencies}
    />
  );
};

const FieldDependenciesEditor = ({
  objectMetadataItem,
  readonly,
  initialSet,
  reload,
}: Props & {
  initialSet: FieldDependencySet;
  reload: () => Promise<FieldDependencySet | undefined>;
}) => {
  const { t } = useLingui();
  const [persisted, setPersisted] = useState(initialSet);
  const [draft, setDraft] = useState<FieldDependency>();
  const [originalDependentId, setOriginalDependentId] = useState<string>();
  const [status, setStatus] = useState('');
  const [replace, { loading }] = useMutation(ReplaceFieldDependenciesDocument);

  const fields = objectMetadataItem.fields.filter(
    (field) => field.isActive && field.type === FieldMetadataType.SELECT,
  );
  const controller = fields.find(
    (field) => field.id === draft?.controllerFieldId,
  );
  const dependent = fields.find(
    (field) => field.id === draft?.dependentFieldId,
  );
  const remaining = persisted.dependencies.filter(
    (rule) => rule.dependentFieldId !== originalDependentId,
  );
  const controllerChoices = fields.filter(
    (field) =>
      !remaining.some((rule) => rule.dependentFieldId === field.id) &&
      field.id !== dependent?.id,
  );
  const dependentChoices = fields.filter(
    (field) =>
      !remaining.some(
        (rule) =>
          rule.controllerFieldId === field.id ||
          rule.dependentFieldId === field.id,
      ) && field.id !== controller?.id,
  );

  const publish = async (dependencies: FieldDependency[]) => {
    setStatus('');
    try {
      const result = await replace({
        variables: {
          objectId: objectMetadataItem.id,
          expectedRevision: persisted.revision,
          dependencies,
        },
        refetchQueries: ['GetFieldDependencies'],
      });

      if (result.data) {
        setPersisted(result.data.replaceInconnectFieldDependencies);
        setDraft(undefined);
        setOriginalDependentId(undefined);
        setStatus(t`Field dependencies saved.`);
      }
    } catch (error) {
      const code = CombinedGraphQLErrors.is(error)
        ? error.errors[0]?.extensions?.code
        : undefined;

      if (code === 'CONFLICT') {
        setStatus(t`Field dependencies changed. Reload before saving again.`);
      } else if (code === 'BAD_USER_INPUT') {
        setStatus(
          t`Check that both fields and all options still exist and that the fields do not form a chain.`,
        );
      } else {
        setStatus(t`Could not save field dependencies.`);
      }
    }
  };

  const edit = (rule?: FieldDependency) => {
    setStatus('');
    setOriginalDependentId(rule?.dependentFieldId);
    setDraft(
      rule ?? { controllerFieldId: '', dependentFieldId: '', pairs: [] },
    );
  };

  return (
    <StyledSection>
      <div>
        {t`Changes can leave existing records with combinations that are no longer allowed. Existing records keep their values until someone edits the controller or dependent field.`}
      </div>
      {persisted.dependencies.map((rule) => {
        const controllerLabel = fields.find(
          (field) => field.id === rule.controllerFieldId,
        )?.label;
        const dependentLabel = fields.find(
          (field) => field.id === rule.dependentFieldId,
        )?.label;

        return (
          <Button
            key={rule.dependentFieldId}
            title={`${controllerLabel ?? t`Unavailable field`} → ${dependentLabel ?? t`Unavailable field`}`}
            onClick={() => edit(rule)}
            disabled={loading}
            variant="secondary"
          />
        );
      })}
      {fields.length < 2 && (
        <div>{t`Add two active Select fields to create a dependency.`}</div>
      )}
      <StyledFields>
        {!readonly && (
          <Button
            title={t`New dependency`}
            onClick={() => edit()}
            disabled={loading || fields.length < 2}
          />
        )}
        <Button
          title={t`Reload`}
          variant="secondary"
          disabled={loading}
          onClick={async () => {
            try {
              const refreshed = await reload();
              if (refreshed) {
                setPersisted(refreshed);
                setDraft(undefined);
                setOriginalDependentId(undefined);
                setStatus('');
              }
            } catch {
              setStatus(t`Could not reload field dependencies.`);
            }
          }}
        />
      </StyledFields>
      {draft && (
        <>
          <StyledFields>
            <label>
              {t`Controlling field`}
              <select
                value={draft.controllerFieldId}
                disabled={readonly || loading}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    controllerFieldId: event.target.value,
                    pairs: [],
                  })
                }
              >
                <option value="">{t`Select a field`}</option>
                {controllerChoices.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t`Dependent field`}
              <select
                value={draft.dependentFieldId}
                disabled={readonly || loading}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    dependentFieldId: event.target.value,
                    pairs: [],
                  })
                }
              >
                <option value="">{t`Select a field`}</option>
                {dependentChoices.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.label}
                  </option>
                ))}
              </select>
            </label>
          </StyledFields>
          {controller && dependent && (
            <StyledMatrix>
              <table aria-label={t`Allowed option combinations`}>
                <thead>
                  <tr>
                    <th scope="col">{dependent.label}</th>
                    {controller.options?.map((option) => (
                      <th scope="col" key={getFieldDependencyOptionKey(option)}>
                        <Tag text={option.label} color={option.color} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dependent.options?.map((dependentOption) => {
                    const dependentOptionKey =
                      getFieldDependencyOptionKey(dependentOption);

                    return (
                      <tr key={dependentOptionKey}>
                        <th scope="row">
                          <Tag
                            text={dependentOption.label}
                            color={dependentOption.color}
                          />
                        </th>
                        {controller.options?.map((controlOption) => {
                          const controllerOptionKey =
                            getFieldDependencyOptionKey(controlOption);
                          const checked = isFieldDependencyPairAllowed(
                            draft,
                            controllerOptionKey,
                            dependentOptionKey,
                          );

                          return (
                            <td key={controllerOptionKey}>
                              <input
                                type="checkbox"
                                aria-label={`${controlOption.label} → ${dependentOption.label}`}
                                checked={checked}
                                disabled={readonly || loading}
                                onChange={(event) =>
                                  setDraft({
                                    ...draft,
                                    pairs: event.target.checked
                                      ? [
                                          ...draft.pairs,
                                          {
                                            controllerOptionKey,
                                            dependentOptionKey,
                                          },
                                        ]
                                      : draft.pairs.filter(
                                          (pair) =>
                                            pair.controllerOptionKey !==
                                              controllerOptionKey ||
                                            pair.dependentOptionKey !==
                                              dependentOptionKey,
                                        ),
                                  })
                                }
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StyledMatrix>
          )}
          {!readonly && (
            <StyledFields>
              <Button
                title={t`Save`}
                disabled={loading || !controller || !dependent}
                onClick={() => void publish([...remaining, draft])}
              />
              {originalDependentId && (
                <Button
                  title={t`Deactivate dependency`}
                  variant="secondary"
                  disabled={loading}
                  onClick={() => void publish(remaining)}
                />
              )}
            </StyledFields>
          )}
        </>
      )}
      <div role="status">{status}</div>
    </StyledSection>
  );
};
