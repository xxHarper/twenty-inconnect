import { skipToken, useQuery } from '@apollo/client/react';

import { type CommercialConfiguration } from '@/inconnect-commercial-process/types/CommercialProcess';
import { GetCommercialProcessDocument } from '~/generated-metadata/commercialProcess';

export const useCommercialProcess = (objectId: string, skip = false) => {
  const query = useQuery(
    GetCommercialProcessDocument,
    skip
      ? skipToken
      : {
          variables: { objectId },
          fetchPolicy: 'cache-and-network',
          nextFetchPolicy: 'cache-first',
        },
  );
  return {
    ...query,
    configuration: query.data?.inconnectCommercialProcess as
      | CommercialConfiguration
      | undefined,
  };
};
