module.exports = {
  schema:
    process.env.MESSAGING_FINANCE_SCHEMA ??
    `${process.env.REACT_APP_SERVER_BASE_URL ?? 'http://localhost:3000'}/metadata`,
  documents:
    './src/modules/inconnect-messaging/graphql/messagingFinancial.graphql',
  generates: {
    './src/generated-metadata/messaging-finance.ts': {
      plugins: ['typescript', 'typescript-operations', 'typed-document-node'],
      config: {
        onlyOperationTypes: true,
        defaultScalarType: 'unknown',
        scalars: { UUID: 'string' },
        namingConvention: { enumValues: 'keep' },
      },
    },
  },
};
