import { type QueryRunner } from 'typeorm';

import { CreateInconnectFieldHistoryFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797872400000-create-inconnect-field-history';
import { AddInconnectFieldHistoryChangeKindFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797872400001-add-inconnect-field-history-change-kind';

describe('Field history prepared migration', () => {
  it('adds the actual trigger operation before any history exists without inventing historic kinds', async () => {
    const query = jest.fn();
    const command = new AddInconnectFieldHistoryChangeKindFastInstanceCommand();
    await command.up({ query } as unknown as QueryRunner);
    const sql = query.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('ADD COLUMN "changeKind" text NOT NULL');
    expect(sql).toContain("CHECK (\"changeKind\" IN ('INSERT', 'UPDATE'))");
    expect(sql).toContain('"operationId", "changeKind"');
    expect(sql).toContain("(provenance->>'operationId')::uuid, TG_OP");
    expect(sql.indexOf('RAISE EXCEPTION')).toBeLessThan(
      sql.indexOf('ADD COLUMN'),
    );
  });
  it('uses a transaction-bound row trigger, composite scope, and unchanged-value suppression', async () => {
    const query = jest.fn();
    await new CreateInconnectFieldHistoryFastInstanceCommand().up({
      query,
    } as unknown as QueryRunner);
    const sql = query.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain('to_jsonb(OLD)');
    expect(sql).toContain('to_jsonb(NEW)');
    expect(sql).toContain(
      'IS NOT DISTINCT FROM current_row->field.column_name',
    );
    expect(sql).toContain('"core"."inconnectHistoryColumn"(f)');
    expect(sql).toContain(
      'REFERENCES "core"."fieldMetadata" (id, "objectMetadataId", "workspaceId")',
    );
    expect(sql).toContain(
      "provenance->>'workspaceId' IS DISTINCT FROM ws::text",
    );
    expect(sql).toContain("provenance->>'objectId' IS DISTINCT FROM obj::text");
    expect(sql).toContain('CHECK ("oldValue" IS DISTINCT FROM "newValue")');
    expect(sql).toContain('password|passwd|credential|secret|token');
    expect(sql).not.toContain('SECURITY DEFINER');
  });

  it('gates down before deleting retained configuration or history', async () => {
    const query = jest.fn();
    await new CreateInconnectFieldHistoryFastInstanceCommand().down({
      query,
    } as unknown as QueryRunner);
    const sql = query.mock.calls[0][0];
    expect(sql.indexOf('RAISE EXCEPTION')).toBeLessThan(
      sql.indexOf('DROP TABLE'),
    );
  });
});
