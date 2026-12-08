import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';

import { ConditionalFieldRuleSettingsResolver } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-settings.resolver';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

describe('conditional field rules metadata API', () => {
  it('uses the workspace guard and extends the metadata schema with an administrative mutation', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    await moduleRef.init();
    try {
      const schema = await moduleRef
        .get(GraphQLSchemaFactory)
        .create([ConditionalFieldRuleSettingsResolver]);
      const mutation = schema
        .getMutationType()
        ?.getFields().replaceInconnectConditionalFieldRules;
      const query = schema
        .getQueryType()
        ?.getFields().inconnectConditionalFieldRules;
      expect(query?.type.toString()).toBe('JSON!');
      expect(mutation?.args.map((arg) => arg.name)).toEqual([
        'objectId',
        'expectedRevision',
        'rules',
      ]);
      expect(
        Reflect.getMetadata(
          GUARDS_METADATA,
          ConditionalFieldRuleSettingsResolver,
        ),
      ).toContain(WorkspaceAuthGuard);
      expect(
        Reflect.getMetadata(
          GUARDS_METADATA,
          ConditionalFieldRuleSettingsResolver.prototype
            .replaceInconnectConditionalFieldRules,
        ),
      ).toHaveLength(1);
    } finally {
      await moduleRef.close();
    }
  });
});
