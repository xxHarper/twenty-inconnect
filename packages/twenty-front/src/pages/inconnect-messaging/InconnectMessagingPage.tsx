import { useLingui } from '@lingui/react/macro';
import { useContext } from 'react';
import { IconMessageCircle } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';

import { StyledMessagingOutlet } from '@/inconnect-messaging/components/InconnectMessagingFloatingWindow.styles';
import { InconnectMessagingInbox } from '@/inconnect-messaging/components/InconnectMessagingInbox';
import {
  StyledCenter,
  StyledPage,
} from '@/inconnect-messaging/components/InconnectMessagingInbox.styles';
import { InconnectMessagingWorkspaceContext } from '@/inconnect-messaging/components/InconnectMessagingWorkspaceContext';
import { useMessagingInboxSelection } from '@/inconnect-messaging/hooks/useMessagingInboxSelection';
import { useMessagingRealtime } from '@/inconnect-messaging/hooks/useMessagingRealtime';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { PageHeader } from '@/ui/layout/page/components/PageHeader';
import { PermissionFlagType } from '~/generated-metadata/graphql';

const StandaloneInbox = () => {
  const { selectedId, setSelectedId } = useMessagingInboxSelection();
  const realtime = useMessagingRealtime(
    useHasPermissionFlag(PermissionFlagType.INCONNECT_MESSAGING),
  );

  return (
    <InconnectMessagingInbox
      selectedId={selectedId}
      setSelectedId={setSelectedId}
      realtime={realtime}
    />
  );
};

export const InconnectMessagingPage = () => {
  const { t } = useLingui();
  const workspace = useContext(InconnectMessagingWorkspaceContext);

  return (
    <StyledPage>
      <PageHeader title={t`Messaging`} Icon={IconMessageCircle}>
        {workspace?.inboxActive && (
          <Button
            size="small"
            title={t`Open floating WhatsApp`}
            ariaLabel={t`Open floating WhatsApp`}
            onClick={() => workspace.openFloating()}
          />
        )}
      </PageHeader>
      {workspace === undefined ? (
        <StandaloneInbox />
      ) : workspace === null ? (
        <StyledCenter role="alert">{t`Messaging is unavailable.`}</StyledCenter>
      ) : workspace.inboxActive ? (
        <StyledMessagingOutlet ref={workspace.setInboxOutlet} />
      ) : (
        <StyledCenter>
          <Button
            size="small"
            title={t`Open in full Inbox`}
            ariaLabel={t`Open in full Inbox`}
            onClick={workspace.openInbox}
          />
        </StyledCenter>
      )}
    </StyledPage>
  );
};
