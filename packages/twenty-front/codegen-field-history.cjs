module.exports = {
  schema:
    process.env.FIELD_HISTORY_SCHEMA ??
    `${process.env.REACT_APP_SERVER_BASE_URL ?? 'http://localhost:3000'}/metadata`,
  documents:
    './src/modules/inconnect-field-history/graphql/fieldHistory.graphql',
  generates: {
    './src/generated-metadata/field-history.ts': {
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
