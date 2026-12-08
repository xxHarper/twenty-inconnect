import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  JSON: { input: unknown; output: unknown; }
  UUID: { input: string; output: string; }
};

export type Mutation = {
  executeInconnectCommercialTransition: Scalars['JSON']['output'];
  publishInconnectCommercialProcess: Scalars['JSON']['output'];
};


export type MutationExecuteInconnectCommercialTransitionArgs = {
  input: Scalars['JSON']['input'];
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
};


export type MutationPublishInconnectCommercialProcessArgs = {
  definition?: InputMaybe<Scalars['JSON']['input']>;
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  objectId: Scalars['UUID']['input'];
};

export type Query = {
  inconnectCommercialProcess: Scalars['JSON']['output'];
  inconnectCommercialRecordState?: Maybe<Scalars['JSON']['output']>;
  inconnectCommercialTransitionHistory: Scalars['JSON']['output'];
};


export type QueryInconnectCommercialProcessArgs = {
  objectId: Scalars['UUID']['input'];
};


export type QueryInconnectCommercialRecordStateArgs = {
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
};


export type QueryInconnectCommercialTransitionHistoryArgs = {
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
};

export type GetCommercialProcessQueryVariables = Exact<{
  objectId: Scalars['UUID']['input'];
}>;


export type GetCommercialProcessQuery = { inconnectCommercialProcess: unknown };

export type PublishCommercialProcessMutationVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  definition?: InputMaybe<Scalars['JSON']['input']>;
}>;


export type PublishCommercialProcessMutation = { publishInconnectCommercialProcess: unknown };

export type GetCommercialRecordStateQueryVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
}>;


export type GetCommercialRecordStateQuery = { inconnectCommercialRecordState?: unknown | null };

export type GetCommercialTransitionHistoryQueryVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
}>;


export type GetCommercialTransitionHistoryQuery = { inconnectCommercialTransitionHistory: unknown };

export type ExecuteCommercialTransitionMutationVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  recordId: Scalars['UUID']['input'];
  input: Scalars['JSON']['input'];
}>;


export type ExecuteCommercialTransitionMutation = { executeInconnectCommercialTransition: unknown };


export const GetCommercialProcessDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"GetCommercialProcess"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectCommercialProcess"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}}]}]}}]} as unknown as DocumentNode<GetCommercialProcessQuery, GetCommercialProcessQueryVariables>;
export const PublishCommercialProcessDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"PublishCommercialProcess"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"String"}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"definition"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"JSON"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"publishInconnectCommercialProcess"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"expectedRevision"},"value":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}}},{"kind":"Argument","name":{"kind":"Name","value":"definition"},"value":{"kind":"Variable","name":{"kind":"Name","value":"definition"}}}]}]}}]} as unknown as DocumentNode<PublishCommercialProcessMutation, PublishCommercialProcessMutationVariables>;
export const GetCommercialRecordStateDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"GetCommercialRecordState"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectCommercialRecordState"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"recordId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}}}]}]}}]} as unknown as DocumentNode<GetCommercialRecordStateQuery, GetCommercialRecordStateQueryVariables>;
export const GetCommercialTransitionHistoryDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"GetCommercialTransitionHistory"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectCommercialTransitionHistory"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"recordId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}}}]}]}}]} as unknown as DocumentNode<GetCommercialTransitionHistoryQuery, GetCommercialTransitionHistoryQueryVariables>;
export const ExecuteCommercialTransitionDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"ExecuteCommercialTransition"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"input"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"JSON"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"executeInconnectCommercialTransition"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"recordId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"recordId"}}},{"kind":"Argument","name":{"kind":"Name","value":"input"},"value":{"kind":"Variable","name":{"kind":"Name","value":"input"}}}]}]}}]} as unknown as DocumentNode<ExecuteCommercialTransitionMutation, ExecuteCommercialTransitionMutationVariables>;