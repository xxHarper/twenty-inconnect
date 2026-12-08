import { gql } from '@apollo/client';

export const GET_FIELD_DEPENDENCIES = gql`
  query GetFieldDependencies($objectId: UUID!) {
    inconnectFieldDependencies(objectId: $objectId)
  }
`;

export const REPLACE_FIELD_DEPENDENCIES = gql`
  mutation ReplaceFieldDependencies(
    $objectId: UUID!
    $expectedRevision: String
    $dependencies: JSON!
  ) {
    replaceInconnectFieldDependencies(
      objectId: $objectId
      expectedRevision: $expectedRevision
      dependencies: $dependencies
    )
  }
`;
