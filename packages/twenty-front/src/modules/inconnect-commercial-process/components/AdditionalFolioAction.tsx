import { useRefreshCommercialRecordPage } from '@/inconnect-commercial-process/hooks/useRefreshCommercialRecordPage';
import {
  type CommercialDefinition,
  type CommercialRecordState,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useObjectPermissionsForObject } from '@/object-record/hooks/useObjectPermissionsForObject';
import { canCreateRecordsForObjectMetadataItem } from '@/object-record/utils/canCreateRecordsForObjectMetadataItem';
import { useRequestRecordCreationForm } from '@/record-creation-form/useRequestRecordCreationForm';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { Button } from 'twenty-ui/input';
import { GetCommercialRecordStateDocument } from '~/generated-metadata/commercialProcess';

export const AdditionalFolioAction = ({
  leadObject,
  leadRecordId,
  folioObject,
  definition,
  refreshCount,
}: {
  leadObject: EnrichedObjectMetadataItem;
  leadRecordId: string;
  folioObject: EnrichedObjectMetadataItem;
  definition: CommercialDefinition;
  refreshCount?: () => Promise<unknown>;
}) => {
  const { t } = useLingui();
  const { enqueueErrorSnackBar } = useSnackBar();
  const { requestCreationForm } = useRequestRecordCreationForm();
  const refreshRecordPage = useRefreshCommercialRecordPage(
    leadObject,
    leadRecordId,
  );
  const objectPermissions = useObjectPermissionsForObject(folioObject.id);
  const { data } = useQuery(GetCommercialRecordStateDocument, {
    variables: { objectId: leadObject.id, recordId: leadRecordId },
    fetchPolicy: 'cache-and-network',
  });
  const state = data?.inconnectCommercialRecordState as
    | CommercialRecordState
    | null
    | undefined;
  const context = state?.additionalFolioContext;

  if (
    context?.leadObjectId !== leadObject.id ||
    context.leadRecordId !== leadRecordId ||
    !canCreateRecordsForObjectMetadataItem({
      objectPermissions,
      objectMetadataItem: folioObject,
    })
  ) {
    return null;
  }

  const handleCreate = async () => {
    const result = await requestCreationForm({
      object: folioObject,
      additionalFolio: {
        context,
        relationFieldId: definition.folioLeadFieldId,
        numberFieldId: definition.folioNumberFieldId,
        dateFieldId: definition.folioDateFieldId,
      },
    });
    if (result.handled && result.recordId) {
      const [recordRefresh, countRefresh] = await Promise.allSettled([
        refreshRecordPage(),
        ...(refreshCount ? [refreshCount()] : []),
      ]);
      if (recordRefresh.status === 'rejected') {
        enqueueErrorSnackBar({
          message: t`The Folio was created. Refresh the record to see the updated relation.`,
        });
      } else if (countRefresh?.status === 'rejected') {
        enqueueErrorSnackBar({
          message: t`The Folio was created. Refresh the record to update the Folio count.`,
        });
      }
    }
  };

  return (
    <Button
      title={t`New Folio`}
      variant="secondary"
      size="small"
      onClick={handleCreate}
    />
  );
};
