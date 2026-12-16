import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { InconnectMessagingRecordAction } from '@/inconnect-messaging/components/InconnectMessagingRecordAction';
import { getObjectMetadataIdentifierFields } from '@/object-metadata/utils/getObjectMetadataIdentifierFields';
import { ObjectRecordShowPageBreadcrumb } from '@/object-record/record-show/components/ObjectRecordShowPageBreadcrumb';
import { useRecordShowPagePagination } from '@/object-record/record-show/hooks/useRecordShowPagePagination';
import { PageCardHeader } from '@/ui/layout/page/components/PageCardHeader';

const StyledRecordHeader = styled.div`
  container-type: inline-size;
`;

const StyledRecordActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
  padding-block: ${themeCssVariables.spacing[1]};

  @container (min-width: 360px) {
    min-width: max-content;
  }
`;

export const RecordShowPageHeader = ({
  objectNameSingular,
  objectRecordId,
  children,
}: {
  objectNameSingular: string;
  objectRecordId: string;
  children?: React.ReactNode;
}) => {
  const { objectMetadataItem } = useRecordShowPagePagination(
    objectNameSingular,
    objectRecordId,
  );

  const { labelIdentifierFieldMetadataItem } =
    getObjectMetadataIdentifierFields({ objectMetadataItem });

  return (
    <StyledRecordHeader>
      <PageCardHeader
        breadcrumb={
          <ObjectRecordShowPageBreadcrumb
            objectNameSingular={objectNameSingular}
            objectRecordId={objectRecordId}
            objectLabel={objectMetadataItem.labelPlural}
            labelIdentifierFieldMetadataItem={labelIdentifierFieldMetadataItem}
          />
        }
        actionButton={
          <StyledRecordActions>
            <InconnectMessagingRecordAction
              objectMetadataId={objectMetadataItem.id}
              recordId={objectRecordId}
            />
            {children}
          </StyledRecordActions>
        }
      />
    </StyledRecordHeader>
  );
};
