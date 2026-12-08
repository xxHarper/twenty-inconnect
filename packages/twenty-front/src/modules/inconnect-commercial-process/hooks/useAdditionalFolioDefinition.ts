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
  const { configuration } = useCommercialProcess(
    object.id,
    field.relationType !== RelationType.ONE_TO_MANY ||
      object.isSystem ||
      object.isRemote,
  );
  const definition = configuration?.definition;

  return definition?.leadFoliosFieldId === field.id &&
    definition.folioObjectId === field.targetObjectId &&
    definition.folioLeadFieldId === field.targetFieldId
    ? definition
    : undefined;
};
