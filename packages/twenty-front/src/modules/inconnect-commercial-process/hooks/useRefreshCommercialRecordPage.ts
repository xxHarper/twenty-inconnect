import { useApolloCoreClient } from '@/object-metadata/hooks/useApolloCoreClient';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { useFindOneRecordQuery } from '@/object-record/hooks/useFindOneRecordQuery';
import { buildFindOneRecordForShowPageOperationSignature } from '@/object-record/record-show/graphql/operations/factories/findOneRecordForShowPageOperationSignatureFactory';

export const useRefreshCommercialRecordPage = (
  object: EnrichedObjectMetadataItem,
  recordId: string,
) => {
  const apolloCoreClient = useApolloCoreClient();
  const { objectMetadataItems } = useObjectMetadataItems();
  const { findOneRecordQuery } = useFindOneRecordQuery({
    objectNameSingular: object.nameSingular,
    recordGqlFields: buildFindOneRecordForShowPageOperationSignature({
      objectMetadataItem: object,
      objectMetadataItems,
    }).fields,
    withSoftDeleted: true,
  });

  // The record-page query feeds the normal store sync, including authorized relations.
  return () =>
    apolloCoreClient.refetchQueries({
      include: [findOneRecordQuery],
      // Returning true lets Apollo retain the refetch if a record surface closes.
      onQueryUpdated: (query) =>
        query.variables.objectRecordId === recordId &&
        query.options.fetchPolicy !== 'standby',
    });
};
