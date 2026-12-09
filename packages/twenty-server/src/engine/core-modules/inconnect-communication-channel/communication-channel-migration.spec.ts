import { type QueryRunner } from 'typeorm';

import { CreateInconnectCommunicationChannelsFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796752800000-create-inconnect-communication-channels';

describe('CC-01 Instance Command SQL', () => {
  it('creates only the three scoped tables with composite references and no seeds', async () => {
    const query = jest.fn().mockResolvedValue(undefined);

    await new CreateInconnectCommunicationChannelsFastInstanceCommand().up({
      query,
    } as unknown as QueryRunner);

    const sql = query.mock.calls.map(([statement]) => statement).join('\n');

    expect(sql.match(/CREATE TABLE /g)).toHaveLength(3);
    expect(sql).toContain('UNIQUE ("workspaceId", "normalizedName")');
    expect(sql).toContain('PRIMARY KEY ("channelId", "workspaceId", "teamId")');
    expect(sql).toContain(
      'PRIMARY KEY ("channelId", "workspaceId", "workspaceMemberId")',
    );
    expect(sql).toContain('FOREIGN KEY ("teamId", "workspaceId")');
    expect(
      sql.match(
        /REFERENCES "core"."inconnectCommunicationChannel" \("id", "workspaceId"\)/g,
      ),
    ).toHaveLength(2);
    expect(sql).not.toMatch(/\b(?:INSERT INTO|ALTER TABLE|UPDATE "core")\b/);
  });

  it('checks that the configuration is empty before dropping any table', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('populated'));

    await expect(
      new CreateInconnectCommunicationChannelsFastInstanceCommand().down({
        query,
      } as unknown as QueryRunner),
    ).rejects.toThrow('populated');

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('ACCESS EXCLUSIVE');
    expect(query.mock.calls[1][0]).toContain(
      'IF EXISTS (SELECT 1 FROM "core"."inconnectCommunicationChannel")',
    );
  });
});
