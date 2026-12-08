import { t } from '@lingui/core/macro';
import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import {
  commercialModalId,
  commercialTransitionRecordState,
} from '@/inconnect-commercial-process/states/commercialTransitionRecordState';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { useSetAtomState } from '@/ui/utilities/state/jotai/hooks/useSetAtomState';
import { AppPath } from 'twenty-shared/types';
import { Button } from 'twenty-ui/input';
import { useNavigateApp } from '~/hooks/useNavigateApp';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useFindOneRecord } from '@/object-record/hooks/useFindOneRecord';
import { FieldInputEventContext } from '@/object-record/record-field/ui/contexts/FieldInputEventContext';
import { useClearField } from '@/object-record/record-field/ui/hooks/useClearField';
import { useAddSelectOption } from '@/object-record/record-field/ui/meta-types/hooks/useAddSelectOption';
import { useCanAddSelectOption } from '@/object-record/record-field/ui/meta-types/hooks/useCanAddSelectOption';
import { useFilteredSelectOptionsFromRLSPredicates } from '@/object-record/record-field/ui/meta-types/hooks/useFilteredSelectOptionsFromRLSPredicates';
import { useSelectField } from '@/object-record/record-field/ui/meta-types/hooks/useSelectField';
import { useUpdateRecordWithFieldDependencies } from '@/object-record/record-field/ui/meta-types/hooks/useUpdateRecordWithFieldDependencies';
import {
  getSelectOptionKey,
  type SelectDependencyChange,
  useSelectDependencyChange,
} from '@/object-record/record-field/ui/meta-types/hooks/useSelectDependencyChange';
import { RequiredCompanionFieldsInput } from '@/object-record/record-field/ui/meta-types/input/components/RequiredCompanionFieldsInput';
import { SELECT_FIELD_INPUT_SELECTABLE_LIST_COMPONENT_INSTANCE_ID } from '@/object-record/record-field/ui/meta-types/input/constants/SelectFieldInputSelectableListComponentInstanceId';
import { RecordFieldComponentInstanceContext } from '@/object-record/record-field/ui/states/contexts/RecordFieldComponentInstanceContext';
import { recordStoreFamilySelector } from '@/object-record/record-store/states/selectors/recordStoreFamilySelector';
import { isFieldDependencyPairAllowed } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { SelectInput } from '@/ui/field/input/components/SelectInput';
import { useSelectableList } from '@/ui/layout/selectable-list/hooks/useSelectableList';
import { useHotkeysOnFocusedElement } from '@/ui/utilities/hotkey/hooks/useHotkeysOnFocusedElement';
import { useAvailableComponentInstanceIdOrThrow } from '@/ui/utilities/state/component-state/hooks/useAvailableComponentInstanceIdOrThrow';
import { useAtomFamilySelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilySelectorValue';
import { useCallback, useContext, useMemo, useState } from 'react';
import { Key } from 'ts-key-enum';
import { isDefined } from 'twenty-shared/utils';
import { type SelectOption } from 'twenty-ui/input';

export const SelectFieldInput = () => {
  const { fieldDefinition } = useSelectField();
  const { objectMetadataItems } = useObjectMetadataItems();
  const objectMetadataItem = objectMetadataItems.find(
    (object) =>
      object.nameSingular ===
      fieldDefinition.metadata.objectMetadataNameSingular,
  );

  return objectMetadataItem ? (
    <SelectFieldInputWithCommercialProcess
      objectMetadataItem={objectMetadataItem}
    />
  ) : (
    <SelectFieldInputEditor />
  );
};

const SelectFieldInputWithCommercialProcess = ({
  objectMetadataItem,
}: {
  objectMetadataItem: EnrichedObjectMetadataItem;
}) => {
  const { fieldDefinition, recordId } = useSelectField();
  const { configuration, loading } = useCommercialProcess(
    objectMetadataItem.id,
    objectMetadataItem.isRemote || objectMetadataItem.isSystem,
  );
  const setOpenRecord = useSetAtomState(commercialTransitionRecordState);
  const { openModal } = useModal();
  const navigateApp = useNavigateApp();
  const definition = configuration?.definition;
  if (loading && !configuration) {
    return <span role="status">{t`Loading options…`}</span>;
  }
  if (
    definition &&
    [definition.stageFieldId, definition.phaseFieldId].includes(
      fieldDefinition.fieldMetadataId,
    )
  ) {
    return (
      <Button
        title={t`Change stage and phase`}
        onClick={() => {
          void navigateApp(AppPath.RecordShowPage, {
            objectNameSingular: objectMetadataItem.nameSingular,
            objectRecordId: recordId,
          });
          setOpenRecord(recordId);
          openModal(commercialModalId(recordId));
        }}
      />
    );
  }
  return (
    <SelectFieldInputWithDependencies objectMetadataItem={objectMetadataItem} />
  );
};

const SelectFieldInputWithDependencies = ({
  objectMetadataItem,
}: {
  objectMetadataItem: EnrichedObjectMetadataItem;
}) => {
  const { fieldDefinition, fieldValue, recordId } = useSelectField();
  const field = objectMetadataItem.fields.find(
    (field) => field.id === fieldDefinition.fieldMetadataId,
  );
  const {
    incoming,
    participates,
    loading,
    unavailable,
    canRead,
    getAtomicChange,
  } = useSelectDependencyChange(objectMetadataItem, field);
  const [pending, setPending] = useState<{
    newValue: string | null;
    change: SelectDependencyChange;
  }>();
  const controller = objectMetadataItem.fields.find(
    (field) => field.id === incoming?.controllerFieldId,
  );
  const controllerValue = useAtomFamilySelectorValue(
    recordStoreFamilySelector,
    {
      recordId,
      fieldName: controller?.name ?? '',
    },
  );
  const canReadController = !!controller && canRead(controller.id);
  const { record: controllerRecord, loading: loadingController } =
    useFindOneRecord({
      objectNameSingular: objectMetadataItem.nameSingular,
      objectRecordId: recordId,
      recordGqlFields: controller
        ? { id: true, [controller.name]: true }
        : { id: true },
      skip: !canReadController || controllerValue !== undefined,
    });
  const currentControllerValue =
    controllerValue !== undefined
      ? controllerValue
      : controller && controllerRecord?.[controller.name];
  const controllerKey = canReadController
    ? getSelectOptionKey(controller, currentControllerValue)
    : undefined;
  const updateRecord = useUpdateRecordWithFieldDependencies(objectMetadataItem);
  const { enqueueErrorSnackBar } = useSnackBar();
  const isAllowed = useCallback(
    (option: SelectOption) =>
      !incoming ||
      isFieldDependencyPairAllowed(
        incoming,
        controllerKey,
        getSelectOptionKey(field, option.value),
      ),
    [incoming, controllerKey, field],
  );
  const { onCancel } = useContext(FieldInputEventContext);

  const save = async (
    newValue: string | null,
    change: SelectDependencyChange,
    replacements: Record<string, string> = {},
  ) => {
    await updateRecord(
      recordId,
      {
        ...change.extraFields,
        ...replacements,
        [fieldDefinition.metadata.fieldName]: newValue,
      },
      change.expectedValues,
    );
    setPending(undefined);
    onCancel?.();
  };

  const onSaveError = (error: unknown) =>
    enqueueErrorSnackBar({
      message:
        error instanceof Error
          ? error.message
          : t`Could not update the record.`,
    });

  const submitDependencyChange = async (newValue: string | null) => {
    if (newValue === fieldValue) {
      onCancel?.();
      return;
    }
    try {
      const change = await getAtomicChange(recordId, newValue, true);

      if (!change) return;
      if (change.missing.length > 0) {
        setPending({ newValue, change });
        return;
      }
      await save(newValue, change);
    } catch (error) {
      onSaveError(error);
    }
  };

  if (pending) {
    return (
      <RequiredCompanionFieldsInput
        fields={pending.change.missing}
        onCancel={() => setPending(undefined)}
        onSave={async (replacements) => {
          try {
            await save(pending.newValue, pending.change, replacements);
          } catch (error) {
            onSaveError(error);
          }
        }}
      />
    );
  }

  return (
    <SelectFieldInputEditor
      isAllowed={incoming ? isAllowed : undefined}
      loading={loading || loadingController}
      unavailable={unavailable}
      submitDependencyChange={participates ? submitDependencyChange : undefined}
    />
  );
};

const SelectFieldInputEditor = ({
  isAllowed,
  loading = false,
  unavailable = false,
  submitDependencyChange,
}: {
  isAllowed?: (option: SelectOption) => boolean;
  loading?: boolean;
  unavailable?: boolean;
  submitDependencyChange?: (newValue: string | null) => Promise<void>;
}) => {
  const { fieldDefinition, fieldValue } = useSelectField();
  const { addSelectOption } = useAddSelectOption(
    fieldDefinition.fieldMetadataId,
  );
  const { canAddSelectOption } = useCanAddSelectOption(
    fieldDefinition.fieldMetadataId,
  );

  const { onCancel, onSubmit } = useContext(FieldInputEventContext);

  const { filteredOptions: permittedOptions, canSelectEmpty } =
    useFilteredSelectOptionsFromRLSPredicates({
      fieldMetadataId: fieldDefinition.fieldMetadataId,
      objectMetadataNameSingular:
        fieldDefinition.metadata.objectMetadataNameSingular,
      options: fieldDefinition.metadata.options,
    });

  const selectOptions = useMemo(
    () =>
      loading || unavailable
        ? []
        : isAllowed
          ? permittedOptions.filter(isAllowed)
          : permittedOptions,
    [loading, unavailable, isAllowed, permittedOptions],
  );

  const instanceId = useAvailableComponentInstanceIdOrThrow(
    RecordFieldComponentInstanceContext,
  );

  const [filteredOptions, setFilteredOptions] = useState<SelectOption[]>([]);

  const { resetSelectedItem } = useSelectableList(
    SELECT_FIELD_INPUT_SELECTABLE_LIST_COMPONENT_INSTANCE_ID,
  );
  const clearField = useClearField();

  const selectedOption = selectOptions.find(
    (option) => option.value === fieldValue,
  );
  const submitValue = async (newValue: string | null) => {
    if (
      loading ||
      unavailable ||
      (newValue !== null &&
        !selectOptions.some((option) => option.value === newValue))
    ) {
      return;
    }

    if (!submitDependencyChange) {
      if (newValue === null) {
        clearField();
        onCancel?.();
      } else {
        onSubmit?.({ newValue });
      }
      resetSelectedItem();
      return;
    }

    await submitDependencyChange(newValue);
    resetSelectedItem();
  };

  const handleSubmit = (option: SelectOption) => {
    void submitValue(option.value);
  };

  useHotkeysOnFocusedElement({
    keys: [Key.Escape],
    callback: () => {
      onCancel?.();
      resetSelectedItem();
    },
    focusId: instanceId,
    dependencies: [onCancel, resetSelectedItem],
  });

  const fieldLabel = fieldDefinition.label;
  const optionIds = [
    t`No ${fieldLabel}`,
    ...filteredOptions.map((option) => option.value),
  ];

  return (
    <SelectInput
      selectableListComponentInstanceId={
        SELECT_FIELD_INPUT_SELECTABLE_LIST_COMPONENT_INSTANCE_ID
      }
      selectableItemIdArray={optionIds}
      focusId={instanceId}
      onEnter={(itemId) => {
        const option = filteredOptions.find(
          (option) => option.value === itemId,
        );
        if (isDefined(option)) {
          handleSubmit(option);
        }
      }}
      onOptionSelected={handleSubmit}
      options={selectOptions}
      onCancel={onCancel}
      defaultOption={selectedOption}
      onFilterChange={setFilteredOptions}
      onClear={
        fieldDefinition.metadata.isNullable && canSelectEmpty
          ? () => void submitValue(null)
          : undefined
      }
      clearLabel={fieldDefinition.label}
      onAddSelectOption={
        canAddSelectOption && !isAllowed && !loading && !unavailable
          ? addSelectOption
          : undefined
      }
      emptyMessage={
        loading
          ? t`Loading options…`
          : unavailable
            ? t`Field dependencies are unavailable.`
            : isAllowed && selectOptions.length === 0
              ? t`No options are available for the current controlling value.`
              : undefined
      }
    />
  );
};
