import { gql, type TypedDocumentNode } from '@apollo/client';

import { type ConditionalFieldRule } from '@/settings/data-model/conditional-field-rules/types/ConditionalFieldRule';
import { type FieldDependency } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';

export type CreationFormConfiguration = {
  revision: string | null;
  enabled: boolean;
  fieldIds: string[];
};

export type CreationFormSettings = CreationFormConfiguration & {
  compatibleFieldIds: string[];
};

export type ActiveCreationForm = {
  enabled: true;
  revision: string;
  fieldIds: string[];
  requiredIds: string[];
  defaultFieldIds: string[];
  dependencies: FieldDependency[];
  rules: ConditionalFieldRule[];
  ownerIds?: string[];
  ownerFieldId?: string;
};

export type CreationValues = Record<string, unknown>;

export type AdditionalFolioContext = {
  leadObjectId: string;
  leadRecordId: string;
  processRevision: string;
  proof: string;
};

export type AdditionalFolioForm = {
  context: AdditionalFolioContext;
  relationFieldId: string;
  numberFieldId: string;
  dateFieldId: string;
};

export const additionalFolioContextKey = '__cp04AdditionalFolio';

type ObjectVariables = { objectId: string };

export const creationFormQuery: TypedDocumentNode<
  { inconnectRecordCreationForm: ActiveCreationForm | { enabled: false } },
  ObjectVariables
> = gql`
  query InconnectRecordCreationForm($objectId: UUID!) {
    inconnectRecordCreationForm(objectId: $objectId)
  }
`;

export const creationFormSettingsQuery: TypedDocumentNode<
  { inconnectRecordCreationFormSettings: CreationFormSettings },
  ObjectVariables
> = gql`
  query InconnectRecordCreationFormSettings($objectId: UUID!) {
    inconnectRecordCreationFormSettings(objectId: $objectId)
  }
`;

export const replaceCreationFormMutation: TypedDocumentNode<
  { replaceInconnectRecordCreationForm: CreationFormConfiguration },
  ObjectVariables & {
    expectedRevision: string | null;
    enabled: boolean;
    fieldIds: string[];
  }
> = gql`
  mutation ReplaceInconnectRecordCreationForm(
    $objectId: UUID!
    $expectedRevision: String
    $enabled: Boolean!
    $fieldIds: [UUID!]!
  ) {
    replaceInconnectRecordCreationForm(
      objectId: $objectId
      expectedRevision: $expectedRevision
      enabled: $enabled
      fieldIds: $fieldIds
    )
  }
`;

export const submitCreationFormMutation: TypedDocumentNode<
  { submitInconnectRecordCreationForm: { recordId: string } },
  ObjectVariables & {
    revision: string;
    attemptId: string;
    values: CreationValues;
  }
> = gql`
  mutation SubmitInconnectRecordCreationForm(
    $objectId: UUID!
    $revision: String!
    $attemptId: UUID!
    $values: JSON!
  ) {
    submitInconnectRecordCreationForm(
      objectId: $objectId
      revision: $revision
      attemptId: $attemptId
      values: $values
    )
  }
`;
