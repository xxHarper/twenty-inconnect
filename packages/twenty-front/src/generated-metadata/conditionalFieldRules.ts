import type { ConditionalFieldRuleInput } from '../modules/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import type { ConditionalFieldRuleSet } from '../modules/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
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
  JSON: { input: ConditionalFieldRuleInput; output: ConditionalFieldRuleSet; }
  UUID: { input: string; output: string; }
};

export type Mutation = {
  replaceInconnectConditionalFieldRules: Scalars['JSON']['output'];
};


export type MutationReplaceInconnectConditionalFieldRulesArgs = {
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  objectId: Scalars['UUID']['input'];
  rules: Scalars['JSON']['input'];
};

export type Query = {
  inconnectConditionalFieldRules: Scalars['JSON']['output'];
};


export type QueryInconnectConditionalFieldRulesArgs = {
  objectId: Scalars['UUID']['input'];
};

export type GetConditionalFieldRulesQueryVariables = Exact<{
  objectId: Scalars['UUID']['input'];
}>;


export type GetConditionalFieldRulesQuery = { inconnectConditionalFieldRules: ConditionalFieldRuleSet };

export type ReplaceConditionalFieldRulesMutationVariables = Exact<{
  objectId: Scalars['UUID']['input'];
  expectedRevision?: InputMaybe<Scalars['String']['input']>;
  rules: Scalars['JSON']['input'];
}>;


export type ReplaceConditionalFieldRulesMutation = { replaceInconnectConditionalFieldRules: ConditionalFieldRuleSet };


export const GetConditionalFieldRulesDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"GetConditionalFieldRules"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectConditionalFieldRules"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}}]}]}}]} as unknown as DocumentNode<GetConditionalFieldRulesQuery, GetConditionalFieldRulesQueryVariables>;
export const ReplaceConditionalFieldRulesDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"ReplaceConditionalFieldRules"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"String"}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"rules"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"JSON"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"replaceInconnectConditionalFieldRules"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"objectId"},"value":{"kind":"Variable","name":{"kind":"Name","value":"objectId"}}},{"kind":"Argument","name":{"kind":"Name","value":"expectedRevision"},"value":{"kind":"Variable","name":{"kind":"Name","value":"expectedRevision"}}},{"kind":"Argument","name":{"kind":"Name","value":"rules"},"value":{"kind":"Variable","name":{"kind":"Name","value":"rules"}}}]}]}}]} as unknown as DocumentNode<ReplaceConditionalFieldRulesMutation, ReplaceConditionalFieldRulesMutationVariables>;