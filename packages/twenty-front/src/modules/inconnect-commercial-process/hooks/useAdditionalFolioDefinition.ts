import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { RelationType } from '~/generated-metadata/graphql';

export const useAdditionalFolioDefinition = (
  object: EnrichedObjectMetadataItem,
  field: {
    id: string;
    relationType?: RelationType;
    targetObjectId?: string;
    targetFieldId?: string;
  },
) => {
  const skip =
    field.relationType !== RelationType.ONE_TO_MANY ||
    object.isSystem ||
    object.isRemote;
  const { configuration, loading, error } = useCommercialProcess(
    object.id,
    skip,
  );
  const definition = configuration?.definition;
  const matchedDefinition =
    definition?.leadFoliosFieldId === field.id &&
    definition.folioObjectId === field.targetObjectId &&
    definition.folioLeadFieldId === field.targetFieldId
      ? definition
      : undefined;
  return {
    definition: matchedDefinition,
    allowGenericCreate:
      skip ||
      (!loading && !error && configuration !== undefined && !matchedDefinition),
  };
};
