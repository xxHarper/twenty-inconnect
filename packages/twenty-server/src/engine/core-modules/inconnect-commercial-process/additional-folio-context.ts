import { createHmac, timingSafeEqual } from 'node:crypto';

import { isValidUuid } from 'twenty-shared/utils';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';

export const additionalFolioContextKey = '__cp04AdditionalFolio';

export type AdditionalFolioOrigin = {
  leadObjectId: string;
  leadRecordId: string;
  processRevision: string;
};

const contextSchema = z.strictObject({
  leadObjectId: z.string().refine(isValidUuid),
  leadRecordId: z.string().refine(isValidUuid),
  processRevision: z.string().regex(/^[1-9]\d{0,18}$/),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
});

export const additionalFolioUnavailable = () =>
  new UserInputError(
    'Additional Folio creation is unavailable for this Lead.',
    {
      subCode: 'INCONNECT_CREATION_ADDITIONAL_FOLIO_UNAVAILABLE',
    },
  );

export const additionalFolioProof = (
  secret: string,
  auth: UserWorkspaceAuthContext,
  folioObjectId: string,
  origin: AdditionalFolioOrigin,
) =>
  createHmac('sha256', secret)
    .update(
      JSON.stringify([
        'inconnect:cp04:additional-folio',
        auth.workspace.id,
        auth.userWorkspaceId,
        auth.workspaceMemberId,
        auth.application?.id,
        folioObjectId,
        origin.leadObjectId,
        origin.leadRecordId,
        origin.processRevision,
      ]),
    )
    .digest('hex');

export const verifyAdditionalFolioContext = (
  secret: string | undefined,
  auth: UserWorkspaceAuthContext,
  folioObjectId: string,
  raw: unknown,
) => {
  const parsed = contextSchema.safeParse(raw);
  if (!secret || !parsed.success) {
    throw additionalFolioUnavailable();
  }
  const { proof, ...origin } = parsed.data;
  const expected = additionalFolioProof(secret, auth, folioObjectId, origin);
  if (
    !timingSafeEqual(Buffer.from(proof, 'hex'), Buffer.from(expected, 'hex'))
  ) {
    throw additionalFolioUnavailable();
  }

  return origin;
};
