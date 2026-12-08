import { useQuery } from '@apollo/client/react';
import { CombinedGraphQLErrors } from '@apollo/client/errors';

import { GetFieldDependenciesDocument } from '~/generated-metadata/fieldDependencies';

export const useFieldDependencies = (objectId: string, skip = false) => {
  const result = useQuery(GetFieldDependenciesDocument, {
    variables: { objectId },
    skip,
    fetchPolicy: 'network-only',
  });

  const unsupported =
    CombinedGraphQLErrors.is(result.error) &&
    result.error.errors.length === 1 &&
    result.error.errors[0].message.startsWith(
      'Cannot query field "inconnectFieldDependencies" on type "Query".',
    );

  return { ...result, unsupported };
};
