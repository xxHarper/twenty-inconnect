import { type communicationChannelOptionsSchema } from '@/inconnect-communication-channel/utils/communicationChannelOptionsSchema';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { type z } from 'zod';

const StyledSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  font: inherit;
  max-width: 100%;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
`;

export const CommunicationChannelFilter = ({
  channels,
  channelId,
  onChange,
}: {
  channels: z.infer<typeof communicationChannelOptionsSchema>;
  channelId?: string;
  onChange: (channelId?: string) => void;
}) => {
  const { t } = useLingui();

  if (channels.length === 0 && channelId === undefined) return null;

  const selectedChannelUnavailable =
    channelId !== undefined && !channels.some(({ id }) => id === channelId);

  return (
    <StyledSelect
      aria-label={t`Filter by channel`}
      value={channelId ?? ''}
      onChange={(event) => onChange(event.currentTarget.value || undefined)}
    >
      <option value="">{t`All channels`}</option>
      {selectedChannelUnavailable && (
        <option value={channelId} disabled>{t`Unavailable`}</option>
      )}
      {channels.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </StyledSelect>
  );
};
