import {
  type ChannelVoiceLine,
  type ChannelVoiceLineDraft,
  type ChannelVoiceSettings,
  type CommunicationChannel,
  CommunicationChannelsApiError,
  fetchChannelVoiceLines,
  saveChannelVoiceLine,
} from '@/settings/communication-channels/communicationChannelsApi';
import { SaveAndCancelButtons } from '@/settings/components/SaveAndCancelButtons/SaveAndCancelButtons';
import { SettingsOptionCardContentButton } from '@/settings/components/SettingsOptions/SettingsOptionCardContentButton';
import { SettingsSkeletonLoader } from '@/settings/components/SettingsSkeletonLoader';
import { Select } from '@/ui/input/components/Select';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { Callout } from 'twenty-ui/feedback';
import { IconAlertTriangle } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';
import { Section } from 'twenty-ui/layout';
import { Card } from 'twenty-ui/surfaces';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { H2Title } from 'twenty-ui/typography';

const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
`;

const emptyLine: ChannelVoiceLineDraft = {
  name: '',
  number: '',
  connectionKey: '',
  isActive: false,
  inbound: false,
  outbound: false,
};

export const CommunicationChannelVoiceLines = ({
  channel,
  onClose,
  onAccessLost,
}: {
  channel: CommunicationChannel;
  onClose: () => void;
  onAccessLost: (error: unknown) => boolean;
}) => {
  const { t } = useLingui();
  const [settings, setSettings] = useState<ChannelVoiceSettings>();
  const [editing, setEditing] = useState<{ line: ChannelVoiceLine | null }>();
  const [draft, setDraft] = useState(emptyLine);
  const [error, setError] = useState<'load' | 'save' | 'conflict'>();
  const [request, setRequest] = useState<AbortController>();
  const [version, setVersion] = useState(0);
  const connection = settings?.connections.find(
    ({ key }) => key === draft.connectionKey,
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchChannelVoiceLines(channel.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSettings(result);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted && !onAccessLost(failure))
          setError('load');
      });
    return () => controller.abort();
  }, [channel.id, onAccessLost, version]);

  useEffect(() => () => request?.abort(), [request]);

  const edit = (line: ChannelVoiceLine | null) => {
    setError(undefined);
    setDraft(
      line
        ? {
            name: line.name,
            number: line.number,
            connectionKey: line.connectionKey,
            isActive: line.isActive,
            inbound: line.inbound,
            outbound: line.outbound,
          }
        : emptyLine,
    );
    setEditing({ line });
  };

  const valid =
    draft.name.trim().length > 0 &&
    /^\+[1-9]\d{1,14}$/.test(draft.number) &&
    Boolean(connection);
  const save = async () => {
    if (!editing || !valid || request) return;
    const controller = new AbortController();
    setRequest(controller);
    setError(undefined);
    try {
      const result = await saveChannelVoiceLine(
        channel.id,
        draft,
        editing.line,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setSettings(result);
      setEditing(undefined);
    } catch (failure) {
      if (!controller.signal.aborted && !onAccessLost(failure)) {
        setError(
          failure instanceof CommunicationChannelsApiError &&
            failure.status === 409
            ? 'conflict'
            : 'save',
        );
      }
    } finally {
      if (!controller.signal.aborted) setRequest(undefined);
    }
  };
  const toggle = (
    field: 'isActive' | 'inbound' | 'outbound',
    label: string,
  ) => (
    <Select
      dropdownId={`communication-channel-voice-${field}`}
      label={label}
      options={[
        { label: t`Enabled`, value: 'yes' },
        { label: t`Disabled`, value: 'no' },
      ]}
      value={draft[field] ? 'yes' : 'no'}
      disabled={Boolean(request)}
      onChange={(value) =>
        setDraft((current) => ({ ...current, [field]: value === 'yes' }))
      }
      fullWidth
    />
  );
  const errorLabels = {
    load: t`Voice lines could not be loaded.`,
    save: t`The Voice line could not be saved. Check the number and connection.`,
    conflict: t`The configuration changed or the number or connection is already in use. Reload to continue.`,
  };

  return (
    <Section>
      <H2Title title={t`Voice lines for ${channel.name}`} />
      <StyledFields>
        {error && (
          <Callout
            variant="error"
            Icon={IconAlertTriangle}
            title={t`Voice line configuration`}
            description={errorLabels[error]}
            action={
              error === 'save'
                ? undefined
                : {
                    label: t`Reload`,
                    onClick: () => {
                      setEditing(undefined);
                      setError(undefined);
                      setSettings(undefined);
                      setVersion((revision) => revision + 1);
                    },
                  }
            }
          />
        )}
        {!settings && error !== 'load' && <SettingsSkeletonLoader />}
        {settings && !editing && (
          <>
            {settings.lines.length > 0 && (
              <Card rounded>
                {settings.lines.map((line) => {
                  const inbound = !line.inbound
                    ? t`Inbound disabled`
                    : line.readiness.inbound
                      ? t`Inbound ready`
                      : t`Inbound setup pending`;
                  const outbound = !line.outbound
                    ? t`Outbound disabled`
                    : line.readiness.outbound
                      ? t`Outbound ready`
                      : t`Outbound setup pending`;
                  const state = line.isActive ? t`Active` : t`Inactive`;
                  return (
                    <SettingsOptionCardContentButton
                      key={line.id}
                      title={line.name}
                      description={[line.number, state, inbound, outbound].join(
                        ' · ',
                      )}
                      Button={
                        <Button
                          title={t`Edit ${line.name}`}
                          variant="secondary"
                          onClick={() => edit(line)}
                        />
                      }
                    />
                  );
                })}
              </Card>
            )}
            {settings.connections.length === 0 && (
              <span>{t`No Voice connections are configured for this workspace.`}</span>
            )}
            <Button
              title={t`New Voice line`}
              variant="secondary"
              disabled={settings.connections.length === 0}
              onClick={() => edit(null)}
            />
          </>
        )}
        {settings && editing && (
          <>
            <SettingsTextInput
              instanceId="communication-channel-voice-name"
              label={t`Name`}
              value={draft.name}
              maxLength={100}
              onChange={(name) => setDraft((current) => ({ ...current, name }))}
              disabled={Boolean(request)}
              fullWidth
            />
            <Select
              dropdownId="communication-channel-voice-connection"
              label={t`Twilio connection`}
              options={settings.connections.map(({ name, key }) => ({
                label: name,
                value: key,
              }))}
              emptyOption={{ label: t`Choose a connection`, value: '' }}
              value={draft.connectionKey}
              onChange={(connectionKey) =>
                setDraft((current) => ({ ...current, connectionKey }))
              }
              disabled={Boolean(request)}
              fullWidth
            />
            <SettingsTextInput
              instanceId="communication-channel-voice-number"
              label={t`Phone number (E.164)`}
              value={draft.number}
              maxLength={16}
              onChange={(number) =>
                setDraft((current) => ({ ...current, number: number.trim() }))
              }
              disabled={Boolean(request)}
              fullWidth
            />
            {connection?.existingNumber && !editing.line && (
              <Button
                title={t`Use existing Voice number`}
                variant="tertiary"
                disabled={Boolean(request)}
                onClick={() => {
                  const number = connection.existingNumber;
                  if (number) setDraft((current) => ({ ...current, number }));
                }}
              />
            )}
            {toggle('isActive', t`Administrative status`)}
            {toggle('inbound', t`Incoming calls`)}
            {toggle('outbound', t`Outgoing calls`)}
            <SaveAndCancelButtons
              isLoading={Boolean(request)}
              isSaveDisabled={!valid || Boolean(request)}
              isCancelDisabled={Boolean(request)}
              onSave={() => void save()}
              onCancel={() => {
                setEditing(undefined);
                setError(undefined);
              }}
            />
          </>
        )}
        {!editing && (
          <Button
            title={t`Back to channels`}
            variant="tertiary"
            onClick={onClose}
          />
        )}
      </StyledFields>
    </Section>
  );
};
