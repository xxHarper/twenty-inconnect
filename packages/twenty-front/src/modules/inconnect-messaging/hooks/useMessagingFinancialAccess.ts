import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

export const getMessagingFinancialAccess = (flags: readonly string[]) => ({
  canView:
    flags.includes('VIEW_INCONNECT_MESSAGING_COSTS') &&
    flags.includes('INCONNECT_MESSAGING'),
  canManage: flags.includes('MANAGE_INCONNECT_MESSAGING_PRICING'),
});

export const useMessagingFinancialAccess = () => {
  const currentUserWorkspace = useAtomStateValue(currentUserWorkspaceState);

  return getMessagingFinancialAccess(
    currentUserWorkspace?.permissionFlags ?? [],
  );
};
