import { FieldMetadataType } from 'twenty-shared/types';

import { parseInconnectPhoneIdentity } from 'src/engine/utils/inconnect-phone-identity.util';

import { findLeadCaptureIdentityCandidates } from './lead-capture-identity';
import { decideLeadCaptureIdentity } from './lead-capture-mapping';

const identity = parseInconnectPhoneIdentity('+442079460018');

const input = {
  schema: 'workspace_a',
  table: '_prospect',
  unitField: { name: 'businessUnit' },
  phoneColumns: ['mobileCountry', 'mobileCallingCode', 'mobileNumber'],
  phoneIdentity: identity,
};

const email = {
  field: {
    id: 'email-field',
    name: 'contactEmail',
    label: 'Email',
    type: FieldMetadataType.EMAILS,
    options: null,
  },
  identity: 'customer+tag@example.com',
};

describe('Lead Capture exact identity lookup', () => {
  it('uses the real tuple and a metadata-derived, bounded private query', async () => {
    const runner = { query: jest.fn().mockResolvedValue([]) };
    await expect(
      findLeadCaptureIdentityCandidates({ ...input, runner }),
    ).resolves.toEqual([]);
    expect(runner.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM "workspace_a"."_prospect"'),
      ['GB', '+44', '2079460018'],
    );
    const [sql] = runner.query.mock.calls[0];
    expect(sql).toContain(
      'WHERE ("mobileCountry"=$1 AND "mobileCallingCode"=$2 AND "mobileNumber"=$3)',
    );
    expect(sql).toContain('LIMIT 2 FOR SHARE');
  });

  it('matches the configured primary email with exact normalized equality and keeps deleted rows in conflict detection', async () => {
    const rows = [
      { id: 'phone-record', live: true, unit: 'NORMAL', phoneMatches: true },
      { id: 'email-record', live: false, unit: 'NORMAL', phoneMatches: false },
    ];
    const runner = { query: jest.fn().mockResolvedValue(rows) };
    const result = await findLeadCaptureIdentityCandidates({
      ...input,
      runner,
      email,
    });
    expect(() => decideLeadCaptureIdentity(result, 'NORMAL')).toThrow(
      'AMBIGUOUS_IDENTITY',
    );
    const [sql, parameters] = runner.query.mock.calls[0];
    expect(sql).toContain(
      ' OR lower(btrim("contactEmailPrimaryEmail", $5) COLLATE "C")=$4',
    );
    expect(sql).not.toContain(email.identity);
    expect(parameters.slice(0, 4)).toEqual([
      'GB',
      '+44',
      '2079460018',
      email.identity,
    ]);
    expect(parameters[4]).toContain('\u00a0');
  });

  it('propagates SQL failure rather than treating it as no match', async () => {
    const error = new Error('connection failed');
    const runner = { query: jest.fn().mockRejectedValue(error) };
    await expect(
      findLeadCaptureIdentityCandidates({ ...input, runner, email }),
    ).rejects.toBe(error);
  });
});
