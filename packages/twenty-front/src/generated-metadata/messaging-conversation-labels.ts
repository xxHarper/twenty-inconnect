import { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';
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
  /** A UUID scalar type */
  UUID: { input: string; output: string; }
};

export enum InconnectMessagingContextState {
  Linked = 'LINKED',
  Unassigned = 'UNASSIGNED'
}

export enum InconnectMessagingContextValueKind {
  Boolean = 'BOOLEAN',
  Date = 'DATE',
  DateTime = 'DATE_TIME',
  Email = 'EMAIL',
  MultiSelect = 'MULTI_SELECT',
  Number = 'NUMBER',
  Phone = 'PHONE',
  Select = 'SELECT',
  Text = 'TEXT',
  Url = 'URL'
}

export type InconnectMessagingConversationRecordLabelsQueryVariables = Exact<{
  conversationIds: Array<Scalars['UUID']['input']> | Scalars['UUID']['input'];
}>;


export type InconnectMessagingConversationRecordLabelsQuery = { __typename?: 'Query', inconnectMessagingConversationRecordLabels: Array<{ __typename?: 'InconnectMessagingConversationRecordLabel', conversationId: string, recordLabel: string }> };


export const InconnectMessagingConversationRecordLabelsDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"InconnectMessagingConversationRecordLabels"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"conversationIds"}},"type":{"kind":"NonNullType","type":{"kind":"ListType","type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UUID"}}}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"inconnectMessagingConversationRecordLabels"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"conversationIds"},"value":{"kind":"Variable","name":{"kind":"Name","value":"conversationIds"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"conversationId"}},{"kind":"Field","name":{"kind":"Name","value":"recordLabel"}}]}}]}}]} as unknown as DocumentNode<InconnectMessagingConversationRecordLabelsQuery, InconnectMessagingConversationRecordLabelsQueryVariables>;