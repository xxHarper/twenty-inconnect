import { gql } from '@apollo/client';

export const GET_COMMERCIAL_PROCESS = gql`
  query GetCommercialProcess($objectId: UUID!) {
    inconnectCommercialProcess(objectId: $objectId)
  }
`;

export const PUBLISH_COMMERCIAL_PROCESS = gql`
  mutation PublishCommercialProcess(
    $objectId: UUID!
    $expectedRevision: String
    $definition: JSON
  ) {
    publishInconnectCommercialProcess(
      objectId: $objectId
      expectedRevision: $expectedRevision
      definition: $definition
    )
  }
`;

export const GET_COMMERCIAL_RECORD_STATE = gql`
  query GetCommercialRecordState($objectId: UUID!, $recordId: UUID!) {
    inconnectCommercialRecordState(objectId: $objectId, recordId: $recordId)
  }
`;

export const GET_COMMERCIAL_TRANSITION_HISTORY = gql`
  query GetCommercialTransitionHistory($objectId: UUID!, $recordId: UUID!) {
    inconnectCommercialTransitionHistory(
      objectId: $objectId
      recordId: $recordId
    )
  }
`;

export const EXECUTE_COMMERCIAL_TRANSITION = gql`
  mutation ExecuteCommercialTransition(
    $objectId: UUID!
    $recordId: UUID!
    $input: JSON!
  ) {
    executeInconnectCommercialTransition(
      objectId: $objectId
      recordId: $recordId
      input: $input
    )
  }
`;
