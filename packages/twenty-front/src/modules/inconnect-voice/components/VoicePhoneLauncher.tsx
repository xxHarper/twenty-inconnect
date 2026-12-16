import { useLingui } from '@lingui/react/macro';
import { useLayoutEffect, useRef } from 'react';
import { IconPhone } from 'twenty-ui/icon';
import { IconButton } from 'twenty-ui/input';

import { StyledPanel } from '@/inconnect-voice/components/VoiceSoftphoneView.styles';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';

export const VoicePhoneLauncher = ({
  onOpen,
  restoreFocus,
}: {
  onOpen: () => void;
  restoreFocus: boolean;
}) => {
  const { t } = useLingui();
  const mobile = useIsMobile();
  const launcher = useRef<HTMLElement>(null);
  const label = t`Open phone`;

  useLayoutEffect(() => {
    if (restoreFocus)
      launcher.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [restoreFocus]);

  return (
    <StyledPanel
      data-voice-launcher
      data-mobile={mobile}
      ref={launcher}
      title={label}
    >
      <IconButton Icon={IconPhone} ariaLabel={label} onClick={onOpen} />
    </StyledPanel>
  );
};
