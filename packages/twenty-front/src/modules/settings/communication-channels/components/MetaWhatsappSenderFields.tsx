import { type WhatsappSenderSettings } from '@/settings/communication-channels/whatsappSendersApi';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';

export type MetaWhatsappSenderDraft = {
  appId: string;
  existingAppId: string;
  graphVersion: 'v24.0' | 'v25.0';
  wabaId: string;
  phoneNumberId: string;
  rotate: boolean;
};

const StyledLabel = styled.label`
  display: grid;
  gap: 4px;
`;

export const MetaWhatsappSenderFields = ({
  draft,
  onChange,
  applications,
  editing,
}: {
  draft: MetaWhatsappSenderDraft;
  onChange: (change: Partial<MetaWhatsappSenderDraft>) => void;
  applications: WhatsappSenderSettings['metaApplications'];
  editing: boolean;
}) => {
  const { t } = useLingui();
  const showSecrets = editing ? draft.rotate : !draft.existingAppId;

  return (
    <>
      {!editing && applications.length > 0 && (
        <StyledLabel>
          {t`Meta application`}
          <select
            value={draft.existingAppId}
            onChange={(event) =>
              onChange({ existingAppId: event.target.value })
            }
          >
            <option value="">{t`Configure a new Meta application`}</option>
            {applications.map(({ appId }) => (
              <option key={appId} value={appId}>
                {appId}
              </option>
            ))}
          </select>
        </StyledLabel>
      )}
      {(!draft.existingAppId || editing) && (
        <StyledLabel>
          {t`Meta App ID`}
          <input
            inputMode="numeric"
            pattern="[1-9][0-9]{0,39}"
            required
            readOnly={editing}
            value={draft.appId}
            onChange={(event) => onChange({ appId: event.target.value })}
          />
        </StyledLabel>
      )}
      <StyledLabel>
        {t`WhatsApp Business Account ID`}
        <input
          inputMode="numeric"
          pattern="[1-9][0-9]{0,39}"
          required
          readOnly={editing}
          value={draft.wabaId}
          onChange={(event) => onChange({ wabaId: event.target.value })}
        />
      </StyledLabel>
      <StyledLabel>
        {t`Meta Phone Number ID`}
        <input
          inputMode="numeric"
          pattern="[1-9][0-9]{0,39}"
          required
          readOnly={editing}
          value={draft.phoneNumberId}
          onChange={(event) => onChange({ phoneNumberId: event.target.value })}
        />
      </StyledLabel>
      {editing && (
        <label>
          <input
            type="checkbox"
            checked={draft.rotate}
            onChange={(event) =>
              onChange({
                rotate: event.target.checked,
              })
            }
          />
          {t`Replace credentials for all senders using this Meta application`}
        </label>
      )}
      {showSecrets && (
        <>
          <StyledLabel>
            {t`Graph API version`}
            <select
              value={draft.graphVersion}
              onChange={(event) =>
                onChange({
                  graphVersion:
                    event.target.value === 'v25.0' ? 'v25.0' : 'v24.0',
                })
              }
            >
              <option value="v24.0">v24.0</option>
              <option value="v25.0">v25.0</option>
            </select>
          </StyledLabel>
          {(
            [
              ['accessToken', t`Meta Access Token`, 16, 4096],
              ['appSecret', t`Meta App Secret`, 32, 32],
              ['verifyToken', t`Webhook Verify Token`, 16, 256],
            ] as const
          ).map(([key, label, minLength, maxLength]) => (
            <StyledLabel key={key}>
              {label}
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={minLength}
                maxLength={maxLength}
                name={key}
              />
            </StyledLabel>
          ))}
        </>
      )}
    </>
  );
};
