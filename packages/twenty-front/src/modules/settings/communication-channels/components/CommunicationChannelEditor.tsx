import {
  type CommunicationChannel,
  type CommunicationChannelDraft,
  type CommunicationChannelSettings,
} from '@/settings/communication-channels/communicationChannelsApi';
import { SaveAndCancelButtons } from '@/settings/components/SaveAndCancelButtons/SaveAndCancelButtons';
import { Select } from '@/ui/input/components/Select';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { TextArea } from '@/ui/input/components/TextArea';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconAlertTriangle, IconX } from 'twenty-ui/icon';
import { Callout } from 'twenty-ui/feedback';
import { Button } from 'twenty-ui/input';
import { Section } from 'twenty-ui/layout';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { H2Title } from 'twenty-ui/typography';

const StyledFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledAssignment = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
  overflow-wrap: anywhere;
`;

type AssignmentPickerProps = {
  id: string;
  title: string;
  addLabel: string;
  choices: { id: string; name: string; email?: string | null }[];
  selected: string[];
  disabled: boolean;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
};

const AssignmentPicker = ({
  id,
  title,
  addLabel,
  choices,
  selected,
  disabled,
  onAdd,
  onRemove,
}: AssignmentPickerProps) => {
  const { t } = useLingui();
  const choiceById = new Map(choices.map((choice) => [choice.id, choice]));
  const options = choices
    .filter((choice) => !selected.includes(choice.id))
    .map((choice) => ({
      label: choice.email ? `${choice.name} (${choice.email})` : choice.name,
      value: choice.id,
    }));

  return (
    <Section>
      <H2Title title={title} />
      <StyledFields>
        {selected.map((selectedId) => {
          const name =
            choiceById.get(selectedId)?.name ??
            t`Unavailable assignment (${selectedId})`;

          return (
            <StyledAssignment key={selectedId}>
              <span>{name}</span>
              <Button
                title={t`Remove ${name}`}
                Icon={IconX}
                variant="tertiary"
                disabled={disabled}
                onClick={() => onRemove(selectedId)}
              />
            </StyledAssignment>
          );
        })}
        <Select
          dropdownId={id}
          label={addLabel}
          options={options}
          emptyOption={{ label: t`Choose an assignment`, value: '' }}
          value=""
          disabled={disabled || options.length === 0}
          fullWidth
          withSearchInput
          onChange={(value) => {
            if (value) onAdd(value);
          }}
        />
      </StyledFields>
    </Section>
  );
};

type CommunicationChannelEditorProps = {
  channel: CommunicationChannel | null;
  settings: CommunicationChannelSettings;
  saving: boolean;
  error: string | null;
  onSave: (draft: CommunicationChannelDraft) => void;
  onCancel: () => void;
};

export const CommunicationChannelEditor = ({
  channel,
  settings,
  saving,
  error,
  onSave,
  onCancel,
}: CommunicationChannelEditorProps) => {
  const { t } = useLingui();
  const [draft, setDraft] = useState<CommunicationChannelDraft>({
    name: channel?.name ?? '',
    description: channel?.description ?? '',
    isActive: channel?.isActive ?? false,
    teamIds: channel?.teamIds ?? [],
    workspaceMemberIds: channel?.workspaceMemberIds ?? [],
  });

  const updateAssignments = (
    key: 'teamIds' | 'workspaceMemberIds',
    id: string,
    add: boolean,
  ) => {
    setDraft((current) => ({
      ...current,
      [key]: add
        ? [...new Set([...current[key], id])]
        : current[key].filter((value) => value !== id),
    }));
  };

  const nameLength = draft.name.trim().length;
  const descriptionLength = draft.description?.trim().length ?? 0;
  const isValid =
    nameLength > 0 && nameLength <= 100 && descriptionLength <= 1000;

  return (
    <>
      {error && (
        <Callout
          variant="error"
          Icon={IconAlertTriangle}
          title={t`Changes could not be saved`}
          description={error}
        />
      )}
      <Section>
        <H2Title title={channel ? t`Edit channel` : t`New channel`} />
        <StyledFields>
          <SettingsTextInput
            instanceId="communication-channel-name"
            label={t`Name`}
            value={draft.name}
            maxLength={100}
            disabled={saving}
            fullWidth
            onChange={(name) => setDraft((current) => ({ ...current, name }))}
          />
          <TextArea
            textAreaId="communication-channel-description"
            label={t`Description (optional)`}
            value={draft.description ?? ''}
            disabled={saving}
            onChange={(description) =>
              setDraft((current) => ({ ...current, description }))
            }
          />
          {descriptionLength > 1000 && (
            <span role="alert">{t`Use 1,000 characters or fewer for the description.`}</span>
          )}
          <Select
            dropdownId="communication-channel-status"
            label={t`Administrative status`}
            options={[
              { label: t`Inactive`, value: 'inactive' },
              { label: t`Active`, value: 'active' },
            ]}
            value={draft.isActive ? 'active' : 'inactive'}
            disabled={saving}
            fullWidth
            onChange={(status) =>
              setDraft((current) => ({
                ...current,
                isActive: status === 'active',
              }))
            }
          />
        </StyledFields>
      </Section>
      <AssignmentPicker
        id="communication-channel-team"
        title={t`Commercial Teams`}
        addLabel={t`Add a commercial team`}
        choices={settings.teams}
        selected={draft.teamIds}
        disabled={saving}
        onAdd={(id) => updateAssignments('teamIds', id, true)}
        onRemove={(id) => updateAssignments('teamIds', id, false)}
      />
      <AssignmentPicker
        id="communication-channel-member"
        title={t`Individual access`}
        addLabel={t`Add a workspace member`}
        choices={settings.members}
        selected={draft.workspaceMemberIds}
        disabled={saving}
        onAdd={(id) => updateAssignments('workspaceMemberIds', id, true)}
        onRemove={(id) => updateAssignments('workspaceMemberIds', id, false)}
      />
      <SaveAndCancelButtons
        isLoading={saving}
        isSaveDisabled={saving || !isValid}
        isCancelDisabled={saving}
        onCancel={onCancel}
        onSave={() => {
          if (isValid && !saving) onSave(draft);
        }}
      />
    </>
  );
};
