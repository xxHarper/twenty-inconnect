import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { skipToken, useQuery } from '@apollo/client/react';

import { GetConditionalFieldRulesDocument } from '~/generated-metadata/conditionalFieldRules';

export const useConditionalFieldRules = (objectId: string, skip = false) => {
  const result = useQuery(
    GetConditionalFieldRulesDocument,
    skip
      ? skipToken
      : {
          variables: { objectId },
          fetchPolicy: 'cache-and-network',
          nextFetchPolicy: 'cache-first',
        },
  );
  const unsupported =
    CombinedGraphQLErrors.is(result.error) &&
    result.error.errors.some((error) =>
      error.message.includes(
        'Cannot query field "inconnectConditionalFieldRules"',
      ),
    );

  return { ...result, unsupported };
};
