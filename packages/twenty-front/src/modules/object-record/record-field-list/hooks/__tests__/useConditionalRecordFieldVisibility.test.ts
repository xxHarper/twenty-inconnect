import { renderHook } from '@testing-library/react';
import { FieldMetadataType } from 'twenty-shared/types';

import { useConditionalRecordFieldVisibility } from '@/object-record/record-field-list/hooks/useConditionalRecordFieldVisibility';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockUseFindOneRecord = jest.fn();
const mockRecord = jest.fn();

jest.mock('@/object-record/hooks/useFindOneRecord', () => ({
  useFindOneRecord: (options: unknown) => mockUseFindOneRecord(options),
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue', () => ({
  useAtomFamilyStateValue: () => mockRecord(),
}));
jest.mock(
  '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules',
  () => ({
    useConditionalFieldRules: () => ({
      data: {
        inconnectConditionalFieldRules: {
          rules: [
            {
              fieldId: 'description',
              visibility: 'when',
              required: 'when',
              condition: { controllerFieldId: 'stage', optionKey: 'id:closed' },
            },
          ],
        },
      },
    }),
  }),
);

const object = getTestEnrichedObjectMetadataItemsMock()[0];
const stage = {
  ...object.fields[0],
  id: 'stage',
  name: 'stage',
  type: FieldMetadataType.SELECT,
  options: [
    {
      id: 'closed',
      label: 'Closed',
      value: 'CLOSED',
      color: 'red' as const,
      position: 0,
    },
  ],
};

beforeEach(() => {
  mockRecord.mockReturnValue({});
  mockUseFindOneRecord.mockReturnValue({});
});

it('reacts to the current SELECT value and preserves unrelated layout fields', () => {
  const { result, rerender } = renderHook(() =>
    useConditionalRecordFieldVisibility(
      { ...object, readableFields: [stage] },
      'example',
    ),
  );

  expect(result.current('description')).toBe(false);
  expect(result.current('another-field')).toBe(true);
  expect(mockUseFindOneRecord).toHaveBeenLastCalledWith(
    expect.objectContaining({
      skip: false,
      recordGqlFields: { id: true, stage: true },
    }),
  );

  mockRecord.mockReturnValue({ stage: 'CLOSED' });
  rerender();
  expect(result.current('description')).toBe(true);

  mockRecord.mockReturnValue({ stage: null });
  rerender();
  expect(result.current('description')).toBe(false);
});

it('does not fetch a restricted controller or evaluate its cached value', () => {
  mockRecord.mockReturnValue({ stage: 'CLOSED' });
  const { result } = renderHook(() =>
    useConditionalRecordFieldVisibility(
      { ...object, readableFields: [] },
      'example',
    ),
  );

  expect(result.current('description')).toBe(false);
  expect(mockUseFindOneRecord).toHaveBeenLastCalledWith(
    expect.objectContaining({ skip: true, recordGqlFields: { id: true } }),
  );
});
