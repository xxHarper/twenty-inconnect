import { type useVoiceDialLines } from '@/inconnect-voice/hooks/useVoiceDialLines';
import { Select } from '@/ui/input/components/Select';
import { useLingui } from '@lingui/react/macro';
import { useId } from 'react';

type VoiceLineSelectProps = {
  choice: ReturnType<typeof useVoiceDialLines>;
};

export const VoiceLineSelect = ({ choice }: VoiceLineSelectProps) => {
  const { lines, selected, select, failed, loading, mode } = choice;
  const { t } = useLingui();
  const id = useId();
  if (mode === 'legacy') return null;
  if (failed)
    return <span role="status">{t`Voice lines could not be verified.`}</span>;
  if (loading) return <span role="status">{t`Checking Voice lines…`}</span>;
  if (!lines.length)
    return (
      <span role="status">{t`No outgoing Voice lines are available.`}</span>
    );
  if (lines.length === 1) {
    const [{ channelName, name, number }] = lines;
    return <span>{t`From ${channelName} · ${name} (${number})`}</span>;
  }
  return (
    <Select
      dropdownId={`voice-line-${id}`}
      fullWidth
      label={t`Outgoing line`}
      emptyOption={{ label: t`Choose a line`, value: '' }}
      options={lines.map(({ id, channelName, name, number }) => ({
        label: `${channelName} · ${name} (${number})`,
        value: id,
      }))}
      value={selected ?? ''}
      onChange={select}
    />
  );
};
