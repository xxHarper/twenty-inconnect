import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

import { SettingsRecordCreationForm } from '@/record-creation-form/SettingsRecordCreationForm';
import { SettingsCommercialProcess } from '@/inconnect-commercial-process/components/SettingsCommercialProcess';
import { SettingsFieldHistory } from '@/inconnect-field-history/components/SettingsFieldHistory';
import { useHasPermissionFlag } from '@/settings/roles/hooks/useHasPermissionFlag';
import { ObjectMetadataIcon } from '@/object-metadata/components/ObjectMetadataIcon';
import { useFilteredObjectMetadataItems } from '@/object-metadata/hooks/useFilteredObjectMetadataItems';
import { SettingsPageContainer } from '@/settings/components/SettingsPageContainer';
import { SettingsObjectFieldDependencies } from '@/settings/data-model/field-dependencies/components/SettingsObjectFieldDependencies';
import { SettingsConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/components/SettingsConditionalFieldRules';
import { ObjectFields } from '@/settings/data-model/object-details/components/tabs/ObjectFields';
import { ObjectLayout } from '@/settings/data-model/object-details/components/tabs/ObjectLayout';
import { ObjectSettings } from '@/settings/data-model/object-details/components/tabs/ObjectSettings';
import { SettingsPageLayout } from '@/settings/components/layout/SettingsPageLayout';
import { SettingsTabBar } from '@/settings/components/layout/SettingsTabBar';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { styled } from '@linaria/react';
import { PermissionFlagType } from '~/generated-metadata/graphql';
import {
  AppPath,
  CoreObjectNameSingular,
  SettingsPath,
} from 'twenty-shared/types';

import { isDDLLockedState } from '@/client-config/states/isDDLLockedState';
import { isObjectMetadataReadOnly } from '@/object-record/read-only/utils/isObjectMetadataReadOnly';
import { activeTabIdComponentState } from '@/ui/layout/tab-list/states/activeTabIdComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useLingui } from '@lingui/react/macro';
import { getAppPath, getSettingsPath, isDefined } from 'twenty-shared/utils';
import {
  IconArrowUpRight,
  IconLayout,
  IconListDetails,
  IconPlus,
  IconSettings,
} from 'twenty-ui/icon';
import { Button } from 'twenty-ui/input';
import { UndecoratedLink } from 'twenty-ui/navigation';
import { useNavigateApp } from '~/hooks/useNavigateApp';
import { SETTINGS_OBJECT_DETAIL_TABS } from '~/pages/settings/data-model/constants/SettingsObjectDetailTabs';
import { updatedObjectNamePluralState } from '~/pages/settings/data-model/states/updatedObjectNamePluralState';

const StyledContentContainer = styled.div`
  flex: 1;
  padding-left: 0;
  width: 100%;
`;

export const SettingsObjectDetailPage = () => {
  const navigateApp = useNavigateApp();
  const { t } = useLingui();
  const canManageFieldHistorySecurity = useHasPermissionFlag(
    PermissionFlagType.SECURITY,
  );
  const canManageFieldHistoryDataModel = useHasPermissionFlag(
    PermissionFlagType.DATA_MODEL,
  );
  const canManageFieldHistory =
    canManageFieldHistorySecurity && canManageFieldHistoryDataModel;
  const { objectNamePlural = '' } = useParams();

  const { findObjectMetadataItemByNamePlural } =
    useFilteredObjectMetadataItems();

  const [updatedObjectNamePlural, setUpdatedObjectNamePlural] = useAtomState(
    updatedObjectNamePluralState,
  );
  const objectMetadataItem =
    findObjectMetadataItemByNamePlural(objectNamePlural) ??
    findObjectMetadataItemByNamePlural(updatedObjectNamePlural);

  const isDDLLocked = useAtomStateValue(isDDLLockedState);

  const readonly =
    isObjectMetadataReadOnly({
      objectMetadataItem,
    }) || isDDLLocked;

  const activeTabId =
    useAtomComponentStateValue(
      activeTabIdComponentState,
      SETTINGS_OBJECT_DETAIL_TABS.COMPONENT_INSTANCE_ID,
    ) ?? SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELDS;

  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (objectNamePlural === updatedObjectNamePlural)
      setUpdatedObjectNamePlural('');
    if (!isDeleting && !isDefined(objectMetadataItem))
      navigateApp(AppPath.NotFound);
  }, [
    objectMetadataItem,
    navigateApp,
    objectNamePlural,
    updatedObjectNamePlural,
    setUpdatedObjectNamePlural,
    isDeleting,
  ]);

  if (!isDefined(objectMetadataItem)) {
    return null;
  }

  const tabs = [
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELDS,
      title: t`Fields`,
      Icon: IconListDetails,
      hide: false,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.SETTINGS,
      title: t`Settings`,
      Icon: IconSettings,
      hide: false,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.LAYOUT,
      title: t`Layout`,
      Icon: IconLayout,
      hide:
        objectMetadataItem.isRemote ||
        objectMetadataItem.nameSingular === CoreObjectNameSingular.Dashboard,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELD_DEPENDENCIES,
      title: t`Field Dependencies`,
      Icon: IconListDetails,
      hide: objectMetadataItem.isRemote,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.CONDITIONAL_FIELD_RULES,
      title: t`Conditional Field Rules`,
      Icon: IconListDetails,
      hide: objectMetadataItem.isRemote,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.CREATION_FORM,
      title: t`Creation Form`,
      Icon: IconListDetails,
      hide: objectMetadataItem.isRemote || objectMetadataItem.isSystem,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.COMMERCIAL_PROCESS,
      title: t`Commercial Process`,
      Icon: IconListDetails,
      hide: objectMetadataItem.isRemote || objectMetadataItem.isSystem,
    },
    {
      id: SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELD_HISTORY,
      title: t`Field History`,
      Icon: IconListDetails,
      hide:
        !canManageFieldHistory ||
        objectMetadataItem.nameSingular !== 'lead' ||
        objectMetadataItem.isRemote ||
        objectMetadataItem.isSystem,
    },
  ];

  const renderActiveTabContent = () => {
    switch (activeTabId) {
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELDS:
        return <ObjectFields objectMetadataItem={objectMetadataItem} />;
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.SETTINGS:
        return (
          <ObjectSettings
            objectMetadataItem={objectMetadataItem}
            isDeleting={isDeleting}
            setIsDeleting={setIsDeleting}
          />
        );
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.LAYOUT:
        return <ObjectLayout objectMetadataItem={objectMetadataItem} />;
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELD_DEPENDENCIES:
        return (
          <SettingsObjectFieldDependencies
            key={objectMetadataItem.id}
            objectMetadataItem={objectMetadataItem}
            readonly={readonly}
          />
        );
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.CONDITIONAL_FIELD_RULES:
        return (
          <SettingsConditionalFieldRules
            key={objectMetadataItem.id}
            object={objectMetadataItem}
            readonly={readonly}
          />
        );
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.CREATION_FORM:
        return (
          <SettingsRecordCreationForm
            object={objectMetadataItem}
            readOnly={readonly}
          />
        );
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.COMMERCIAL_PROCESS:
        return (
          <SettingsCommercialProcess
            key={objectMetadataItem.id}
            object={objectMetadataItem}
            readOnly={readonly}
          />
        );
      case SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELD_HISTORY:
        return canManageFieldHistory &&
          objectMetadataItem.nameSingular === 'lead' &&
          !objectMetadataItem.isRemote &&
          !objectMetadataItem.isSystem ? (
          <SettingsFieldHistory
            key={objectMetadataItem.id}
            objectId={objectMetadataItem.id}
            readOnly={readonly}
          />
        ) : null;
      default:
        return <></>;
    }
  };

  return (
    <SettingsPageLayout
      title={objectMetadataItem.labelPlural}
      icon={<ObjectMetadataIcon objectMetadataItem={objectMetadataItem} />}
      links={[
        {
          children: t`Workspace`,
          href: getSettingsPath(SettingsPath.General),
        },
        {
          children: t`Objects`,
          href: getSettingsPath(SettingsPath.Objects),
        },
        {
          children: objectMetadataItem.labelPlural,
        },
      ]}
      actionButton={
        <>
          <Button
            Icon={IconArrowUpRight}
            title={t`See records`}
            variant="tertiary"
            size="small"
            to={getAppPath(AppPath.RecordIndexPage, {
              objectNamePlural: objectMetadataItem.namePlural,
            })}
          />
          {!readonly &&
            activeTabId === SETTINGS_OBJECT_DETAIL_TABS.TABS_IDS.FIELDS && (
              <UndecoratedLink to="./new-field/select">
                <Button
                  title={t`New Field`}
                  variant="primary"
                  size="small"
                  accent="blue"
                  Icon={IconPlus}
                />
              </UndecoratedLink>
            )}
        </>
      }
      secondaryBar={
        <SettingsTabBar
          tabs={tabs}
          componentInstanceId={
            SETTINGS_OBJECT_DETAIL_TABS.COMPONENT_INSTANCE_ID
          }
        />
      }
    >
      <SettingsPageContainer>
        <StyledContentContainer>
          {renderActiveTabContent()}
        </StyledContentContainer>
      </SettingsPageContainer>
    </SettingsPageLayout>
  );
};
