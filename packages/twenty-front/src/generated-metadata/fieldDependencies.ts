import type { FieldDependencyInput } from '../modules/settings/data-model/field-dependencies/utils/fieldDependencies';
import type { FieldDependencySet } from '../modules/settings/data-model/field-dependencies/utils/fieldDependencies';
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
  JSON: { input: FieldDependencyInput; output: FieldDependencySet; }
  UUID: { input: string; output: string; }
};

export type Mutation = {
  replaceInconnectFieldDependencies: Scalars['JSON']['output'];
};


export type MutationReplaceInconnectFieldDependenciesArgs = {
  dependencies: Scalars['JSON']['input'];
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  objectId: Scalars['UUID']['input'];
};

export type Query = {
  inconnectFieldDependencies: Scalars['JSON']['output'];
};


export type QueryInconnectFieldDependenciesArgs = {
  objectId: Scalars['UUID']['input'];
};

export type GetFieldDependenciesQueryVariables = Exact<{
  objectId: Scalars['UUID']['input'];
}>;


export type GetFieldDependenciesQuery = { inconnectFieldDependencies: FieldDependencySet };

export type ReplaceFieldDependenciesMutationVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  dependencies: Scalars['JSON']['input'];
}>;


export type ReplaceFieldDependenciesMutation = { replaceInconnectFieldDependencies: FieldDependencySet };


export const GetFieldDependenciesDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"GetFieldDependencies"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectFieldDependencies"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}}]}]}}]} as unknown as DocumentNode<GetFieldDependenciesQuery, GetFieldDependenciesQueryVariables>;
export const ReplaceFieldDependenciesDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"ReplaceFieldDependencies"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"String"}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"dependencies"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"JSON"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"replaceInconnectFieldDependencies"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"expectedRevision"},"value":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}}},{"kind":"Argument","name":{"kind":"Name","value":"dependencies"},"value":{"kind":"Variable","name":{"kind":"Name","value":"dependencies"}}}]}]}}]} as unknown as DocumentNode<ReplaceFieldDependenciesMutation, ReplaceFieldDependenciesMutationVariables>;