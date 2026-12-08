import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { FieldMetadataType } from 'twenty-shared/types';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type CommercialContactRequirements } from '@/inconnect-commercial-process/types/CommercialProcess';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';

const StyledSettings = styled.fieldset`
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  margin: ${themeCssVariables.spacing[4]} 0 0;
  min-width: 0;

  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: ${themeCssVariables.spacing[2]};
  }
`;

export const defaultContactRequirements: CommercialContactRequirements = {
  enabled: false,
  originStageOptionKey: '',
  sourceFieldId: '',
  exemptSourceOptionKeys: [],
  phoneFieldId: '',
  longCallSeconds: 10,
  minimumLongCalls: 1,
  minimumShortCalls: 2,
  exemptExistingFolio: true,
  exemptShortMexicanPhone: true,
};

const stableOptions = (field: FieldMetadataItem | undefined) =>
  (field?.options ?? []).filter(({ id }) => !!id);

export const commercialContactFieldChoices = (
  fields: FieldMetadataItem[],
  stage: FieldMetadataItem | undefined,
  phaseId: string | undefined,
  sourceId: string,
) => {
  const available = fields.filter(
    ({ isActive, isSystem }) => isActive && !isSystem,
  );
  const sources = available.filter(
    ({ id, type }) =>
      type === FieldMetadataType.SELECT && id !== stage?.id && id !== phaseId,
  );
  return {
    sources,
    phones: available.filter(({ type }) => type === FieldMetadataType.PHONES),
    stages: stableOptions(stage),
    sourceOptions: stableOptions(sources.find(({ id }) => id === sourceId)),
  };
};

export const SettingsCommercialContactRequirements = ({
  choices,
  value,
  disabled,
  onChange,
}: {
  choices: ReturnType<typeof commercialContactFieldChoices>;
  value: CommercialContactRequirements;
  disabled: boolean;
  onChange: (patch: Partial<CommercialContactRequirements>) => void;
}) => {
  const { t } = useLingui();
  const callFields = [
    { key: 'longCallSeconds', label: t`Long call minimum seconds` },
    { key: 'minimumLongCalls', label: t`Required long calls` },
    { key: 'minimumShortCalls', label: t`Required short calls` },
  ] as const;
  const currentOptionKeys = new Set(
    choices.sourceOptions.map(getFieldDependencyOptionKey),
  );
  const hasMissingSources = value.exemptSourceOptionKeys.some(
    (key) => !currentOptionKeys.has(key),
  );

  return (
    <StyledSettings disabled={disabled}>
      <legend>{t`Contact requirements`}</legend>
      <label>
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(event) => onChange({ enabled: event.target.checked })}
        />
        {t`Require contact before leaving a stage`}
      </label>
      {value.enabled && (
        <>
          <label>
            {t`Stage that requires contact`}
            <select
              value={value.originStageOptionKey}
              onChange={(event) =>
                onChange({ originStageOptionKey: event.target.value })
              }
            >
              <option value="">{t`Select an option`}</option>
              {choices.stages.map((option) => (
                <option
                  key={option.id}
                  value={getFieldDependencyOptionKey(option)}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t`Lead source field`}
            <select
              value={value.sourceFieldId}
              onChange={(event) =>
                onChange({
                  sourceFieldId: event.target.value,
                  exemptSourceOptionKeys: [],
                })
              }
            >
              <option value="">{t`Select an option`}</option>
              {choices.sources.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {!!choices.sourceOptions.length && (
            <fieldset>
              <legend>{t`Exempt source options`}</legend>
              {choices.sourceOptions.map((option) => {
                const key = getFieldDependencyOptionKey(option);
                return (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={value.exemptSourceOptionKeys.includes(key)}
                      onChange={(event) =>
                        onChange({
                          exemptSourceOptionKeys: event.target.checked
                            ? [...value.exemptSourceOptionKeys, key]
                            : value.exemptSourceOptionKeys.filter(
                                (item) => item !== key,
                              ),
                        })
                      }
                    />
                    {option.label}
                  </label>
                );
              })}
            </fieldset>
          )}
          {hasMissingSources && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  exemptSourceOptionKeys: value.exemptSourceOptionKeys.filter(
                    (key) => currentOptionKeys.has(key),
                  ),
                })
              }
            >
              {t`Remove unavailable source options`}
            </button>
          )}
          <label>
            {t`Phone field`}
            <select
              value={value.phoneFieldId}
              onChange={(event) =>
                onChange({ phoneFieldId: event.target.value })
              }
            >
              <option value="">{t`Select an option`}</option>
              {choices.phones.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {callFields.map(({ key, label }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={1}
                max={2_147_483_647}
                step={1}
                value={Number.isFinite(value[key]) ? value[key] : ''}
                onChange={(event) =>
                  onChange({ [key]: event.target.valueAsNumber })
                }
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={value.exemptExistingFolio}
              onChange={(event) =>
                onChange({ exemptExistingFolio: event.target.checked })
              }
            />
            {t`Exempt leads with a valid linked Folio`}
          </label>
          <label>
            <input
              type="checkbox"
              checked={value.exemptShortMexicanPhone}
              onChange={(event) =>
                onChange({ exemptShortMexicanPhone: event.target.checked })
              }
            />
            {t`Exempt invalid Mexican phone numbers with fewer than 10 national digits`}
          </label>
        </>
      )}
    </StyledSettings>
  );
};
