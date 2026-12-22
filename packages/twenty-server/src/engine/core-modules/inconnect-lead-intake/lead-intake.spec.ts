import {
  appendLeadIntakeEvent,
  isLatestLeadIntake,
  nextLeadReentryCount,
  type LeadIntakeEventIdentity,
} from './lead-intake-event';
import {
  resolveLeadIdentity,
  type LeadIdentityConfiguration,
} from './lead-identity-store';
import { parseInconnectPhoneIdentity } from 'src/engine/utils/inconnect-phone-identity.util';
import { CreateInconnectLeadIntakeFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797958800000-create-inconnect-lead-intake';
import { CaptureInconnectContactFieldHistoryFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797958800001-capture-inconnect-contact-field-history';
import { type QueryRunner } from 'typeorm';

const config: LeadIdentityConfiguration = {
  workspaceId: 'workspace',
  objectMetadataId: 'object',
  phoneFieldId: 'phone',
  emailFieldId: 'email',
  schemaName: 'workspace_test',
  tableName: '_lead',
  phoneName: 'phone',
  emailName: 'email',
  dateFieldId: 'date',
  typeFieldId: 'type',
  countFieldId: 'count',
  newOptionKey: 'value:NEW',
};
const phone = parseInconnectPhoneIdentity('+525512345678');
const event: LeadIntakeEventIdentity = {
  source: 'META',
  id: '00000000-0000-4000-8000-000000000001',
  occurredAt: '2026-12-20T04:00:00.000001Z',
  receivedAt: '2026-12-21T02:00:00.000001Z',
  timestampSource: 'SUBMITTED_AT',
};
const scope = {
  workspaceId: 'workspace',
  objectMetadataId: 'object',
  recordId: 'lead',
};

describe('common Lead intake', () => {
  it('initializes a legacy null counter only at the first admitted LIR reentry', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ hasHistory: false }])
      .mockResolvedValueOnce([{ hasHistory: true }])
      .mockResolvedValueOnce([]);
    await expect(nextLeadReentryCount({ query }, scope, null)).resolves.toBe(1);
    await expect(nextLeadReentryCount({ query }, scope, '4')).resolves.toBe(5);
    await expect(
      nextLeadReentryCount({ query }, scope, null),
    ).resolves.toBeNull();
    await expect(
      nextLeadReentryCount({ query }, scope, '-1'),
    ).resolves.toBeNull();
    await expect(nextLeadReentryCount({ query }, scope, null)).rejects.toThrow(
      'COUNTER_UNAVAILABLE',
    );
  });

  it.each([
    { rows: [], state: 'NO_MATCH' },
    { rows: [{ recordId: 'lead', active: false }], state: 'HISTORICAL' },
    {
      rows: [
        { recordId: 'lead', active: true },
        { recordId: 'lead', active: false },
      ],
      state: 'UNIQUE',
    },
    {
      rows: [
        { recordId: 'lead', active: true },
        { recordId: 'other', active: false },
      ],
      state: 'CONFLICT',
    },
    {
      rows: [
        { recordId: 'lead', active: true },
        { recordId: 'other', active: true },
      ],
      state: 'CONFLICT',
    },
  ])('classifies occupied identity as $state', async ({ rows, state }) => {
    const query = jest.fn().mockResolvedValue(rows);
    await expect(
      resolveLeadIdentity({ query }, config, phone, 'a@example.com'),
    ).resolves.toMatchObject({ state });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('"workspaceId"=$1 AND "objectMetadataId"=$2'),
      ['workspace', 'object', '+525512345678', 'a@example.com'],
    );
  });
  it('uses durable timestamp precision and a deterministic tie break, rejecting an incomplete result', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ latest: false }])
      .mockResolvedValueOnce([]);
    await expect(
      isLatestLeadIntake(
        { query },
        scope,
        event,
        '2026-12-21T01:00:00.000002Z',
      ),
    ).resolves.toBe(false);
    expect(query.mock.calls[0][0]).toContain(
      '"occurredAt" DESC, "receivedAt" DESC, source DESC, "eventId" DESC',
    );
    expect(query.mock.calls[0][1][3]).toBe(event.occurredAt);
    await expect(
      isLatestLeadIntake({ query }, scope, event, null),
    ).rejects.toThrow('CHRONOLOGY_UNAVAILABLE');
  });
  it('persists a legitimate late reentry with its original order and no profile application', async () => {
    const query = jest.fn().mockResolvedValue([]);
    await appendLeadIntakeEvent(
      { query },
      {
        ...scope,
        event,
        classification: 'REENTRY',
        profileApplied: false,
        attribution: { campaign: 'old' },
        completedAtIntake: true,
      },
    );
    expect(query.mock.calls[0][1]).toEqual([
      'workspace',
      'object',
      'lead',
      'META',
      event.id,
      event.occurredAt,
      event.receivedAt,
      'SUBMITTED_AT',
      'REENTRY',
      false,
      { campaign: 'old' },
      true,
      false,
      'AVAILABLE',
    ]);
  });
  it('prepares physical reservation, immutability and snapshot DDL with guarded reversal', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const runner = { query } as unknown as QueryRunner;
    const fast = new CreateInconnectLeadIntakeFastInstanceCommand();
    await fast.up(runner);
    const ddl = query.mock.calls[0][0];
    expect(ddl).toContain(
      'PRIMARY KEY ("workspaceId","objectMetadataId",kind,identity)',
    );
    expect(ddl).toContain('WHERE existing."recordId"=excluded."recordId"');
    expect(ddl).toContain('FOR SHARE');
    expect(ddl).toContain('inconnectCaptureFolioAttribution');
    await fast.down(runner);
    expect(query.mock.calls[1][0]).toContain('Lead intake history exists');
    const history =
      new CaptureInconnectContactFieldHistoryFastInstanceCommand();
    await history.up(runner);
    expect(query.mock.calls[2][0]).toContain('PrimaryPhoneCountryCode');
    expect(query.mock.calls[3][0]).toContain('PrimaryEmail');
    expect(query.mock.calls[4][0]).toContain(
      'Field history requires authorized write provenance',
    );
  });
});
