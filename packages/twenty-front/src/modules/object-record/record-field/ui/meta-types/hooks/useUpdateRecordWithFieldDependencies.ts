import { useLingui } from '@lingui/react/macro';

import { dispatchObjectRecordOperationBrowserEvent } from '@/browser-event/utils/dispatchObjectRecordOperationBrowserEvent';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getObjectTypename } from '@/object-record/cache/utils/getObjectTypename';
import { useUpdateManyRecords } from '@/object-record/hooks/useUpdateManyRecords';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useUpsertRecordsInStore } from '@/object-record/record-store/hooks/useUpsertRecordsInStore';
import { getUpdatedFieldsFromRecordInput } from '@/object-record/utils/getUpdatedFieldsFromRecordInput';

export const useUpdateRecordWithFieldDependencies = (
  objectMetadataItem: EnrichedObjectMetadataItem,
) => {
  const { t } = useLingui();
  const { updateOneRecord } = useUpdateOneRecord();
  const { updateManyRecords } = useUpdateManyRecords({
    objectNameSingular: objectMetadataItem.nameSingular,
  });
  const { upsertRecordsInStore } = useUpsertRecordsInStore();

  return async (
    recordId: string,
    input: Record<string, unknown>,
    expectedValues: Record<string, string | null>,
  ) => {
    if (Object.keys(expectedValues).length === 0) {
      await updateOneRecord({
        objectNameSingular: objectMetadataItem.nameSingular,
        idToUpdate: recordId,
        updateOneRecordInput: input,
      });
      return;
    }

    // Compare the values the user agreed to clear in the same authorized UPDATE.
    const result = await updateManyRecords({
      recordIdsToUpdate: [recordId],
      updateOneRecordInput: input,
      expectedFieldValues: expectedValues,
      skipOptimisticEffect: true,
      skipRegisterObjectOperation: true,
    });

    if (result.length !== 1) {
      throw new Error(
        t`The record changed or is unavailable. Reload it before changing these fields.`,
      );
    }

    upsertRecordsInStore({
      partialRecords: [
        {
          ...input,
          id: recordId,
          __typename: getObjectTypename(objectMetadataItem.nameSingular),
        },
      ],
    });
    dispatchObjectRecordOperationBrowserEvent({
      objectMetadataItem,
      operation: {
        type: 'update-one',
        result: {
          updateInput: {
            recordId,
            updatedFields: getUpdatedFieldsFromRecordInput(input),
          },
        },
      },
    });
  };
};
