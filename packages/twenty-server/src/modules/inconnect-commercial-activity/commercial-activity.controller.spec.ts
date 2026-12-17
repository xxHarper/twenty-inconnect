import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { type Request } from 'express';

import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { encodeCommercialActivityCursor } from 'src/modules/inconnect-commercial-activity/commercial-activity-cursor';
import { CommercialActivityController } from 'src/modules/inconnect-commercial-activity/commercial-activity.controller';
import { type CommercialActivityService } from 'src/modules/inconnect-commercial-activity/commercial-activity.service';

const objectMetadataId = 'e8c76040-2e62-4371-8c60-111111111111';
const recordId = 'fdc86040-2e62-4371-8c60-222222222222';
const workspaceId = 'ee816040-2e62-4371-8c60-333333333333';
const userId = 'ae816040-2e62-4371-8c60-444444444444';
const workspaceMemberId = 'ae816040-2e62-4371-8c60-555555555555';
const identities = {
  workspace: { id: workspaceId },
  user: { id: userId },
  workspaceMember: { id: workspaceMemberId, userId },
  workspaceMemberId,
  userWorkspaceId: 'ae816040-2e62-4371-8c60-666666666666',
};
const human = { type: 'user', ...identities };
const request = {
  ...identities,
  tokenType: JwtTokenTypeEnum.ACCESS,
} as Request;

describe('Commercial Activity human authorization gate', () => {
  const assertRecordReadable = jest.fn();
  const summary = jest.fn();
  const history = jest.fn();
  const controller = new CommercialActivityController({
    assertRecordReadable,
    summary,
    history,
  } as unknown as CommercialActivityService);

  beforeEach(() => {
    jest.resetAllMocks();
    assertRecordReadable.mockImplementation(async () => {
      expect(getWorkspaceAuthContext()).toEqual(human);
    });
  });

  it('derives workspace from the authenticated request and authorizes the exact record', async () => {
    await controller.read(request, objectMetadataId.toUpperCase(), recordId);

    expect(assertRecordReadable).toHaveBeenCalledWith({
      request,
      authContext: human,
      objectMetadataId,
      recordId,
    });
    expect(summary).toHaveBeenCalledWith(
      {
        request,
        authContext: human,
        objectMetadataId,
        recordId,
      },
      undefined,
    );
    expect(assertRecordReadable.mock.invocationCallOrder[0]).toBeLessThan(
      summary.mock.invocationCallOrder[0],
    );
  });

  it('rejects malformed filters and cursors issued for another channel', async () => {
    const cursor = encodeCommercialActivityCursor({
      id: recordId,
      channel: 'voice',
      occurredAt: '2026-12-17T23:58:00.123456Z',
      communicationChannelId: objectMetadataId,
    });

    await expect(
      controller.read(
        request,
        objectMetadataId,
        recordId,
        'history',
        cursor,
        'bad',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.read(
        request,
        objectMetadataId,
        recordId,
        'history',
        cursor,
        workspaceId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(assertRecordReadable).not.toHaveBeenCalled();

    await controller.read(
      request,
      objectMetadataId,
      recordId,
      'history',
      cursor,
      objectMetadataId.toUpperCase(),
    );
    expect(history).toHaveBeenCalledWith(
      expect.objectContaining({
        authContext: human,
        objectMetadataId,
        recordId,
      }),
      expect.objectContaining({ communicationChannelId: objectMetadataId }),
      objectMetadataId,
    );
  });

  it.each([ForbiddenException, ServiceUnavailableException])(
    'prevents channel queries after a failed record read',
    async (Exception) => {
      assertRecordReadable.mockRejectedValue(new Exception());
      await expect(
        controller.read(request, objectMetadataId, recordId),
      ).rejects.toBeInstanceOf(Exception);
      expect(summary).not.toHaveBeenCalled();
      expect(history).not.toHaveBeenCalled();
    },
  );

  it('rejects application-restricted human tokens', async () => {
    const applicationRequest = {
      ...request,
      application: { id: objectMetadataId },
    } as Request;

    await expect(
      controller.read(applicationRequest, objectMetadataId, recordId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(assertRecordReadable).not.toHaveBeenCalled();
  });

  it('rejects a request without an authenticated human member', async () => {
    const unidentified = { ...request, workspaceMember: undefined } as Request;

    await expect(
      controller.read(unidentified, objectMetadataId, recordId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(assertRecordReadable).not.toHaveBeenCalled();
  });
});
