import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { CommunicationChannelWhatsappSenders } from '@/settings/communication-channels/components/CommunicationChannelWhatsappSenders';
import { CommunicationChannelVoiceLines } from '@/settings/communication-channels/components/CommunicationChannelVoiceLines';
import { CommunicationChannelEditor } from '@/settings/communication-channels/components/CommunicationChannelEditor';
import {
  type CommunicationChannel,
  type CommunicationChannelDraft,
  type CommunicationChannelSettings,
  CommunicationChannelsApiError,
  fetchCommunicationChannels,
  saveCommunicationChannel,
} from '@/settings/communication-channels/communicationChannelsApi';
import { SettingsOptionCardContentButton } from '@/settings/components/SettingsOptions/SettingsOptionCardContentButton';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsSkeletonLoader } from '@/settings/components/SettingsSkeletonLoader';
import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useLingui } from '@lingui/react/macro';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SettingsPath } from 'twenty-shared/types';
import { getSettingsPath } from 'twenty-shared/utils';
import { Callout } from 'twenty-ui/feedback';
import { IconAlertTriangle, IconMessage, IconPlus } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';
import { Section } from 'twenty-ui/layout';
import { Card } from 'twenty-ui/surfaces';
import { H2Title } from 'twenty-ui/typography';

type Selection = { channel: CommunicationChannel | null };

const CommunicationChannelsPage = () => {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [settings, setSettings] = useState<CommunicationChannelSettings>();
  const [voiceChannel, setVoiceChannel] = useState<CommunicationChannel>();
  const [whatsappChannel, setWhatsappChannel] =
    useState<CommunicationChannel>();
  const [selection, setSelection] = useState<Selection>();
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveRequest, setSaveRequest] = useState<AbortController | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);
  const saving = saveRequest !== null;

  const leaveIfAccessLost = useCallback(
    (error: unknown) => {
      if (
        error instanceof CommunicationChannelsApiError &&
        [401, 403].includes(error.status)
      ) {
        setSettings(undefined);
        setVoiceChannel(undefined);
        setWhatsappChannel(undefined);
        setSelection(undefined);
        navigate(getSettingsPath(SettingsPath.ProfilePage), { replace: true });

        return true;
      }

      return false;
    },
    [navigate],
  );

  const reload = () => {
    setSettings(undefined);
    setLoadError(false);
    setLoadVersion((version) => version + 1);
  };

  useEffect(() => {
    const request = new AbortController();

    fetchCommunicationChannels(request.signal)
      .then((result) => {
        if (!request.signal.aborted) setSettings(result);
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted && !leaveIfAccessLost(error)) {
          setLoadError(true);
        }
      });

    return () => request.abort();
  }, [leaveIfAccessLost, loadVersion]);

  useEffect(() => () => saveRequest?.abort(), [saveRequest]);

  const save = async (draft: CommunicationChannelDraft) => {
    if (!selection || saving) return;
    const request = new AbortController();
    setSaveRequest(request);
    setSaveError(null);

    try {
      await saveCommunicationChannel(draft, selection.channel, request.signal);
      if (request.signal.aborted) return;
      setSelection(undefined);
      reload();
    } catch (error) {
      if (request.signal.aborted || leaveIfAccessLost(error)) return;
      const code =
        error instanceof CommunicationChannelsApiError ? error.code : undefined;

      if (code === 'STALE_CHANNEL') {
        setSaveError(
          t`This channel was changed by someone else. Cancel and reload the channel before editing it again.`,
        );
      } else if (code === 'DUPLICATE_CHANNEL_NAME') {
        setSaveError(t`A channel already uses this name.`);
      } else if (code === 'INVALID_ASSIGNMENT') {
        setSaveError(
          t`A selected team or member is no longer available. Remove that assignment or reload the channel.`,
        );
      } else {
        setSaveError(
          t`The channel could not be saved. Check the values and try again.`,
        );
      }
    } finally {
      if (!request.signal.aborted) setSaveRequest(null);
    }
  };

  return (
    <SettingsPageLayout
      title={t`Communication Channels`}
      icon={<IconMessage />}
      links={[
        { children: t`Workspace`, href: getSettingsPath(SettingsPath.General) },
        { children: t`Communication Channels` },
      ]}
      actionButton={
        settings &&
        !selection &&
        !voiceChannel &&
        !whatsappChannel &&
        !loadError ? (
          <Button
            title={t`New channel`}
            Icon={IconPlus}
            variant="primary"
            accent="blue"
            onClick={() => setSelection({ channel: null })}
          />
        ) : undefined
      }
    >
      <SettingsPageContainer>
        <Section>
          <H2Title
            title={t`Communication Channels`}
            description={t`Configure channel access for teams and members. Manage Voice lines and WhatsApp senders for each channel.`}
          />
        </Section>
        {loadError ? (
          <Callout
            variant="error"
            Icon={IconAlertTriangle}
            title={t`Communication channels could not be loaded`}
            description={t`Reload to retrieve the current channel configuration.`}
            action={{ label: t`Reload`, onClick: reload }}
          />
        ) : !settings ? (
          <SettingsSkeletonLoader />
        ) : whatsappChannel ? (
          <CommunicationChannelWhatsappSenders
            key={whatsappChannel.id}
            channel={whatsappChannel}
            onClose={() => setWhatsappChannel(undefined)}
            onAccessLost={leaveIfAccessLost}
          />
        ) : voiceChannel ? (
          <CommunicationChannelVoiceLines
            key={voiceChannel.id}
            channel={voiceChannel}
            onClose={() => setVoiceChannel(undefined)}
            onAccessLost={leaveIfAccessLost}
          />
        ) : selection ? (
          <CommunicationChannelEditor
            key={selection.channel?.id ?? 'new'}
            channel={selection.channel}
            settings={settings}
            saving={saving}
            error={saveError}
            onSave={(draft) => void save(draft)}
            onCancel={() => {
              setSelection(undefined);
              setSaveError(null);
              reload();
            }}
          />
        ) : settings.channels.length === 0 ? (
          <Section>{t`No communication channels configured.`}</Section>
        ) : (
          <Section>
            <Card rounded>
              {settings.channels.map((channel) => (
                <SettingsOptionCardContentButton
                  key={channel.id}
                  title={channel.name}
                  description={channel.isActive ? t`Active` : t`Inactive`}
                  Button={
                    <>
                      <Button
                        title={t`WhatsApp senders`}
                        aria-label={t`WhatsApp senders for ${channel.name}`}
                        variant="tertiary"
                        onClick={() => setWhatsappChannel(channel)}
                      />
                      <Button
                        title={t`Voice lines`}
                        aria-label={t`Voice lines for ${channel.name}`}
                        variant="tertiary"
                        onClick={() => setVoiceChannel(channel)}
                      />
                      <Button
                        title={t`Edit ${channel.name}`}
                        variant="secondary"
                        onClick={() => setSelection({ channel })}
                      />
                    </>
                  }
                />
              ))}
            </Card>
          </Section>
        )}
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};

export const SettingsCommunicationChannels = () => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);

  return currentWorkspace ? (
    <CommunicationChannelsPage key={currentWorkspace.id} />
  ) : null;
};
