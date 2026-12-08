import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  additionalFolioContextKey,
  additionalFolioProof,
  verifyAdditionalFolioContext,
} from 'src/engine/core-modules/inconnect-commercial-process/additional-folio-context';
import {
  buildAdditionalFolioValues,
  hashCreationInput,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-input';

const id = (value: number) =>
  `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;

const auth = {
  workspace: { id: id(1) },
  userWorkspaceId: id(2),
  workspaceMemberId: id(3),
} as UserWorkspaceAuthContext;
const secret = 'test-secret';
const folioObjectId = id(4);
const origin = {
  leadObjectId: id(5),
  leadRecordId: id(6),
  processRevision: '11',
};
const context = {
  ...origin,
  proof: additionalFolioProof(secret, auth, folioObjectId, origin),
};
const fields = {
  numberFieldId: id(7),
  dateFieldId: id(8),
  relationFieldId: id(9),
};
const values = {
  [fields.numberFieldId]: 'ISO-000692',
  [fields.dateFieldId]: '2026-12-08',
  [id(10)]: 'extra field',
};

describe('CP-04 additional Folio origin', () => {
  it('accepts the exact signed identity and includes the context in RC-01 idempotency', () => {
    expect(
      verifyAdditionalFolioContext(secret, auth, folioObjectId, context),
    ).toEqual(origin);
    expect(
      hashCreationInput('1', {
        ...values,
        [additionalFolioContextKey]: context,
      }),
    ).not.toBe(hashCreationInput('1', values));
  });

  it('rejects substitution of the Lead, revision, workspace, actor or Folio object', () => {
    for (const modified of [
      { ...context, leadRecordId: id(11) },
      { ...context, leadObjectId: id(12) },
      { ...context, processRevision: '12' },
      { ...context, proof: '0'.repeat(64) },
    ]) {
      expect(() =>
        verifyAdditionalFolioContext(secret, auth, folioObjectId, modified),
      ).toThrow();
    }
    expect(() =>
      verifyAdditionalFolioContext(secret, auth, id(13), context),
    ).toThrow();
    expect(() =>
      verifyAdditionalFolioContext(
        secret,
        { ...auth, workspace: { ...auth.workspace, id: id(14) } },
        folioObjectId,
        context,
      ),
    ).toThrow();
    expect(() =>
      verifyAdditionalFolioContext(
        secret,
        { ...auth, workspaceMemberId: id(15) },
        folioObjectId,
        context,
      ),
    ).toThrow();
  });

  it('injects the server Lead and preserves the additional form fields', () => {
    expect(
      buildAdditionalFolioValues(values, fields, origin.leadRecordId),
    ).toEqual({ ...values, [fields.relationFieldId]: origin.leadRecordId });
    expect(() =>
      buildAdditionalFolioValues(
        { ...values, [fields.relationFieldId]: id(16) },
        fields,
        origin.leadRecordId,
      ),
    ).toThrow();
  });

  it.each([
    { ...values, [fields.numberFieldId]: ' ' },
    { ...values, [fields.dateFieldId]: '2026-02-29' },
    { ...values, [fields.dateFieldId]: null },
  ])('rejects missing or invalid commercial fields', (invalid) => {
    expect(() =>
      buildAdditionalFolioValues(invalid, fields, origin.leadRecordId),
    ).toThrow();
  });
});
