// Only signed Meta ingress can persist this provider event on a Meta connection.
export const META_INBOUND_COST_RECEIPT_JOIN = `
  receipt."workspaceId"=message."workspaceId"
  AND receipt."providerConnectionId"=message."providerConnectionId"
  AND receipt."eventKind"='INBOUND_MESSAGE'
  AND receipt."processingState"='PROCESSED'
  AND receipt."idempotencyKey"=message."providerMessageId"
  AND receipt."firstReceivedAt"=message."serverReceivedAt"
  AND receipt."normalizedMetadata"->>'kind'='INBOUND_MESSAGE'
  AND receipt."normalizedMetadata"->>'idempotencyKey'=receipt."idempotencyKey"
  AND receipt."normalizedMetadata"->>'providerMessageId'=message."providerMessageId"
  AND receipt."normalizedMetadata"->'providerMetadata'->>'provider'='META'
  AND receipt."normalizedMetadata"->>'externalAddressNormalized'=conversation."externalAddressNormalized"
  AND message."providerMetadata"->>'provider'='META'`;

export const META_INBOUND_COST_CONVERSATION_JOIN = `
  conversation.id=message."conversationId"
  AND conversation."workspaceId"=message."workspaceId"
  AND conversation."providerConnectionId"=message."providerConnectionId"`;

export const selectMetaInboundCostReceipt = `SELECT receipt.id
  FROM core."inconnectMessagingMessage" message
  JOIN core."inconnectMessagingConversation" conversation ON ${META_INBOUND_COST_CONVERSATION_JOIN}
  JOIN core."inconnectMessagingProviderConnection" connection
    ON connection.id=message."providerConnectionId" AND connection."workspaceId"=message."workspaceId"
    AND connection.provider='META' AND connection.channel='WHATSAPP'
  JOIN core."inconnectMessagingWebhookReceipt" receipt ON ${META_INBOUND_COST_RECEIPT_JOIN}
  WHERE message."workspaceId"=$1 AND message.id=$2 AND message."providerConnectionId"=$3
    AND message.direction='INBOUND'`;
