import { renderHook } from '@testing-library/react';

import { useAdditionalFolioDefinition } from '@/inconnect-commercial-process/hooks/useAdditionalFolioDefinition';
import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import { RelationType } from '~/generated-metadata/graphql';

jest.mock('@/inconnect-commercial-process/hooks/useCommercialProcess');

const object = { id: 'lead', isSystem: false, isRemote: false } as never;
const relation = {
  id: 'folios',
  relationType: RelationType.ONE_TO_MANY,
  targetObjectId: 'folio',
  targetFieldId: 'leadLink',
};
const definition = {
  leadFoliosFieldId: 'folios',
  folioObjectId: 'folio',
  folioLeadFieldId: 'leadLink',
};
const mockProcess = (
  configuration: unknown,
  loading = false,
  error?: Error,
) => {
  jest
    .mocked(useCommercialProcess)
    .mockReturnValue({ configuration, loading, error } as never);
};

describe('additional Folio creation authority in relation widgets', () => {
  it('does not offer generic provisional creation while the commercial relation is unresolved', () => {
    mockProcess(undefined, true);
    const { result, rerender } = renderHook(() =>
      useAdditionalFolioDefinition(object, relation),
    );
    expect(result.current).toEqual({
      definition: undefined,
      allowGenericCreate: false,
    });
    mockProcess(undefined, false, new Error('Unavailable'));
    rerender();
    expect(result.current.allowGenericCreate).toBe(false);
  });

  it('offers the dedicated Folio action and preserves generic creation for unrelated relations', () => {
    mockProcess({ definition });
    const matched = renderHook(() =>
      useAdditionalFolioDefinition(object, relation),
    );
    expect(matched.result.current).toEqual({
      definition,
      allowGenericCreate: false,
    });
    const other = renderHook(() =>
      useAdditionalFolioDefinition(object, { ...relation, id: 'other' }),
    );
    expect(other.result.current.allowGenericCreate).toBe(true);
    const parent = renderHook(() =>
      useAdditionalFolioDefinition(object, {
        ...relation,
        relationType: RelationType.MANY_TO_ONE,
      }),
    );
    expect(parent.result.current.allowGenericCreate).toBe(true);
  });
});
