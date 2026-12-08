import { useMutation } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  commercialContactFieldChoices,
  defaultContactRequirements,
  SettingsCommercialContactRequirements,
} from '@/inconnect-commercial-process/components/SettingsCommercialContactRequirements';
import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import {
  type CommercialConfiguration,
  type CommercialDefinition,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { PublishCommercialProcessDocument } from '~/generated-metadata/commercialProcess';

const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));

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

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  margin-top: ${themeCssVariables.spacing[4]};
`;

type Choice = { id: string; label: string };
const usable = (
  fields: FieldMetadataItem[] | undefined,
  type: FieldMetadataType,
) =>
  (fields ?? []).filter(
    (field) => field.type === type && field.isActive && !field.isSystem,
  );

export const SettingsCommercialProcess = ({
  object,
  readOnly,
}: {
  object: EnrichedObjectMetadataItem;
  readOnly: boolean;
}) => {
  const { t } = useLingui();
  const query = useCommercialProcess(object.id);
  if (!query.configuration) {
    return (
      <p role="status">
        {query.loading
          ? t`Loading commercial process…`
          : t`Commercial process settings are unavailable.`}
      </p>
    );
  }

  return (
    <CommercialProcessSettingsForm
      key={`${object.id}:${query.configuration.revision ?? ''}`}
      object={object}
      configuration={query.configuration}
      readOnly={readOnly}
      reload={async () => {
        await query.refetch();
      }}
    />
  );
};

const CommercialProcessSettingsForm = ({
  object,
  configuration,
  readOnly,
  reload,
}: {
  object: EnrichedObjectMetadataItem;
  configuration: CommercialConfiguration;
  readOnly: boolean;
  reload: () => Promise<void>;
}) => {
  const { t } = useLingui();
  const { objectMetadataItems } = useObjectMetadataItems();
  const [draft, setDraft] = useState<Partial<CommercialDefinition>>(
    configuration.definition ?? {},
  );
  const [contact, setContact] = useState(
    configuration.definition?.contactRequirements ?? defaultContactRequirements,
  );
  const [status, setStatus] = useState('');
  const [publish, { loading }] = useMutation(PublishCommercialProcessDocument);
  const selectFields = usable(object.fields, FieldMetadataType.SELECT);
  const stage = selectFields.find((field) => field.id === draft.stageFieldId);
  const otherObjects = objectMetadataItems.filter(
    (item) =>
      item.id !== object.id &&
      !item.isSystem &&
      !item.isRemote &&
      usable(item.fields, FieldMetadataType.RELATION).some(
        (field) =>
          field.relation?.targetObjectMetadata.id === object.id &&
          field.relation?.type === 'MANY_TO_ONE',
      ),
  );
  const folio = otherObjects.find(({ id }) => id === draft.folioObjectId);
  const folioRelations = usable(
    folio?.fields,
    FieldMetadataType.RELATION,
  ).filter(
    (field) =>
      field.relation?.targetObjectMetadata.id === object.id &&
      field.relation.type === 'MANY_TO_ONE',
  );
  const inverseId = folioRelations.find(
    (field) => field.id === draft.folioLeadFieldId,
  )?.relation?.targetFieldMetadata.id;
  const stageOptions = (stage?.options ?? []).map((option) => ({
    id: getFieldDependencyOptionKey(option),
    label: option.label,
  }));
  const disabled = readOnly || loading;
  const contactChoices = commercialContactFieldChoices(
    object.fields,
    stage,
    draft.phaseFieldId,
    contact.sourceFieldId,
  );
  const contactConfigured =
    contactChoices.stages.some(
      (option) =>
        getFieldDependencyOptionKey(option) === contact.originStageOptionKey,
    ) &&
    contactChoices.sources.some(({ id }) => id === contact.sourceFieldId) &&
    contactChoices.phones.some(({ id }) => id === contact.phoneFieldId) &&
    contact.exemptSourceOptionKeys.every((key) =>
      contactChoices.sourceOptions.some(
        (option) => getFieldDependencyOptionKey(option) === key,
      ),
    ) &&
    [
      contact.longCallSeconds,
      contact.minimumLongCalls,
      contact.minimumShortCalls,
    ].every(
      (value) => Number.isInteger(value) && value > 0 && value <= 2_147_483_647,
    );
  const choices: {
    key: Exclude<keyof CommercialDefinition, 'contactRequirements'>;
    label: string;
    options: Choice[];
  }[] = [
    { key: 'stageFieldId', label: t`Stage field`, options: selectFields },
    {
      key: 'phaseFieldId',
      label: t`Phase field`,
      options: selectFields.filter(({ id }) => id !== draft.stageFieldId),
    },
    {
      key: 'discardedOptionKey',
      label: t`Discarded stage`,
      options: stageOptions,
    },
    {
      key: 'completedOptionKey',
      label: t`Completed stage`,
      options: stageOptions.filter(({ id }) => id !== draft.discardedOptionKey),
    },
    {
      key: 'discardDescriptionFieldId',
      label: t`Discard description field`,
      options: usable(object.fields, FieldMetadataType.TEXT),
    },
    {
      key: 'discardBusinessFieldId',
      label: t`Discard business category field`,
      options: selectFields.filter(
        ({ id }) => ![draft.stageFieldId, draft.phaseFieldId].includes(id),
      ),
    },
    {
      key: 'folioObjectId',
      label: t`Folio object`,
      options: otherObjects.map(({ id, labelSingular }) => ({
        id,
        label: labelSingular,
      })),
    },
    {
      key: 'folioNumberFieldId',
      label: t`Folio number field`,
      options: usable(folio?.fields, FieldMetadataType.TEXT).filter(
        ({ isUnique }) => isUnique,
      ),
    },
    {
      key: 'folioDateFieldId',
      label: t`Folio date field`,
      options: usable(folio?.fields, FieldMetadataType.DATE),
    },
    {
      key: 'folioLeadFieldId',
      label: t`Folio relationship to this object`,
      options: folioRelations,
    },
  ];
  const configured =
    !!inverseId &&
    choices.every(({ key, options }) =>
      options.some(({ id }) => id === draft[key]),
    );
  const update = (key: (typeof choices)[number]['key'], value: string) => {
    if (key === 'stageFieldId') {
      setContact((current) => ({ ...current, originStageOptionKey: '' }));
    }
    setDraft((current) => ({
      ...current,
      [key]: value,
      ...(key === 'stageFieldId' && {
        discardedOptionKey: '',
        completedOptionKey: '',
      }),
      ...(key === 'folioObjectId' && {
        folioNumberFieldId: '',
        folioDateFieldId: '',
        folioLeadFieldId: '',
      }),
    }));
  };
  const save = async (definition: Partial<CommercialDefinition> | null) => {
    setStatus('');
    try {
      await publish({
        variables: {
          objectId: object.id,
          expectedRevision: configuration.revision,
          definition,
        },
      });
      await reload();
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : t`Could not publish the commercial process.`,
      );
    }
  };

  return (
    <>
      <p>{configuration.definition ? t`Published` : t`Unpublished`}</p>
      <p>{t`Publish after configuring Field Dependencies and the two required discard fields in Conditional Field Rules.`}</p>
      <StyledFields>
        {choices.map(({ key, label, options }) => (
          <label key={key}>
            {label}
            <select
              disabled={disabled}
              value={draft[key] ?? ''}
              onChange={(event) => update(key, event.target.value)}
            >
              <option value="">{t`Select an option`}</option>
              {options.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </StyledFields>
      <SettingsCommercialContactRequirements
        choices={contactChoices}
        value={contact}
        disabled={disabled}
        onChange={(patch) =>
          setContact((current) => ({ ...current, ...patch }))
        }
      />
      <StyledActions>
        {!readOnly && (
          <Button
            title={t`Publish`}
            disabled={
              !configured || loading || (contact.enabled && !contactConfigured)
            }
            onClick={() =>
              void save({
                ...draft,
                leadFoliosFieldId: inverseId,
                contactRequirements: contactConfigured ? contact : undefined,
              })
            }
          />
        )}
        {!readOnly && configuration.definition && (
          <Button
            title={t`Deactivate`}
            variant="secondary"
            disabled={loading}
            onClick={() => void save(null)}
          />
        )}
        <Button
          title={t`Reload`}
          variant="secondary"
          disabled={loading}
          onClick={() =>
            void reload().catch(() =>
              setStatus(t`Could not reload the process.`),
            )
          }
        />
      </StyledActions>
      {status && <p role="alert">{status}</p>}
    </>
  );
};
