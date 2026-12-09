import { ForbiddenException } from '@nestjs/common';

import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { type RawAuthContext } from 'src/engine/core-modules/auth/types/raw-auth-context.type';

export type CommunicationChannelAuth = Pick<
  RawAuthContext,
  | 'tokenType'
  | 'workspace'
  | 'user'
  | 'userWorkspaceId'
  | 'workspaceMemberId'
  | 'workspaceMember'
  | 'application'
  | 'apiKey'
  | 'impersonationContext'
>;

export const requireCommunicationChannelActor = (
  auth: CommunicationChannelAuth,
) => {
  if (
    auth.tokenType !== JwtTokenTypeEnum.ACCESS ||
    !auth.workspace ||
    !auth.user ||
    !auth.userWorkspaceId ||
    !auth.workspaceMemberId ||
    auth.workspaceMember?.id !== auth.workspaceMemberId ||
    auth.workspaceMember.userId !== auth.user.id ||
    auth.application ||
    auth.apiKey ||
    auth.impersonationContext?.impersonatorUserWorkspaceId ||
    auth.impersonationContext?.impersonatedUserWorkspaceId
  ) {
    throw new ForbiddenException();
  }

  return {
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    userWorkspaceId: auth.userWorkspaceId,
    workspaceMemberId: auth.workspaceMemberId,
  };
};

export type CommunicationChannelActor = ReturnType<
  typeof requireCommunicationChannelActor
>;
