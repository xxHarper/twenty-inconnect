import {
  type LeadCaptureConfiguration,
  type LeadCaptureFieldOption,
  type LeadCaptureForm,
  type LeadCaptureMapping,
  type LeadCaptureMetaKey,
  type LeadCaptureMetaSamples,
  type LeadCaptureMetaForm,
  type LeadCaptureSettingsData,
  type LeadCaptureValue,
  leadCaptureApi,
} from '@/settings/lead-capture/leadCaptureApi';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

export const StyledLeadCaptureRows = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
`;

export const StyledLeadCaptureToolbar = styled.div`
  align-items: end;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

export const StyledLeadCaptureLabel = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: grid;
  gap: ${themeCssVariables.spacing[1]};

  input,
  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    color: ${themeCssVariables.font.color.primary};
    font: inherit;
    min-height: 32px;
    padding: 4px 8px;
  }
`;

const StyledMappingRow = styled.div`
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]};
`;

type ValueControlProps = {
  label: string;
  field: Omit<LeadCaptureFieldOption, 'id'>;
  value?: LeadCaptureValue;
  onChange: (value: LeadCaptureValue | undefined) => void;
  required?: boolean;
};

const ValueControl = ({
  label,
  field,
  value,
  onChange,
  required,
}: ValueControlProps) => {
  const { t } = useLingui();
  const options =
    field.type === 'BOOLEAN' && !field.options.length
      ? [
          { value: 'true', label: t`Yes` },
          { value: 'false', label: t`No` },
        ]
      : field.options;
  if (field.type === 'MULTI_SELECT') {
    return (
      <StyledLeadCaptureLabel>
        {label}
        <select
          multiple
          value={Array.isArray(value) ? value : []}
          onChange={(event) => {
            const values = Array.from(
              event.currentTarget.selectedOptions,
              ({ value: option }) => option,
            );
            onChange(values.length ? values : undefined);
          }}
          required={required}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </StyledLeadCaptureLabel>
    );
  }
  if (options.length || ['BOOLEAN', 'SELECT'].includes(field.type)) {
    return (
      <StyledLeadCaptureLabel>
        {label}
        <select
          value={value === undefined ? '' : String(value)}
          onChange={(event) => onChange(event.currentTarget.value || undefined)}
          required={required}
        >
          <option value="">{t`Select a value`}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </StyledLeadCaptureLabel>
    );
  }
  const type =
    field.type === 'NUMBER'
      ? 'number'
      : field.type === 'DATE'
        ? 'date'
        : field.type === 'DATE_TIME'
          ? 'text'
          : field.type === 'EMAILS'
            ? 'email'
            : 'text';
  return (
    <StyledLeadCaptureLabel>
      {label}
      <input
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={value === undefined ? '' : String(value)}
        maxLength={2000}
        required={required}
        onChange={(event) => onChange(event.currentTarget.value || undefined)}
      />
    </StyledLeadCaptureLabel>
  );
};

type LeadCaptureFormEditorProps = {
  settings: LeadCaptureSettingsData;
  form: LeadCaptureMetaForm;
  saved?: LeadCaptureForm;
  busy: boolean;
  canActivate: boolean;
  onSave: (configuration: LeadCaptureConfiguration, active: boolean) => void;
  onError: (issue: unknown) => void;
};

export const LeadCaptureFormEditor = ({
  settings,
  form,
  saved,
  busy,
  canActivate,
  onSave,
  onError,
}: LeadCaptureFormEditorProps) => {
  const { t } = useLingui();
  const [initial] = useState<LeadCaptureConfiguration>(() => ({
    identityQuestion: '',
    unit: '',
    assignee: { kind: 'FIXED', memberId: '' },
    mappings: [],
  }));
  const [draft, setDraft] = useState(saved?.configuration ?? initial);
  const [active, setActive] = useState(saved?.active ?? false);
  const [samples, setSamples] = useState<Record<string, string>>({});
  const [metadataSamples, setMetadataSamples] =
    useState<LeadCaptureMetaSamples>({});
  const metaSources: { key: LeadCaptureMetaKey; label: string }[] = [
    { key: 'campaignId', label: t`Campaign ID` },
    { key: 'campaignName', label: t`Campaign Name` },
    { key: 'adSetId', label: t`Ad Set ID` },
    { key: 'adSetName', label: t`Ad Set Name` },
    { key: 'adId', label: t`Ad ID` },
    { key: 'adName', label: t`Ad Name` },
    { key: 'formId', label: t`Form ID` },
    { key: 'formName', label: t`Form Name` },
    { key: 'pageId', label: t`Page ID` },
    { key: 'pageName', label: t`Page Name` },
    { key: 'leadId', label: t`Lead ID` },
    { key: 'createdTime', label: t`Created Time` },
    { key: 'platform', label: t`Platform` },
    { key: 'organic', label: t`Is Organic` },
  ];
  const [preview, setPreview] = useState<{ label: string; value: unknown }[]>(
    [],
  );
  const [previewing, setPreviewing] = useState(false);
  const updateMapping = (index: number, update: LeadCaptureMapping) =>
    setDraft((current) => ({
      ...current,
      mappings: current.mappings.map((entry, key) =>
        key === index ? update : entry,
      ),
    }));
  const eligibleQuestions = form.questions.filter(({ type }) =>
    [
      'PHONE',
      'PHONE_OTP',
      'WORK_PHONE_NUMBER',
      'USER_PROVIDED_PHONE_NUMBER',
      'WHATSAPP_NUMBER',
      'CUSTOM',
    ].includes(type),
  );
  const metaKeys = new Set(
    draft.mappings.flatMap(({ meta }) => (meta ? [meta] : [])),
  );
  const showPreview = async () => {
    setPreviewing(true);
    setPreview([]);
    try {
      const answers = form.questions
        .filter(({ key }) => samples[key])
        .map(({ key }) => ({ name: key, values: [samples[key]] }));
      const metadata = Object.fromEntries(
        Object.entries(metadataSamples).filter(
          ([key, value]) =>
            metaSources.some(
              (source) => source.key === key && metaKeys.has(source.key),
            ) && value !== '',
        ),
      );
      setPreview(
        (await leadCaptureApi.preview(draft, answers, metadata)).values,
      );
    } catch (issue) {
      onError(issue);
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft, active);
      }}
    >
      <fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0 }}>
        <StyledLeadCaptureRows>
          <StyledLeadCaptureToolbar>
            <StyledLeadCaptureLabel>
              {t`Primary phone question`}
              <select
                value={draft.identityQuestion}
                required
                onChange={(event) => {
                  const identityQuestion = event.target.value;
                  setDraft((current) => ({ ...current, identityQuestion }));
                }}
              >
                <option value="">{t`Select a question`}</option>
                {eligibleQuestions.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label || item.key}
                  </option>
                ))}
              </select>
            </StyledLeadCaptureLabel>
            <ValueControl
              field={settings.unit}
              label={settings.unit.label}
              required
              value={draft.unit}
              onChange={(unit) =>
                setDraft((current) => ({
                  ...current,
                  unit: String(unit ?? ''),
                }))
              }
            />
            <StyledLeadCaptureLabel>
              {t`Assignment`}
              <select
                value={draft.assignee.kind}
                onChange={(event) => {
                  const kind = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    assignee:
                      kind === 'FIXED'
                        ? { kind: 'FIXED', memberId: '' }
                        : { kind: 'ROUND_ROBIN', teamId: '' },
                  }));
                }}
              >
                <option value="FIXED">{t`Fixed owner`}</option>
                <option value="ROUND_ROBIN">{t`Round Robin`}</option>
              </select>
            </StyledLeadCaptureLabel>
            <StyledLeadCaptureLabel>
              {draft.assignee.kind === 'FIXED' ? t`Owner` : t`Commercial team`}
              <select
                required
                value={
                  draft.assignee.kind === 'FIXED'
                    ? draft.assignee.memberId
                    : draft.assignee.teamId
                }
                onChange={(event) => {
                  const id = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    assignee:
                      current.assignee.kind === 'FIXED'
                        ? { kind: 'FIXED', memberId: id }
                        : { kind: 'ROUND_ROBIN', teamId: id },
                  }));
                }}
              >
                <option value="">{t`Select a recipient`}</option>
                {(draft.assignee.kind === 'FIXED'
                  ? settings.members
                  : settings.teams
                ).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name || item.id}
                  </option>
                ))}
              </select>
            </StyledLeadCaptureLabel>
          </StyledLeadCaptureToolbar>
          {draft.mappings.map((entry, index) => {
            const field = settings.fields.find(
              ({ id }) => id === entry.fieldId,
            );
            const mode =
              entry.meta !== undefined
                ? 'META'
                : entry.question !== undefined
                  ? 'ANSWER'
                  : 'FIXED';
            return (
              <StyledMappingRow key={`${index}-${entry.fieldId}`}>
                <StyledLeadCaptureToolbar>
                  <StyledLeadCaptureLabel>
                    {t`Lead field`}
                    <select
                      required
                      value={entry.fieldId}
                      onChange={(event) =>
                        updateMapping(index, {
                          fieldId: event.target.value,
                          ...(mode === 'ANSWER'
                            ? { question: '' }
                            : mode === 'META'
                              ? { meta: entry.meta }
                              : {}),
                        })
                      }
                    >
                      <option value="">{t`Select a Lead field`}</option>
                      {settings.fields
                        .filter(
                          ({ id }) =>
                            id === entry.fieldId ||
                            !draft.mappings.some((item) => item.fieldId === id),
                        )
                        .map(({ id, label }) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </StyledLeadCaptureLabel>
                  <StyledLeadCaptureLabel>
                    {t`Value source`}
                    <select
                      value={mode}
                      onChange={(event) =>
                        updateMapping(index, {
                          fieldId: entry.fieldId,
                          ...(event.target.value === 'ANSWER'
                            ? { question: '' }
                            : event.target.value === 'META'
                              ? { meta: 'campaignId' }
                              : {}),
                        })
                      }
                    >
                      <option value="ANSWER">{t`Form answer`}</option>
                      <option value="FIXED">{t`Fixed value`}</option>
                      <option value="META">{t`Meta advertising metadata`}</option>
                    </select>
                  </StyledLeadCaptureLabel>
                  {mode === 'ANSWER' && (
                    <StyledLeadCaptureLabel>
                      {t`Question`}
                      <select
                        required
                        value={entry.question}
                        onChange={(event) =>
                          updateMapping(index, {
                            ...entry,
                            question: event.target.value,
                          })
                        }
                      >
                        <option value="">{t`Select a question`}</option>
                        {form.questions.map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.label || item.key}
                          </option>
                        ))}
                      </select>
                    </StyledLeadCaptureLabel>
                  )}
                  {mode === 'META' && (
                    <StyledLeadCaptureLabel>
                      {t`Meta field`}
                      <select
                        required
                        value={entry.meta}
                        onChange={(event) => {
                          const source = metaSources.find(
                            ({ key }) => key === event.target.value,
                          );
                          if (source)
                            updateMapping(index, {
                              fieldId: entry.fieldId,
                              meta: source.key,
                            });
                        }}
                      >
                        {metaSources.map(({ key, label }) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </StyledLeadCaptureLabel>
                  )}
                  {field && mode !== 'META' && (
                    <ValueControl
                      field={field}
                      label={
                        mode === 'FIXED'
                          ? t`Fixed value`
                          : t`Default if unanswered`
                      }
                      required={mode === 'FIXED'}
                      value={mode === 'FIXED' ? entry.fixed : entry.fallback}
                      onChange={(value) =>
                        updateMapping(
                          index,
                          mode === 'FIXED'
                            ? { ...entry, fixed: value }
                            : { ...entry, fallback: value },
                        )
                      }
                    />
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    title={t`Remove mapping`}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        mappings: current.mappings.filter(
                          (_, item) => item !== index,
                        ),
                      }))
                    }
                  />
                </StyledLeadCaptureToolbar>
              </StyledMappingRow>
            );
          })}
          <StyledLeadCaptureToolbar>
            <Button
              type="button"
              variant="secondary"
              title={t`Add mapping`}
              disabled={
                draft.mappings.length >= 60 ||
                draft.mappings.some(({ fieldId }) => !fieldId) ||
                !settings.fields.some(
                  ({ id }) =>
                    !draft.mappings.some(({ fieldId }) => fieldId === id),
                )
              }
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  mappings: [
                    ...current.mappings,
                    { fieldId: '', question: '' },
                  ],
                }))
              }
            />
            {!settings.fields.some(
              ({ id }) => !draft.mappings.some(({ fieldId }) => fieldId === id),
            ) && (
              <span>{t`All eligible Lead fields are mapped. Add a compatible custom field or remove a mapping.`}</span>
            )}
            <label>
              <input
                type="checkbox"
                checked={active}
                disabled={!canActivate}
                onChange={(event) => setActive(event.target.checked)}
              />
              {t`Activate this form`}
            </label>
            <Button
              type="submit"
              variant="primary"
              title={t`Save configuration`}
              disabled={busy || (active && !canActivate)}
            />
          </StyledLeadCaptureToolbar>
          <details>
            <summary>{t`Preview with sample answers`}</summary>
            <StyledLeadCaptureToolbar>
              {form.questions.map(({ key, label }) => (
                <StyledLeadCaptureLabel key={key}>
                  {label || key}
                  <input
                    value={samples[key] ?? ''}
                    maxLength={2000}
                    onChange={(event) => {
                      const answer = event.target.value;
                      setSamples((current) => ({
                        ...current,
                        [key]: answer,
                      }));
                    }}
                  />
                </StyledLeadCaptureLabel>
              ))}
              {metaSources
                .filter(({ key }) => metaKeys.has(key))
                .map(({ key, label }) => (
                  <StyledLeadCaptureLabel key={key}>
                    {t`Sample`} {label}
                    {key === 'organic' ? (
                      <select
                        value={
                          metadataSamples[key] === undefined
                            ? ''
                            : String(metadataSamples[key])
                        }
                        onChange={(event) => {
                          const value = event.target.value;
                          setMetadataSamples((current) => ({
                            ...current,
                            [key]: value === '' ? undefined : value === 'true',
                          }));
                        }}
                      >
                        <option value="">{t`Unavailable`}</option>
                        <option value="true">{t`Yes`}</option>
                        <option value="false">{t`No`}</option>
                      </select>
                    ) : (
                      <input
                        value={String(metadataSamples[key] ?? '')}
                        maxLength={2000}
                        onChange={(event) => {
                          const value = event.target.value;
                          setMetadataSamples((current) => ({
                            ...current,
                            [key]: value,
                          }));
                        }}
                      />
                    )}
                  </StyledLeadCaptureLabel>
                ))}
              <Button
                type="button"
                title={t`Validate mapping`}
                onClick={() => void showPreview()}
                disabled={previewing || !draft.identityQuestion}
              />
            </StyledLeadCaptureToolbar>
            {preview.length > 0 && (
              <dl>
                {preview.map(({ label, value }, index) => (
                  <div key={`${label}-${index}`}>
                    <dt>{label}</dt>
                    <dd>
                      {typeof value === 'object'
                        ? JSON.stringify(value)
                        : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </details>
        </StyledLeadCaptureRows>
      </fieldset>
    </form>
  );
};
