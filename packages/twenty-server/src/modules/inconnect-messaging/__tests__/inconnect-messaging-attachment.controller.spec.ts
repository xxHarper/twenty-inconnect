import { Readable, Writable } from 'node:stream';

import { type Request, type Response } from 'express';

import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';
import { InconnectMessagingAttachmentController } from 'src/modules/inconnect-messaging/controllers/inconnect-messaging-attachment.controller';
import { type InconnectMessagingAttachmentAccessService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-attachment-access.service';

const attachmentId = '21303030-1111-4111-8111-111111111111';

const request = {
  tokenType: JwtTokenTypeEnum.ACCESS,
  workspace: { id: 'workspace-id' },
  user: { id: 'user-id' },
  userWorkspaceId: 'user-workspace-id',
  workspaceMemberId: 'member-id',
  workspaceMember: { id: 'member-id', userId: 'user-id' },
} as unknown as Request;

const makeResponse = () =>
  Object.assign(
    new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    }),
    { setHeader: jest.fn() },
  );

describe('InconnectMessagingAttachmentController', () => {
  const getAuthorizedAttachment = jest.fn();
  const controller = new InconnectMessagingAttachmentController({
    getAuthorizedAttachment,
  } as unknown as InconnectMessagingAttachmentAccessService);

  beforeEach(() => jest.clearAllMocks());

  it('establishes the actual REST workspace context before streaming the checked attachment', async () => {
    getAuthorizedAttachment.mockImplementationOnce(({ authContext }) => {
      expect(getWorkspaceAuthContext()).toBe(authContext);
      expect(authContext.workspace).toEqual({ id: 'workspace-id' });
      return {
        stream: Readable.from([Buffer.from('fixture')]),
        mimeType: 'image/jpeg',
        filename: 'whatsapp-image',
      };
    });
    const response = makeResponse();

    await controller.getAttachment(
      attachmentId,
      request,
      response as unknown as Response,
    );

    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'image/jpeg',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'private, no-store',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      "inline; filename*=UTF-8''whatsapp-image.jpg",
    );
  });

  it('denies a request with a mismatched member before looking up the file', async () => {
    await expect(
      controller.getAttachment(
        attachmentId,
        { ...request, workspaceMemberId: 'other-member' },
        makeResponse() as unknown as Response,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(getAuthorizedAttachment).not.toHaveBeenCalled();
  });

  it('does not disclose an unavailable or inaccessible attachment', async () => {
    getAuthorizedAttachment.mockResolvedValueOnce(null);
    const response = makeResponse();

    await expect(
      controller.getAttachment(
        attachmentId,
        request,
        response as unknown as Response,
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(response.setHeader).not.toHaveBeenCalled();
  });
});
