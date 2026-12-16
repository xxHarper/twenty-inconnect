import { useContext } from 'react';
import { useLingui } from '@lingui/react/macro';
import { IconPhone } from 'twenty-ui/icon';

import { VoicePhoneContext } from '@/inconnect-voice/contexts/VoiceCallContext';
import { NavigationDrawerItem } from '@/ui/navigation/navigation-drawer/components/NavigationDrawerItem';
import { NavigationDrawerSection } from '@/ui/navigation/navigation-drawer/components/NavigationDrawerSection';

export const VoicePhoneNavigationItem = () => {
  const { t } = useLingui();
  const onOpen = useContext(VoicePhoneContext);

  return (
    onOpen && (
      <NavigationDrawerSection>
        <NavigationDrawerItem
          label={t`Phone`}
          Icon={IconPhone}
          onClick={onOpen}
          triggerEvent="CLICK"
        />
      </NavigationDrawerSection>
    )
  );
};
