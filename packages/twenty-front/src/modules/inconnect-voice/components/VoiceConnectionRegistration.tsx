import { VoiceAvailabilityControl } from '@/inconnect-voice/components/VoiceAvailabilityControl';
import {
  type VoiceInboundRegistrationOptions,
  useVoiceInboundRegistration,
} from '@/inconnect-voice/hooks/useVoiceInboundRegistration';
import { createPortal } from 'react-dom';

export const VoiceConnectionRegistration = ({
  options,
  target,
  name,
}: {
  options: VoiceInboundRegistrationOptions;
  target: HTMLElement | null;
  name: string;
}) => {
  const inbound = useVoiceInboundRegistration(options);
  if (!target || !inbound.available) return null;
  return createPortal(
    <VoiceAvailabilityControl inbound={inbound} connectionName={name} />,
    target,
  );
};
