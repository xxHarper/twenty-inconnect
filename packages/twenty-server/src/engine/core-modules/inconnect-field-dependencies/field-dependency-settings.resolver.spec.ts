import { type CanActivate, type ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  GqlExecutionContext,
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';

import { PermissionFlagType } from 'twenty-shared/constants';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { FieldDependencySettingsResolver } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-settings.resolver';
import { type FieldDependencySettingsService } from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-settings.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { FieldMetadataResolver } from 'src/engine/metadata-modules/field-metadata/field-metadata.resolver';
import { PermissionsException } from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';

const workspace = {
  id: '00000000-0000-4000-8000-000000000001',
  activationStatus: WorkspaceActivationStatus.ACTIVE,
} as WorkspaceEntity;
const objectId = '00000000-0000-4000-8000-000000000002';

afterEach(() => jest.restoreAllMocks());

describe('field dependencies metadata entry points', () => {
  it('exposes only the object, expected revision and dependencies in the metadata schema', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    try {
      await module.init();
      const schema = await module
        .get(GraphQLSchemaFactory)
        .create([FieldDependencySettingsResolver]);
      const read = schema
        .getQueryType()
        ?.getFields().inconnectFieldDependencies;
      const write = schema
        .getMutationType()
        ?.getFields().replaceInconnectFieldDependencies;

      expect(read?.type.toString()).toBe('JSON!');
      expect(
        read?.args.map(({ name, type }) => [name, type.toString()]),
      ).toEqual([['objectId', 'UUID!']]);
      expect(write?.type.toString()).toBe('JSON!');
      expect(
        write?.args.map(({ name, type }) => [name, type.toString()]),
      ).toEqual([
        ['objectId', 'UUID!'],
        ['expectedRevision', 'String'],
        ['dependencies', 'JSON!'],
      ]);
    } finally {
      await module.close();
    }
  });

  it('forwards only the authenticated workspace and rejects publication during setup', async () => {
    const replace = jest.fn();
    const resolver = new FieldDependencySettingsResolver({
      replace,
    } as unknown as FieldDependencySettingsService);

    await resolver.replaceInconnectFieldDependencies(
      workspace,
      objectId,
      undefined,
      [],
    );
    expect(replace).toHaveBeenCalledWith({
      workspaceId: workspace.id,
      objectId,
      expectedRevision: null,
      dependencies: [],
    });

    await expect(
      resolver.replaceInconnectFieldDependencies(
        {
          ...workspace,
          activationStatus: WorkspaceActivationStatus.PENDING_CREATION,
        },
        objectId,
        null,
        [],
      ),
    ).rejects.toThrow('An active workspace is required');
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'CP-02',
      FieldDependencySettingsResolver.prototype
        .replaceInconnectFieldDependencies,
    ],
    ['CP-01', FieldMetadataResolver.prototype.updateOneField],
  ])(
    'denies a signed-in caller without DATA_MODEL on %s publication',
    async (_, action) => {
      const permissionsService = {
        userHasWorkspaceSettingPermission: jest.fn().mockResolvedValue(false),
      } as unknown as PermissionsService;
      const auth = {
        workspace,
        userWorkspaceId: 'user',
        application: { id: 'application' },
      };
      jest.spyOn(GqlExecutionContext, 'create').mockReturnValue({
        getContext: () => ({ req: auth }),
      } as GqlExecutionContext);

      const [Guard]: (new (service: PermissionsService) => CanActivate)[] =
        Reflect.getMetadata(GUARDS_METADATA, action);

      expect(
        Reflect.getMetadata(GUARDS_METADATA, FieldDependencySettingsResolver),
      ).toContain(WorkspaceAuthGuard);
      await expect(
        new Guard(permissionsService).canActivate({} as ExecutionContext),
      ).rejects.toThrow(PermissionsException);
      expect(
        permissionsService.userHasWorkspaceSettingPermission,
      ).toHaveBeenCalledWith({
        userWorkspaceId: 'user',
        workspaceId: workspace.id,
        setting: PermissionFlagType.DATA_MODEL,
        applicationId: 'application',
        apiKeyId: undefined,
      });
    },
  );
});
