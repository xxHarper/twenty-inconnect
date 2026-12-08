import { HeadlessEngineCommandWrapperEffect } from '@/command-menu-item/engine-command/components/HeadlessEngineCommandWrapperEffect';
import { useHeadlessCommandContextApi } from '@/command-menu-item/engine-command/hooks/useHeadlessCommandContextApi';
import { CreateLeadFromIndexDialog } from '@/inconnect-lead-management/components/CreateLeadFromIndexDialog';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import {
  creationFormQuery,
  type ActiveCreationForm,
} from '@/record-creation-form/recordCreationFormApi';
import { CREATION_FORM_LOOKUP_TIMEOUT_MS } from '@/record-creation-form/useRequestRecordCreationForm';
import { useQuery } from '@apollo/client/react';
import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useCreateNewIndexRecord } from '@/object-record/record-table/hooks/useCreateNewIndexRecord';
import { isDefined } from 'twenty-shared/utils';

type CreateNewIndexRecordImmediatelyProps = {
  objectMetadataItem: EnrichedObjectMetadataItem;
  recordIndexId: string;
  creationForm?: ActiveCreationForm;
};

const CreateNewIndexRecordImmediately = ({
  objectMetadataItem,
  recordIndexId,
  creationForm,
}: CreateNewIndexRecordImmediatelyProps) => {
  const { createNewIndexRecord } = useCreateNewIndexRecord({
    objectMetadataItem,
    instanceId: recordIndexId,
    creationForm,
  });

  return (
    <HeadlessEngineCommandWrapperEffect
      execute={() => createNewIndexRecord({ position: 'first' })}
    />
  );
};

const CreateLeadWithConfiguredForm = ({
  objectMetadataItem,
  recordIndexId,
}: CreateNewIndexRecordImmediatelyProps) => {
  const [signal] = useState(() =>
    AbortSignal.timeout(CREATION_FORM_LOOKUP_TIMEOUT_MS),
  );
  const { data, loading } = useQuery(creationFormQuery, {
    variables: { objectId: objectMetadataItem.id },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { signal } },
  });
  const { enqueueErrorSnackBar } = useSnackBar();

  if (loading) {
    return null;
  }

  const form = data?.inconnectRecordCreationForm;
  if (form?.enabled) {
    return (
      <CreateNewIndexRecordImmediately
        objectMetadataItem={objectMetadataItem}
        recordIndexId={recordIndexId}
        creationForm={form}
      />
    );
  }
  if (form?.enabled === false) {
    return (
      <CreateLeadFromIndexDialog objectMetadataItem={objectMetadataItem} />
    );
  }

  return (
    <HeadlessEngineCommandWrapperEffect
      execute={() => {
        enqueueErrorSnackBar({
          message: t`The creation form could not be opened. Try again.`,
        });
      }}
    />
  );
};

export const CreateNewIndexRecordNoSelectionRecordCommand = () => {
  const { objectMetadataItem, recordIndexId } = useHeadlessCommandContextApi();

  if (!isDefined(objectMetadataItem) || !isDefined(recordIndexId)) {
    throw new Error(
      'Object metadata item and record index ID are required to create new index record',
    );
  }

  if (
    objectMetadataItem.nameSingular === 'lead' &&
    !objectMetadataItem.isSystem
  ) {
    return (
      <CreateLeadWithConfiguredForm
        objectMetadataItem={objectMetadataItem}
        recordIndexId={recordIndexId}
      />
    );
  }

  return (
    <CreateNewIndexRecordImmediately
      objectMetadataItem={objectMetadataItem}
      recordIndexId={recordIndexId}
    />
  );
};
