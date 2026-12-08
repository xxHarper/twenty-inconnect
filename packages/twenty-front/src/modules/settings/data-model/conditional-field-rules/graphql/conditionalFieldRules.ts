import { gql } from '@apollo/client';

export const GET_CONDITIONAL_FIELD_RULES = gql`
  query GetConditionalFieldRules($objectId: UUID!) {
    inconnectConditionalFieldRules(objectId: $objectId)
  }
`;

export const REPLACE_CONDITIONAL_FIELD_RULES = gql`
  mutation ReplaceConditionalFieldRules(
    $objectId: UUID!
    $expectedRevision: String
    $rules: JSON!
  ) {
    replaceInconnectConditionalFieldRules(
      objectId: $objectId
      expectedRevision: $expectedRevision
      rules: $rules
    )
  }
`;
