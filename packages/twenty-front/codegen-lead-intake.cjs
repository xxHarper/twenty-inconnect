const schema = process.env.LEAD_INTAKE_SCHEMA;

if (!schema) {
  throw new Error('Specify the reviewed LEAD_INTAKE_SCHEMA explicitly');
}

module.exports = {
  schema,
  documents:
    './src/modules/inconnect-messaging/graphql/leadIntakeConversationContext.graphql',
  generates: {
    './src/generated-metadata/lead-intake-context.ts': {
      plugins: ['typescript', 'typescript-operations', 'typed-document-node'],
      config: {
        onlyOperationTypes: true,
        defaultScalarType: 'unknown',
        scalars: { UUID: 'string' },
        namingConvention: { enumValues: 'keep' },
        enumsAsTypes: true,
      },
    },
  },
};
