import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { PermissionFlagType } from 'twenty-shared/constants';
import { type DataSource, type EntityManager } from 'typeorm';

import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { type RawAuthContext } from 'src/engine/core-modules/auth/types/raw-auth-context.type';
import { CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import {
  createCommunicationChannelSchema,
  updateCommunicationChannelSchema,
} from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-input';
import { CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import { CommunicationChannelMemberEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-member.entity';
import { CommunicationChannelTeamEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-team.entity';
import { InconnectCommercialTeamEntity } from 'src/engine/core-modules/inconnect-record-access/entities/inconnect-commercial-team.entity';
import { type InconnectWorkspaceMemberService } from 'src/engine/core-modules/inconnect-record-access/services/inconnect-workspace-member.service';
import { type PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';

const workspaceId = '10000000-0000-4000-8000-000000000001';
const workspaceMemberId = '10000000-0000-4000-8000-000000000002';
const userId = '10000000-0000-4000-8000-000000000003';
const userWorkspaceId = '10000000-0000-4000-8000-000000000004';
const channelId = '10000000-0000-4000-8000-000000000005';
const teamIds = [
  '10000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000007',
];

const auth = {
  tokenType: JwtTokenTypeEnum.ACCESS,
  workspace: { id: workspaceId },
  user: { id: userId },
  userWorkspaceId,
  workspaceMemberId,
  workspaceMember: { id: workspaceMemberId, userId },
} as RawAuthContext;

const input = {
  name: 'Channel',
  description: null,
  isActive: false,
  teamIds,
  workspaceMemberIds: [workspaceMemberId],
};

const setup = () => {
  const query = jest.fn().mockResolvedValue([]);
  const repository = {
    findOne: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockResolvedValue({ id: channelId }),
    update: jest.fn(),
  };
  const manager = {
    query,
    getRepository: jest.fn().mockReturnValue(repository),
    countBy: jest.fn().mockResolvedValue(2),
    find: jest.fn().mockResolvedValue([]),
    insert: jest.fn(),
    delete: jest.fn(),
  };
  const transaction = jest.fn(
    async (
      callbackOrIsolation:
        | string
        | ((manager: EntityManager) => Promise<unknown>),
      callback?: (manager: EntityManager) => Promise<unknown>,
    ) => {
      const execute =
        typeof callbackOrIsolation === 'function'
          ? callbackOrIsolation
          : callback;

      return execute?.(manager as unknown as EntityManager);
    },
  );
  const dataSource = { transaction } as unknown as DataSource;
  const members = {
    isCurrentWorkspaceMember: jest.fn().mockResolvedValue(true),
    getWorkspaceMemberStates: jest
      .fn()
      .mockResolvedValue(
        new Map([
          [workspaceMemberId, { id: workspaceMemberId, isAssignable: true }],
        ]),
      ),
    getAssignableWorkspaceMemberProfiles: jest.fn().mockResolvedValue([]),
  };
  const memberService = members as unknown as InconnectWorkspaceMemberService;
  const permissionCheck = jest.fn().mockResolvedValue(true);
  const authorization = new CommunicationChannelAuthorizationService(
    dataSource,
    memberService,
  );
  const settings = new CommunicationChannelSettingsService(
    dataSource,
    {
      userHasWorkspaceSettingPermission: permissionCheck,
    } as unknown as PermissionsService,
    authorization,
    memberService,
  );

  return {
    settings,
    authorization,
    permissionCheck,
    members,
    repository,
    manager,
    query,
    transaction,
  };
};

describe('CC-01 administration', () => {
  it('creates a scoped channel and persists multiple teams and individual assignments in one transaction', async () => {
    const { settings, permissionCheck, manager, repository, transaction } =
      setup();

    await expect(settings.save(auth, input)).resolves.toEqual({
      id: channelId,
    });

    expect(permissionCheck).toHaveBeenCalledWith({
      workspaceId,
      userWorkspaceId,
      setting: PermissionFlagType.SECURITY,
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId,
        isActive: false,
        createdByWorkspaceMemberId: workspaceMemberId,
      }),
    );
    expect(manager.countBy).toHaveBeenCalledWith(
      InconnectCommercialTeamEntity,
      expect.objectContaining({ workspaceId }),
    );
    expect(manager.insert).toHaveBeenCalledWith(
      CommunicationChannelTeamEntity,
      teamIds.map((teamId) => ({ channelId, workspaceId, teamId })),
    );
    expect(manager.insert).toHaveBeenCalledWith(
      CommunicationChannelMemberEntity,
      [{ channelId, workspaceId, workspaceMemberId }],
    );
  });

  it('edits the scoped locked row and removes obsolete grants while deactivating', async () => {
    const { settings, manager, repository } = setup();
    repository.findOne.mockResolvedValue({
      id: channelId,
      revision: '9007199254740993',
    });

    await settings.save(
      auth,
      {
        ...input,
        name: 'Renamed',
        teamIds: [],
        workspaceMemberIds: [],
      },
      { id: channelId, revision: '9007199254740993' },
    );

    expect(repository.findOne).toHaveBeenCalledWith({
      where: { id: channelId, workspaceId },
      lock: { mode: 'pessimistic_write' },
    });
    expect(repository.update).toHaveBeenCalledWith(
      { id: channelId, workspaceId },
      expect.objectContaining({
        name: 'Renamed',
        revision: '9007199254740994',
        isActive: false,
      }),
    );
    expect(manager.delete).toHaveBeenCalledWith(
      CommunicationChannelTeamEntity,
      { channelId, workspaceId },
    );
    expect(manager.delete).toHaveBeenCalledWith(
      CommunicationChannelMemberEntity,
      { channelId, workspaceId },
    );
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('lists saved assignments and candidates inside the actor workspace', async () => {
    const { settings, manager } = setup();
    manager.find
      .mockResolvedValueOnce([{ id: channelId, name: 'Channel' }])
      .mockResolvedValueOnce(teamIds.map((teamId) => ({ channelId, teamId })))
      .mockResolvedValueOnce([{ channelId, workspaceMemberId }])
      .mockResolvedValueOnce([]);

    await expect(settings.list(auth)).resolves.toMatchObject({
      channels: [
        { id: channelId, teamIds, workspaceMemberIds: [workspaceMemberId] },
      ],
    });
    expect(
      manager.find.mock.calls.every(
        ([, options]) => options.where.workspaceId === workspaceId,
      ),
    ).toBe(true);
  });

  it('rejects a missing or foreign channel and a stale revision before changing assignments', async () => {
    const { settings, repository, manager } = setup();

    await expect(
      settings.save(auth, input, { id: channelId, revision: '1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    repository.findOne.mockResolvedValue({ id: channelId, revision: '2' });
    await expect(
      settings.save(auth, input, { id: channelId, revision: '1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.update).not.toHaveBeenCalled();
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('rejects a foreign team or an unavailable individual before changing channel state', async () => {
    const { settings, manager, members, repository } = setup();
    manager.countBy.mockResolvedValueOnce(1);

    await expect(settings.save(auth, input)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    members.getWorkspaceMemberStates.mockResolvedValueOnce(new Map());
    await expect(settings.save(auth, input)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('propagates assignment write failure to the transaction boundary', async () => {
    const { settings, manager, transaction } = setup();
    manager.insert
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('write failed'));

    await expect(settings.save(auth, input)).rejects.toThrow('write failed');
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('requires SECURITY even for an individually eligible actor', async () => {
    const { settings, authorization, permissionCheck, query, transaction } =
      setup();
    permissionCheck.mockResolvedValue(false);

    await expect(settings.list(auth)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(transaction).not.toHaveBeenCalled();
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: channelId }]);
    await expect(
      authorization.resolveConfiguredChannelIds(auth),
    ).resolves.toEqual([channelId]);
  });

  it('rejects tenant input, duplicate assignments and invalid revisions', () => {
    expect(
      createCommunicationChannelSchema.safeParse({ ...input, workspaceId })
        .success,
    ).toBe(false);
    expect(
      createCommunicationChannelSchema.safeParse({
        ...input,
        teamIds: [teamIds[0], teamIds[0]],
      }).success,
    ).toBe(false);
    expect(
      updateCommunicationChannelSchema.safeParse({
        ...input,
        revision: 'broken',
      }).success,
    ).toBe(false);
    expect(
      updateCommunicationChannelSchema.safeParse({
        ...input,
        revision: '9223372036854775808',
      }).success,
    ).toBe(false);
  });
});

describe('CC-01 configured eligibility', () => {
  it('uses current SQL authority on each read, including active channels and active team memberships', async () => {
    const {
      settings,
      authorization,
      permissionCheck,
      members,
      query,
      transaction,
    } = setup();

    await settings.list(auth);
    query.mockClear();
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: channelId }]);
    await expect(
      authorization.resolveConfiguredChannelIds(auth),
    ).resolves.toEqual([channelId]);
    await expect(
      authorization.resolveConfiguredChannelIds(auth),
    ).resolves.toEqual([]);

    expect(permissionCheck).toHaveBeenCalledTimes(1);
    expect(members.isCurrentWorkspaceMember).toHaveBeenCalledTimes(3);
    expect(transaction).toHaveBeenLastCalledWith(
      'REPEATABLE READ',
      expect.any(Function),
    );
    const [predicate, parameters] = query.mock.calls[1];

    expect(predicate).toContain('channel."workspaceId" = $1::uuid');
    expect(predicate).toContain('channel."isActive" = true');
    expect(predicate).toContain('grant_row."workspaceMemberId" = $2::uuid');
    expect(predicate).toContain('team."workspaceId" = grant_row."workspaceId"');
    expect(predicate).toContain('team."deletedAt" IS NULL');
    expect(predicate).toContain(
      'membership."workspaceId" = team."workspaceId"',
    );
    expect(predicate).toContain('membership."deletedAt" IS NULL');
    expect(predicate).toContain('membership."workspaceMemberId" = $2::uuid');
    expect(parameters).toEqual([workspaceId, workspaceMemberId]);
  });

  it('fails closed for a stale human identity, an application token or impersonation', async () => {
    const { authorization, members, query, transaction } = setup();
    await expect(
      authorization.resolveConfiguredChannelIds({
        ...auth,
        tokenType: JwtTokenTypeEnum.APPLICATION_ACCESS,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      authorization.resolveConfiguredChannelIds({
        ...auth,
        impersonationContext: { impersonatorUserWorkspaceId: userWorkspaceId },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
    members.isCurrentWorkspaceMember.mockResolvedValue(false);
    await expect(
      authorization.resolveConfiguredChannelIds(auth),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
