export const timestampText = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

export const MESSAGING_RATE_TABLE = 'core."inconnectMessagingCostRate"';
export const MESSAGING_ESTIMATE_TABLE = 'core."inconnectMessagingCostEstimate"';
export const MESSAGING_FINANCIAL_EVIDENCE_TABLE =
  'core."inconnectMessagingFinancialEvidence"';
export const MESSAGING_COST_OUTBOX_TABLE =
  'core."inconnectMessagingOutboxEvent"';
export const MESSAGING_COST_OUTBOX_EVENT = 'MESSAGE_COST_ESTIMATION_REQUESTED';
