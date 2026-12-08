import { useStore } from 'jotai';
import { t } from '@lingui/core/macro';
import { useCallback } from 'react';
import { isDefined } from 'twenty-shared/utils';

import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSelectDependencyChange } from '@/object-record/record-field/ui/meta-types/hooks/useSelectDependencyChange';
import { useUpdateRecordWithFieldDependencies } from '@/object-record/record-field/ui/meta-types/hooks/useUpdateRecordWithFieldDependencies';
import { isDraggingRecordComponentState } from '@/object-record/record-drag/states/isDraggingRecordComponentState';
import { type RecordDragDropResult } from '@/object-record/record-drag/types/RecordDragDropResult';
import { originalDragSelectionComponentState } from '@/object-record/record-drag/states/originalDragSelectionComponentState';
import { processGroupDrop } from '@/object-record/record-drag/utils/processGroupDrop';
import { recordGroupDefinitionFamilyState } from '@/object-record/record-group/states/recordGroupDefinitionFamilyState';
import { getFieldMetadataItemGqlFieldName } from '@/object-metadata/utils/getFieldMetadataItemGqlFieldName';
import { RECORD_INDEX_REMOVE_SORTING_MODAL_ID } from '@/object-record/record-index/constants/RecordIndexRemoveSortingModalId';
import { recordIndexGroupFieldMetadataItemComponentState } from '@/object-record/record-index/states/recordIndexGroupFieldMetadataComponentState';
import { recordIndexRecordIdsByGroupComponentFamilyState } from '@/object-record/record-index/states/recordIndexRecordIdsByGroupComponentFamilyState';
import { currentRecordSortsComponentState } from '@/object-record/record-sort/states/currentRecordSortsComponentState';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useRecordTableContextOrThrow } from '@/object-record/record-table/contexts/RecordTableContext';
import { selectedRowIdsComponentSelector } from '@/object-record/record-table/states/selectors/selectedRowIdsComponentSelector';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useAtomComponentFamilyStateCallbackState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentFamilyStateCallbackState';
import { useAtomComponentSelectorCallbackState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorCallbackState';
import { useAtomComponentStateCallbackState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateCallbackState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';

export const useProcessTableWithGroupRecordDrop = () => {
  const store = useStore();
  const { recordIndexId } = useRecordIndexContextOrThrow();
  const { objectNameSingular, objectMetadataItem, recordTableId } =
    useRecordTableContextOrThrow();

  const { updateOneRecord } = useUpdateOneRecord();

  const { openModal } = useModal();

  const recordIdsByGroupFamilyState = useAtomComponentFamilyStateCallbackState(
    recordIndexRecordIdsByGroupComponentFamilyState,
  );

  const currentRecordSorts = useAtomComponentStateCallbackState(
    currentRecordSortsComponentState,
    recordTableId,
  );

  const selectedRowIds = useAtomComponentSelectorCallbackState(
    selectedRowIdsComponentSelector,
    recordTableId,
  );

  const isDraggingRecord = useAtomComponentStateCallbackState(
    isDraggingRecordComponentState,
    recordIndexId,
  );

  const originalDragSelection = useAtomComponentStateCallbackState(
    originalDragSelectionComponentState,
    recordIndexId,
  );

  const recordIndexGroupFieldMetadataItem = useAtomComponentStateValue(
    recordIndexGroupFieldMetadataItemComponentState,
  );
  const { getAtomicChange, loading, unavailable, participates } =
    useSelectDependencyChange(
      objectMetadataItem,
      recordIndexGroupFieldMetadataItem ?? undefined,
    );
  const updateDependentRecord =
    useUpdateRecordWithFieldDependencies(objectMetadataItem);
  const { enqueueErrorSnackBar } = useSnackBar();

  const processTableWithGroupRecordDrop = useCallback(
    (result: RecordDragDropResult) => {
      if (!result.destination) return;

      const destinationRecordGroupId = result.destination.droppableId;
      const destinationRecordGroup = store.get(
        recordGroupDefinitionFamilyState.atomFamily(destinationRecordGroupId),
      );

      if (!isDefined(destinationRecordGroup)) {
        throw new Error('Record group is not defined');
      }

      const fieldMetadata = objectMetadataItem.fields.find(
        (field) => field.id === recordIndexGroupFieldMetadataItem?.id,
      );

      if (!isDefined(fieldMetadata)) {
        throw new Error('Field metadata is not defined');
      }

      const recordGroupColumnName =
        getFieldMetadataItemGqlFieldName(fieldMetadata);

      const existingOriginalDragSelection = store.get(originalDragSelection);

      const isCurrentlyDraggingRecord = store.get(isDraggingRecord);

      const selectedRecordIds = isCurrentlyDraggingRecord
        ? existingOriginalDragSelection
        : store.get(selectedRowIds);

      const existingRecordSorts = store.get(currentRecordSorts);

      if (existingRecordSorts.length > 0) {
        openModal(RECORD_INDEX_REMOVE_SORTING_MODAL_ID);
        return;
      }

      const movingBetweenGroups =
        result.source.droppableId !== destinationRecordGroupId;
      if (movingBetweenGroups && (loading || unavailable)) {
        enqueueErrorSnackBar({
          message: t`Field dependencies are unavailable. Try again.`,
        });
        return;
      }
      if (
        movingBetweenGroups &&
        participates &&
        selectedRecordIds.length > 1 &&
        selectedRecordIds.includes(result.draggableId)
      ) {
        enqueueErrorSnackBar({
          message: t`Move one record at a time when grouped by a field dependency.`,
        });
        return;
      }

      processGroupDrop({
        droppableId: destinationRecordGroupId,
        draggableId: result.draggableId,
        targetIndex: result.destination.index,
        store,
        selectedRecordIds,
        recordIdsByGroupFamilyState,
        onUpdateRecord: ({ recordId, position }) => {
          const update = async () => {
            if (participates && movingBetweenGroups) {
              const change = await getAtomicChange(
                recordId,
                destinationRecordGroup.value,
              );
              if (change !== null) {
                await updateDependentRecord(
                  recordId,
                  {
                    ...change.extraFields,
                    position,
                    [recordGroupColumnName]: destinationRecordGroup.value,
                  },
                  change.expectedValues,
                );
              }
              return;
            }

            await updateOneRecord({
              objectNameSingular,
              idToUpdate: recordId,
              updateOneRecordInput: {
                position,
                ...(!participates || movingBetweenGroups
                  ? { [recordGroupColumnName]: destinationRecordGroup.value }
                  : {}),
              },
            });
          };
          void update().catch((error: Error) =>
            enqueueErrorSnackBar({ message: error.message }),
          );
        },
      });
    },
    [
      currentRecordSorts,
      store,
      objectNameSingular,
      objectMetadataItem.fields,
      originalDragSelection,
      isDraggingRecord,
      selectedRowIds,
      recordIdsByGroupFamilyState,
      recordIndexGroupFieldMetadataItem?.id,
      openModal,
      updateOneRecord,
      getAtomicChange,
      loading,
      unavailable,
      participates,
      updateDependentRecord,
      enqueueErrorSnackBar,
    ],
  );

  return { processTableWithGroupRecordDrop };
};
