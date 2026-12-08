import { useLingui } from '@lingui/react/macro';
import { useStore } from 'jotai';
import { FieldMetadataType } from 'twenty-shared/types';

import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { useLazyFindOneRecord } from '@/object-record/hooks/useLazyFindOneRecord';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { recordStoreFamilySelector } from '@/object-record/record-store/states/selectors/recordStoreFamilySelector';
import { useConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules';
import {
  isConditionalFieldValuePresent,
  matchesConditionalFieldRule,
} from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import { useFieldDependencies } from '@/settings/data-model/field-dependencies/hooks/useFieldDependencies';
import {
  getFieldDependencyOptionKey,
  isFieldDependencyPairAllowed,
} from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

export type RequiredCompanionField = {
  field: FieldMetadataItem;
  options: FieldMetadataItem['options'];
};

export type SelectDependencyChange = {
  extraFields: Record<string, string | null>;
  expectedValues: Record<string, string | null>;
  missing: RequiredCompanionField[];
};

export const getSelectOptionKey = (
  field: FieldMetadataItem | undefined,
  value: unknown,
) => {
  const option = field?.options?.find((option) => option.value === value);

  return option ? getFieldDependencyOptionKey(option) : undefined;
};

export const useSelectDependencyChange = (
  objectMetadataItem: EnrichedObjectMetadataItem,
  field: FieldMetadataItem | undefined,
) => {
  const { t } = useLingui();
  const store = useStore();
  const { enqueueErrorSnackBar } = useSnackBar();
  const usesDependencies =
    field?.type === FieldMetadataType.SELECT &&
    objectMetadataItem.fields.filter(
      (field) => field.isActive && field.type === FieldMetadataType.SELECT,
    ).length >= 2;
  const { data, loading, error, unsupported } = useFieldDependencies(
    objectMetadataItem.id,
    !usesDependencies,
  );
  const rules = data?.inconnectFieldDependencies.dependencies ?? [];
  const conditional = useConditionalFieldRules(
    objectMetadataItem.id,
    field?.type !== FieldMetadataType.SELECT || objectMetadataItem.isRemote,
  );
  const commercial = useCommercialProcess(
    objectMetadataItem.id,
    field?.type !== FieldMetadataType.SELECT ||
      objectMetadataItem.isRemote ||
      objectMetadataItem.isSystem,
  );
  const commercialDefinition = commercial.configuration?.definition;
  const commercialField =
    !!field &&
    !!commercialDefinition &&
    [
      commercialDefinition.stageFieldId,
      commercialDefinition.phaseFieldId,
    ].includes(field.id);
  const required = (
    conditional.data?.inconnectConditionalFieldRules.rules ?? []
  ).filter((rule) => rule.required !== 'optional');
  const incoming = rules.find((rule) => rule.dependentFieldId === field?.id);
  const outgoing = rules.filter((rule) => rule.controllerFieldId === field?.id);
  const affectedRequirements = required.filter(
    (rule) =>
      rule.fieldId === field?.id ||
      rule.condition?.controllerFieldId === field?.id ||
      outgoing.some(
        (dependency) => dependency.dependentFieldId === rule.fieldId,
      ),
  );
  const canRead = (fieldId: string) =>
    objectMetadataItem.readableFields.some((field) => field.id === fieldId);
  const readableCompanions = objectMetadataItem.fields.filter(
    (field) =>
      canRead(field.id) &&
      (field.id === incoming?.controllerFieldId ||
        outgoing.some((rule) => rule.dependentFieldId === field.id) ||
        affectedRequirements.some(
          (rule) =>
            rule.fieldId === field.id ||
            rule.condition?.controllerFieldId === field.id ||
            rules.some(
              (dependency) =>
                dependency.dependentFieldId === rule.fieldId &&
                dependency.controllerFieldId === field.id,
            ),
        )),
  );
  const { findOneRecord } = useLazyFindOneRecord({
    objectNameSingular: objectMetadataItem.nameSingular,
    recordGqlFields: {
      ...Object.fromEntries(
        readableCompanions.map((field) => [field.name, true]),
      ),
      id: true,
    },
    fetchPolicy: 'network-only',
  });

  const rulesUnavailable =
    !!conditional.error && !conditional.unsupported && !conditional.data;
  const getAtomicChange = async (
    recordId: string,
    newValue: string | null,
    allowCompanionEditor = false,
  ): Promise<SelectDependencyChange | null> => {
    if (commercialField) {
      enqueueErrorSnackBar({
        message: t`Open the record and use Change stage and phase.`,
      });
      return null;
    }
    if (
      (usesDependencies && !data && !unsupported) ||
      rulesUnavailable ||
      (commercial.loading && !commercial.configuration)
    ) {
      enqueueErrorSnackBar({
        message: t`Field dependencies are unavailable. Try again.`,
      });
      return null;
    }

    const getStoredValue = (fieldName: string) =>
      store.get(
        recordStoreFamilySelector.selectorFamily({ recordId, fieldName }),
      );
    let loadedRecord: ObjectRecord | undefined;
    if (
      readableCompanions.some(
        (field) => getStoredValue(field.name) === undefined,
      )
    ) {
      await findOneRecord({
        objectRecordId: recordId,
        onCompleted: (record) => {
          loadedRecord = record;
        },
      });
    }
    const getCurrentValue = (fieldName: string) => {
      const stored = getStoredValue(fieldName);

      return stored === undefined ? loadedRecord?.[fieldName] : stored;
    };

    if (incoming && newValue !== null && canRead(incoming.controllerFieldId)) {
      const controller = objectMetadataItem.fields.find(
        (field) => field.id === incoming.controllerFieldId,
      );
      const controllerValue = controller && getCurrentValue(controller.name);

      if (
        controllerValue !== undefined &&
        !isFieldDependencyPairAllowed(
          incoming,
          getSelectOptionKey(controller, controllerValue),
          getSelectOptionKey(field, newValue),
        )
      ) {
        enqueueErrorSnackBar({
          message: t`The selected field values are incompatible.`,
        });
        return null;
      }
    }

    const extraFields: Record<string, string | null> = {};
    const expectedValues: Record<string, string | null> = {};
    const missing: RequiredCompanionField[] = [];
    const labels: string[] = [];
    const controllerKey = getSelectOptionKey(field, newValue);
    const findField = (id: string | undefined) =>
      objectMetadataItem.fields.find((candidate) => candidate.id === id);
    const mustBePresent = (fieldId: string) =>
      affectedRequirements.some((rule) => {
        if (rule.fieldId !== fieldId) return false;
        if (rule.required === 'always') return true;
        const controller = findField(rule.condition?.controllerFieldId);
        const control =
          controller?.id === field?.id
            ? newValue
            : controller && canRead(controller.id)
              ? getCurrentValue(controller.name)
              : undefined;
        return matchesConditionalFieldRule(rule, controller, control);
      });
    const canWrite = (candidate: FieldMetadataItem) =>
      candidate.isUIEditable !== false &&
      objectMetadataItem.updatableFields.some(
        (updatable) => updatable.id === candidate.id,
      );
    const requestRequiredField = (
      candidate: FieldMetadataItem,
      current: unknown,
    ) => {
      if (
        !canWrite(candidate) ||
        (current !== null && typeof current !== 'string')
      ) {
        return false;
      }
      let options = candidate.options;
      const dependency = rules.find(
        (rule) => rule.dependentFieldId === candidate.id,
      );
      if (dependency) {
        const controller = findField(dependency.controllerFieldId);
        const controllerValue =
          controller?.id === field?.id
            ? newValue
            : controller && canRead(controller.id)
              ? getCurrentValue(controller.name)
              : undefined;
        const key = getSelectOptionKey(controller, controllerValue);
        options = options?.filter((option) =>
          isFieldDependencyPairAllowed(
            dependency,
            key,
            getFieldDependencyOptionKey(option),
          ),
        );
      }
      if (candidate.type === FieldMetadataType.SELECT && !options?.length)
        return false;
      expectedValues[candidate.name] = current;
      missing.push({ field: candidate, options });
      return true;
    };

    const cannotChange = () => {
      enqueueErrorSnackBar({
        message: t`This change needs values for related required fields. Open the record to edit them together.`,
      });
      return null;
    };

    if (newValue === null && field && mustBePresent(field.id)) {
      enqueueErrorSnackBar({ message: t`This field is required.` });
      return null;
    }

    for (const rule of outgoing) {
      const dependent = objectMetadataItem.fields.find(
        (other) => other.id === rule.dependentFieldId,
      );

      if (!dependent || !canRead(dependent.id)) {
        continue;
      }

      const currentValue = getCurrentValue(dependent.name);

      const compatible =
        typeof currentValue === 'string' &&
        isFieldDependencyPairAllowed(
          rule,
          controllerKey,
          getSelectOptionKey(dependent, currentValue),
        );
      if (compatible) {
        continue;
      }
      if (mustBePresent(dependent.id)) {
        if (!requestRequiredField(dependent, currentValue))
          return cannotChange();
        continue;
      }
      if (typeof currentValue !== 'string') {
        continue;
      }

      if (
        dependent.isNullable !== true ||
        dependent.isUIEditable === false ||
        !objectMetadataItem.updatableFields.some(
          (field) => field.id === dependent.id,
        )
      ) {
        enqueueErrorSnackBar({
          message: t`This change requires editing a dependent field.`,
        });
        return null;
      }

      extraFields[dependent.name] = null;
      expectedValues[dependent.name] = currentValue;
      labels.push(dependent.label);
    }

    for (const rule of affectedRequirements) {
      if (
        rule.fieldId === field?.id ||
        outgoing.some(
          (dependency) => dependency.dependentFieldId === rule.fieldId,
        ) ||
        !mustBePresent(rule.fieldId) ||
        !canRead(rule.fieldId)
      ) {
        continue;
      }
      const target = findField(rule.fieldId);
      const current = target && getCurrentValue(target.name);
      if (
        target &&
        !isConditionalFieldValuePresent(current) &&
        !requestRequiredField(target, current)
      ) {
        return cannotChange();
      }
    }

    if (missing.length > 0 && !allowCompanionEditor) return cannotChange();

    if (missing.length > 0 && field && canRead(field.id)) {
      const stored = getCurrentValue(field.name);
      if (stored === null || typeof stored === 'string') {
        expectedValues[field.name] = stored;
      }
    }

    if (labels.length > 0) {
      const fieldsToClear = labels.join(', ');
      if (
        !window.confirm(
          t`This change will clear incompatible values in ${fieldsToClear}. Continue?`,
        )
      ) {
        return null;
      }
    }

    return { extraFields, expectedValues, missing };
  };

  return {
    canRead,
    incoming,
    outgoing,
    participates:
      commercialField ||
      !!incoming ||
      outgoing.length > 0 ||
      affectedRequirements.length > 0,
    getAtomicChange,
    loading:
      loading ||
      (conditional.loading && !conditional.data) ||
      (commercial.loading && !commercial.configuration),
    unavailable:
      rulesUnavailable ||
      (usesDependencies && !data && !!error && !unsupported),
  };
};
