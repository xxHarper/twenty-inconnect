import { useMessagingFinancialAccess } from '@/inconnect-messaging/hooks/useMessagingFinancialAccess';
import { Navigate, Outlet } from 'react-router-dom';
import { SettingsPath } from 'twenty-shared/types';
import { getSettingsPath } from 'twenty-shared/utils';

export const MessagingFinancialSettingsGate = ({
  permission,
}: {
  permission: 'view' | 'manage';
}) => {
  const { canView, canManage } = useMessagingFinancialAccess();

  return (permission === 'view' ? canView : canManage) ? (
    <Outlet />
  ) : (
    <Navigate to={getSettingsPath(SettingsPath.ProfilePage)} replace />
  );
};
