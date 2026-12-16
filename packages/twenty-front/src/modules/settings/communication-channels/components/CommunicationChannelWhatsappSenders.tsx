import { type CommunicationChannel } from '@/settings/communication-channels/communicationChannelsApi';
import {
  activateWhatsappChannels,
  fetchWhatsappSenders,
  saveWhatsappSender,
  type WhatsappSender,
  type WhatsappSenderDraft,
  type WhatsappSenderSettings,
} from '@/settings/communication-channels/whatsappSendersApi';
import {
  MetaWhatsappSenderFields,
  type MetaWhatsappSenderDraft,
} from '@/settings/communication-channels/components/MetaWhatsappSenderFields';
import { SettingsOptionCardContentButton } from '@/settings/components/SettingsOptions/SettingsOptionCardContentButton';
import { SettingsSkeletonLoader } from '@/settings/components/SettingsSkeletonLoader';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { Section } from 'twenty-ui/layout';
import { Card } from 'twenty-ui/surfaces';
import { H2Title } from 'twenty-ui/typography';

const StyledForm = styled.form`
  display: grid;
  gap: 12px;
  max-width: 440px;
`;

const StyledLabel = styled.label`
  display: grid;
  gap: 4px;
`;

const StyledActions = styled.div`
  display: flex;
  gap: 8px;
`;

const defaults: WhatsappSenderDraft = {
  name: '',
  isActive: false,
  inbound: false,
  outbound: false,
  verified: false,
};

const SenderEditor = ({
  sender,
  settings,
  saving,
  onSubmit,
  onCancel,
}: {
  sender: WhatsappSender | null;
  settings: WhatsappSenderSettings;
  saving: boolean;
  onSubmit: (body: object) => void;
  onCancel: () => void;
}) => {
  const { t } = useLingui();
  const [draft, setDraft] = useState<WhatsappSenderDraft>(sender ?? defaults);
  const [connectionId, setConnectionId] = useState('');
  const [number, setNumber] = useState(sender?.number ?? '');
  const [accountSid, setAccountSid] = useState('');
  const [authToken, setAuthToken] = useState('');
  const application = settings.metaApplications.find(
    (app) => app.appId === sender?.metaAppId,
  );
  const [provider, setProvider] = useState(sender?.provider ?? 'TWILIO');
  const [meta, setMeta] = useState<MetaWhatsappSenderDraft>({
    appId: sender?.metaAppId ?? '',
    wabaId: sender?.wabaId ?? '',
    phoneNumberId: sender?.phoneNumberId ?? '',
    existingAppId: '',
    graphVersion: application?.graphVersion ?? 'v25.0',
    rotate: false,
  });
  const token = authToken ? { authToken } : {};
  const values = {
    name: draft.name,
    isActive: draft.isActive,
    inbound: draft.inbound,
    outbound: draft.outbound,
    verified: draft.verified,
  };

  return (
    <StyledForm
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        const form = new FormData(event.currentTarget);
        const secrets = {
          accessToken: String(form.get('accessToken') ?? ''),
          appSecret: String(form.get('appSecret') ?? ''),
          verifyToken: String(form.get('verifyToken') ?? ''),
        };
        if (sender !== null) {
          const credentials =
            provider === 'TWILIO'
              ? token
              : meta.rotate && application !== undefined
                ? {
                    metaApplication: {
                      revision: application.revision,
                      graphVersion: meta.graphVersion,
                      secrets,
                    },
                  }
                : {};
          onSubmit({ ...values, ...credentials, revision: sender.revision });
        } else if (connectionId) {
          onSubmit({ ...values, kind: 'existing', connectionId });
        } else if (provider === 'META') {
          onSubmit({
            ...values,
            kind: 'meta',
            number,
            wabaId: meta.wabaId,
            phoneNumberId: meta.phoneNumberId,
            application: meta.existingAppId
              ? { kind: 'existing', appId: meta.existingAppId }
              : {
                  kind: 'new',
                  appId: meta.appId,
                  graphVersion: meta.graphVersion,
                  secrets,
                },
          });
        } else {
          onSubmit({ ...values, kind: 'new', number, accountSid, ...token });
        }
      }}
    >
      {sender === null && settings.connections.length > 0 && (
        <StyledLabel>
          {t`Messaging connection`}
          <select
            value={connectionId}
            onChange={(event) => setConnectionId(event.target.value)}
          >
            <option value="">{t`Prepare a new connection`}</option>
            {settings.connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.name} · {connection.number}
              </option>
            ))}
          </select>
        </StyledLabel>
      )}
      {!connectionId && sender === null && (
        <StyledLabel>
          {t`WhatsApp provider`}
          <select
            value={provider}
            onChange={(event) =>
              setProvider(event.target.value === 'META' ? 'META' : 'TWILIO')
            }
          >
            <option value="TWILIO">{t`Twilio WhatsApp`}</option>
            <option value="META">{t`Meta WhatsApp Cloud API`}</option>
          </select>
        </StyledLabel>
      )}
      <StyledLabel>
        {t`Sender name`}
        <input
          required
          maxLength={100}
          value={draft.name}
          onChange={(event) =>
            setDraft((current) => ({ ...current, name: event.target.value }))
          }
        />
      </StyledLabel>
      {!connectionId && (
        <>
          <StyledLabel>
            {t`WhatsApp number`}
            <input
              type="tel"
              value={number}
              required
              readOnly={sender !== null}
              onChange={(event) => setNumber(event.target.value)}
            />
          </StyledLabel>
          {provider === 'TWILIO' && sender === null && (
            <StyledLabel>
              {t`Twilio Account SID`}
              <input
                required
                pattern="AC[0-9a-fA-F]{32}"
                autoComplete="off"
                value={accountSid}
                onChange={(event) => setAccountSid(event.target.value)}
              />
            </StyledLabel>
          )}
          {provider === 'META' ? (
            <MetaWhatsappSenderFields
              draft={meta}
              onChange={(change) =>
                setMeta((current) => ({ ...current, ...change }))
              }
              applications={settings.metaApplications}
              editing={sender !== null}
            />
          ) : (
            <StyledLabel>
              {sender === null
                ? t`Twilio Auth Token`
                : t`New Twilio Auth Token`}
              <input
                type="password"
                pattern="[0-9a-fA-F]{32}"
                autoComplete="new-password"
                value={authToken}
                onChange={(event) => setAuthToken(event.target.value)}
              />
            </StyledLabel>
          )}
        </>
      )}
      {(
        [
          ['isActive', t`Sender active`],
          ['inbound', t`Receive messages`],
          ['outbound', t`Send messages`],
          [
            'verified',
            provider === 'META' && !connectionId
              ? t`I confirmed that this number and application are configured for WhatsApp in Meta`
              : t`I confirmed that this number is configured for WhatsApp in Twilio`,
          ],
        ] as const
      ).map(([key, label]) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={draft[key]}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                [key]: event.target.checked,
              }))
            }
          />{' '}
          {label}
        </label>
      ))}
      <StyledActions>
        <Button
          type="submit"
          title={t`Save sender`}
          variant="primary"
          accent="blue"
          disabled={saving}
        />
        <Button
          type="button"
          title={t`Cancel`}
          variant="secondary"
          onClick={onCancel}
          disabled={saving}
        />
      </StyledActions>
    </StyledForm>
  );
};

export const CommunicationChannelWhatsappSenders = ({
  channel,
  onClose,
  onAccessLost,
}: {
  channel: CommunicationChannel;
  onClose: () => void;
  onAccessLost: (error: unknown) => boolean;
}) => {
  const { t } = useLingui();
  const [settings, setSettings] = useState<WhatsappSenderSettings>();
  const [editing, setEditing] = useState<{ sender: WhatsappSender | null }>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<AbortController>();
  const [confirmActivate, setConfirmActivate] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWhatsappSenders(channel.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSettings(data);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted && !onAccessLost(failure))
          setError(true);
      });

    return () => controller.abort();
  }, [channel.id, version, onAccessLost]);

  useEffect(() => () => pending?.abort(), [pending]);

  const run = async (action: (signal: AbortSignal) => Promise<unknown>) => {
    if (pending) return;
    const controller = new AbortController();
    setPending(controller);
    setError(false);
    try {
      await action(controller.signal);
      if (controller.signal.aborted) return;
      setEditing(undefined);
      setConfirmActivate(false);
      setVersion((current) => current + 1);
    } catch (failure) {
      if (!controller.signal.aborted && !onAccessLost(failure)) setError(true);
    } finally {
      if (!controller.signal.aborted) setPending(undefined);
    }
  };

  return (
    <Section>
      <H2Title title={t`WhatsApp senders`} description={channel.name} />
      <StyledActions>
        <Button
          title={t`Back to channels`}
          onClick={onClose}
          variant="tertiary"
        />
        {settings && !editing && (
          <Button
            title={t`New sender`}
            onClick={() => setEditing({ sender: null })}
          />
        )}
      </StyledActions>
      {error && (
        <div role="alert">
          {t`WhatsApp settings could not be loaded or saved. Check the configuration and reload before retrying.`}
          <Button
            title={t`Reload`}
            onClick={() => {
              setError(false);
              setEditing(undefined);
              setVersion((current) => current + 1);
            }}
          />
        </div>
      )}
      {!settings && !error && <SettingsSkeletonLoader />}
      {settings && editing && (
        <SenderEditor
          sender={editing.sender}
          settings={settings}
          saving={pending !== undefined}
          onCancel={() => setEditing(undefined)}
          onSubmit={(body) =>
            void run((signal) =>
              saveWhatsappSender(
                channel.id,
                body,
                editing.sender?.id ?? null,
                signal,
              ),
            )
          }
        />
      )}
      {settings && !editing && (
        <>
          <Card rounded>
            {settings.senders.map((sender) => (
              <SettingsOptionCardContentButton
                key={sender.id}
                title={sender.name}
                description={`${sender.provider === 'META' ? t`Meta WhatsApp Cloud API` : t`Twilio WhatsApp`} · ${sender.number} · ${sender.readiness.inbound ? t`Inbound ready` : t`Inbound unavailable`} · ${sender.readiness.outbound ? t`Outbound ready` : t`Outbound unavailable`}`}
                Button={
                  <Button
                    title={t`Edit ${sender.name}`}
                    variant="secondary"
                    onClick={() => setEditing({ sender })}
                  />
                }
              />
            ))}
          </Card>
          {settings.senders.length === 0 && (
            <p>{t`This channel has no WhatsApp senders.`}</p>
          )}
          {settings.senders.map(
            (sender) =>
              sender.provider === 'TWILIO' && (
                <details key={sender.id}>
                  <summary>{t`Inbound webhook for ${sender.name}`}</summary>
                  <code>{`/webhooks/inconnect-messaging/twilio/whatsapp/${sender.routingKey}/inbound`}</code>
                </details>
              ),
          )}
          {settings.metaApplications.map((app) => (
            <details key={app.appId}>
              <summary>{t`Webhook for Meta application ${app.appId}`}</summary>
              <code>{`/webhooks/inconnect-messaging/meta/whatsapp/${app.routingKey}`}</code>
            </details>
          ))}
          {!settings.activated &&
            (confirmActivate ? (
              <>
                <p>{t`Activation applies channel assignments to all WhatsApp conversations in this workspace. Associate existing connections before continuing.`}</p>
                <StyledActions>
                  <Button
                    title={t`Confirm workspace activation`}
                    disabled={pending !== undefined}
                    onClick={() => void run(activateWhatsappChannels)}
                  />
                  <Button
                    title={t`Cancel`}
                    variant="secondary"
                    onClick={() => setConfirmActivate(false)}
                  />
                </StyledActions>
              </>
            ) : (
              <Button
                title={t`Activate multichannel Messaging`}
                onClick={() => setConfirmActivate(true)}
              />
            ))}
        </>
      )}
    </Section>
  );
};
