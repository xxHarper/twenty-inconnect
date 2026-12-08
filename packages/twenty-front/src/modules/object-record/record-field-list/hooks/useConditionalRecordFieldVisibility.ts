import { useMemo } from 'react';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useFindOneRecord } from '@/object-record/hooks/useFindOneRecord';
import { recordStoreFamilyState } from '@/object-record/record-store/states/recordStoreFamilyState';
import { useConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules';
import { matchesConditionalFieldRule } from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';

export const useConditionalRecordFieldVisibility = (
  object: EnrichedObjectMetadataItem,
  recordId: string,
) => {
  const { data } = useConditionalFieldRules(object.id, object.isRemote);
  const record = useAtomFamilyStateValue(recordStoreFamilyState, recordId);
  const visibilityRules = useMemo(
    () =>
      (data?.inconnectConditionalFieldRules.rules ?? []).filter(
        (rule) => rule.visibility === 'when',
      ),
    [data],
  );
  const authorizedFields = object.readableFields.filter((field) =>
    visibilityRules.some(
      (rule) => rule.condition?.controllerFieldId === field.id,
    ),
  );
  const fieldsToFetch = authorizedFields.filter(
    (field) => record?.[field.name] === undefined,
  );
  const query = useFindOneRecord({
    objectNameSingular: object.nameSingular,
    objectRecordId: recordId,
    skip: fieldsToFetch.length === 0,
    recordGqlFields: {
      id: true,
      ...Object.fromEntries(fieldsToFetch.map((field) => [field.name, true])),
    },
  });

  return (fieldId: string) => {
    const rule = visibilityRules.find(
      (candidate) => candidate.fieldId === fieldId,
    );
    if (!rule) return true;

    // The layout applies standard field permissions before evaluating a condition.
    const controller = authorizedFields.find(
      (field) => field.id === rule.condition?.controllerFieldId,
    );
    if (!controller) return false;

    const storedValue = record?.[controller.name];
    return matchesConditionalFieldRule(
      rule,
      controller,
      storedValue === undefined ? query.record?.[controller.name] : storedValue,
    );
  };
};
