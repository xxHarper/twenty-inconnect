export type FieldHistoryConfiguration = {
  enabled: boolean;
  revision: string | null;
  fieldIds: string[];
  availableFields: { id: string; label: string; name: string; type: string }[];
};

export type FieldHistoryRow = {
  id: string;
  fieldMetadataId: string;
  fieldType: string;
  fieldLabel: string;
  fieldLabelAtChange: string;
  changeKind: 'INSERT' | 'UPDATE';
  oldValue: string | null;
  newValue: string | null;
  oldLabel: string | null;
  newLabel: string | null;
  actorKind: string;
  actorId: string;
  actorName: string;
  source: string;
  operationId: string;
  occurredAt: string;
};

export type FieldHistoryPage = {
  rows: FieldHistoryRow[];
  availableFields: { id: string; label: string }[];
  nextCursor: string | null;
};
