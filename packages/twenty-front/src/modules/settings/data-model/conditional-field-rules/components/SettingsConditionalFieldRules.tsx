import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { useConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules';
import {
  type ConditionalFieldRule,
  type ConditionalFieldRuleSet,
  isConditionalFieldRuleTarget,
  isConditionalFieldValuePresent,
  matchesConditionalFieldRule,
} from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { ReplaceConditionalFieldRulesDocument } from '~/generated-metadata/conditionalFieldRules';

const StyledForm = styled.section`
  display: grid;
  gap: ${themeCssVariables.spacing[4]};
  min-width: 0;

  label {
    display: grid;
    gap: ${themeCssVariables.spacing[1]};
    min-width: 0;
  }

  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    max-width: 100%;
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const StyledRow = styled.div`
  align-items: start;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const EMPTY: ConditionalFieldRule = {
  fieldId: '',
  visibility: 'always',
  required: 'optional',
  condition: null,
};
const SAMPLE_LIMIT = 100;

const HistorySample = ({
  object,
  rule,
}: {
  object: EnrichedObjectMetadataItem;
  rule: ConditionalFieldRule;
}) => {
  const { t } = useLingui();
  const permission = useObjectPermissionsForObject(object.id);
  const target = object.readableFields.find(
    (field) => field.id === rule.fieldId,
  );
  const controller = object.readableFields.find(
    (field) => field.id === rule.condition?.controllerFieldId,
  );
  const canCheck =
    permission.canReadObjectRecords &&
    !!target &&
    (rule.required === 'always' || (rule.required === 'when' && !!controller));
  const query = useFindManyRecords({
    objectNameSingular: object.nameSingular,
    recordGqlFields: {
      id: true,
      ...(target && { [target.name]: true }),
      ...(controller && { [controller.name]: true }),
    },
    limit: SAMPLE_LIMIT,
    skip: !canCheck,
    fetchPolicy: 'network-only',
  });

  if (!canCheck || query.error) {
    return (
      <p role="status">{t`This sample requires read permission for the affected fields.`}</p>
    );
  }

  if (query.loading) {
    return <p role="status">{t`Checking accessible records…`}</p>;
  }

  const checked = query.records.length;
  const incomplete = query.records.filter(
    (record) =>
      target &&
      (rule.required === 'always' ||
        (controller &&
          matchesConditionalFieldRule(
            rule,
            controller,
            record[controller.name],
          ))) &&
      !isConditionalFieldValuePresent(record[target.name]),
  ).length;

  return (
    <p role="status">{t`Found ${incomplete} incomplete records in a sample of ${checked} accessible records.`}</p>
  );
};

export const SettingsConditionalFieldRules = ({
  object,
  readonly,
}: {
  object: EnrichedObjectMetadataItem;
  readonly: boolean;
}) => {
  const { t } = useLingui();
  const { data, loading, error, refetch } = useConditionalFieldRules(object.id);

  if (!data) {
    return (
      <div role="status">
        {loading ? t`Loading field rules…` : t`Field rules are unavailable.`}
        {error && (
          <Button
            title={t`Reload`}
            onClick={() => void refetch().catch(() => {})}
          />
        )}
      </div>
    );
  }

  return (
    <ConditionalFieldRuleEditor
      object={object}
      readonly={readonly}
      initial={data.inconnectConditionalFieldRules}
      reload={async () =>
        (await refetch()).data?.inconnectConditionalFieldRules
      }
    />
  );
};

const ConditionalFieldRuleEditor = ({
  object,
  readonly,
  initial,
  reload,
}: {
  object: EnrichedObjectMetadataItem;
  readonly: boolean;
  initial: ConditionalFieldRuleSet;
  reload: () => Promise<ConditionalFieldRuleSet | undefined>;
}) => {
  const { t } = useLingui();
  const [persisted, setPersisted] = useState(initial);
  const [draft, setDraft] = useState<ConditionalFieldRule>();
  const [editing, setEditing] = useState<string>();
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('');
  const [replace, { loading }] = useMutation(
    ReplaceConditionalFieldRulesDocument,
  );
  const remaining = persisted.rules.filter((rule) => rule.fieldId !== editing);
  const fields = object.fields.filter(isConditionalFieldRuleTarget);
  const needsCondition =
    draft?.visibility === 'when' || draft?.required === 'when';
  const controller = object.fields.find(
    (field) => field.id === draft?.condition?.controllerFieldId,
  );
  const isConfigured =
    !!draft?.fieldId &&
    (!needsCondition ||
      (!!controller &&
        controller.options?.some(
          (option) =>
            getFieldDependencyOptionKey(option) === draft.condition?.optionKey,
        )));
  const update = (rule: ConditionalFieldRule) => {
    setPreview(false);
    setDraft(rule);
  };
  const open = (rule?: ConditionalFieldRule) => {
    setEditing(rule?.fieldId);
    setStatus('');
    update(rule ?? EMPTY);
  };
  const publish = async (rules: ConditionalFieldRule[]) => {
    try {
      const result = await replace({
        variables: {
          objectId: object.id,
          rules,
          expectedRevision: persisted.revision,
        },
        refetchQueries: ['GetConditionalFieldRules'],
      });
      if (result.data) {
        setPersisted(result.data.replaceInconnectConditionalFieldRules);
        setDraft(undefined);
        setPreview(false);
        setStatus(t`Field rules saved.`);
      }
    } catch (error) {
      const code =
        CombinedGraphQLErrors.is(error) && error.errors[0]?.extensions?.code;
      setStatus(
        code === 'CONFLICT'
          ? t`Field rules changed. Reload before saving.`
          : code === 'BAD_USER_INPUT'
            ? t`Check the field, the condition and whether any rule requires a hidden field.`
            : t`Could not save field rules.`,
      );
    }
  };

  return (
    <StyledForm>
      <div>{t`Publishing a rule can leave historical records incomplete. Their values are preserved. Check an accessible sample before saving.`}</div>
      <StyledRow>
        {persisted.rules.map((rule) => (
          <Button
            key={rule.fieldId}
            variant="secondary"
            title={
              fields.find((field) => field.id === rule.fieldId)?.label ??
              t`Unavailable field`
            }
            onClick={() => open(rule)}
            disabled={loading}
          />
        ))}
        {!readonly && (
          <Button
            title={t`New field rule`}
            onClick={() => open()}
            disabled={
              loading ||
              fields.every((field) =>
                persisted.rules.some((rule) => rule.fieldId === field.id),
              )
            }
          />
        )}
        <Button
          title={t`Reload`}
          variant="secondary"
          disabled={loading}
          onClick={async () => {
            try {
              const next = await reload();
              if (next) {
                setPersisted(next);
                setDraft(undefined);
                setPreview(false);
                setStatus('');
              }
            } catch {
              setStatus(t`Could not reload field rules.`);
            }
          }}
        />
      </StyledRow>
      {draft && (
        <>
          <StyledRow>
            <label>
              {t`Field`}
              <select
                value={draft.fieldId}
                disabled={readonly || loading}
                onChange={(event) =>
                  update({
                    ...draft,
                    fieldId: event.target.value,
                    condition: null,
                  })
                }
              >
                <option value="">{t`Select a field`}</option>
                {fields
                  .filter(
                    (field) =>
                      !remaining.some((rule) => rule.fieldId === field.id),
                  )
                  .map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t`Visibility`}
              <select
                value={draft.visibility}
                disabled={readonly || loading}
                onChange={(event) => {
                  const visibility =
                    event.target.value === 'when' ? 'when' : 'always';
                  update({
                    ...draft,
                    visibility,
                    ...(visibility === 'when' &&
                      draft.required === 'always' && { required: 'when' }),
                  });
                }}
              >
                <option value="always">{t`Always visible`}</option>
                <option value="when">{t`Visible when the condition matches`}</option>
              </select>
            </label>
            <label>
              {t`Required`}
              <select
                value={draft.required}
                disabled={readonly || loading}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    value === 'optional' ||
                    value === 'always' ||
                    value === 'when'
                  )
                    update({ ...draft, required: value });
                }}
              >
                <option value="optional">{t`Optional`}</option>
                <option
                  value="always"
                  disabled={draft.visibility === 'when'}
                >{t`Always required`}</option>
                <option value="when">{t`Required when the condition matches`}</option>
              </select>
            </label>
          </StyledRow>
          {needsCondition && (
            <StyledRow>
              <label>
                {t`Controlling field`}
                <select
                  value={draft.condition?.controllerFieldId ?? ''}
                  disabled={readonly || loading}
                  onChange={(event) =>
                    update({
                      ...draft,
                      condition: {
                        controllerFieldId: event.target.value,
                        optionKey: '',
                      },
                    })
                  }
                >
                  <option value="">{t`Select a field`}</option>
                  {object.fields
                    .filter(
                      (field) =>
                        field.isActive &&
                        field.type === FieldMetadataType.SELECT &&
                        field.id !== draft.fieldId,
                    )
                    .map((field) => (
                      <option key={field.id} value={field.id}>
                        {field.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {t`Equals option`}
                <select
                  value={draft.condition?.optionKey ?? ''}
                  disabled={readonly || loading || !controller}
                  onChange={(event) =>
                    controller &&
                    update({
                      ...draft,
                      condition: {
                        controllerFieldId: controller.id,
                        optionKey: event.target.value,
                      },
                    })
                  }
                >
                  <option value="">{t`Select an option`}</option>
                  {controller?.options?.map((option) => (
                    <option
                      key={getFieldDependencyOptionKey(option)}
                      value={getFieldDependencyOptionKey(option)}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </StyledRow>
          )}
          {!readonly && (
            <StyledRow>
              <Button
                title={t`Save`}
                disabled={loading || !isConfigured}
                onClick={() =>
                  void publish([
                    ...remaining,
                    {
                      ...draft,
                      condition: needsCondition ? draft.condition : null,
                    },
                  ])
                }
              />
              {editing && (
                <Button
                  title={t`Remove field rule`}
                  variant="secondary"
                  disabled={loading}
                  onClick={() => void publish(remaining)}
                />
              )}
              {isConfigured && draft.required !== 'optional' && (
                <Button
                  title={t`Check accessible records`}
                  variant="secondary"
                  disabled={loading || preview}
                  onClick={() => setPreview(true)}
                />
              )}
            </StyledRow>
          )}
          {preview && <HistorySample object={object} rule={draft} />}
        </>
      )}
      <div role="status">{status}</div>
    </StyledForm>
  );
};
