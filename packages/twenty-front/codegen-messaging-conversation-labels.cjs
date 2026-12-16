module.exports = {
  schema:
    process.env.MESSAGING_CONTEXT_SCHEMA ??
    `${process.env.REACT_APP_SERVER_BASE_URL ?? 'http://localhost:3000'}/metadata`,
  documents:
    './src/modules/inconnect-messaging/graphql/messagingConversationLabels.graphql',
  generates: {
    './src/generated-metadata/messaging-conversation-labels.ts': {
      plugins: ['typescript', 'typescript-operations', 'typed-document-node'],
      config: {
        onlyOperationTypes: true,
        defaultScalarType: 'unknown',
        scalars: { UUID: 'string' },
      },
    },
  },
};
