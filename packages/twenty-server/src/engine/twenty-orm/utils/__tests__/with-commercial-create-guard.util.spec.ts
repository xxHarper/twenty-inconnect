import { FieldMetadataType } from 'twenty-shared/types';
import { type QueryRunner } from 'typeorm';

import { resolveCommercialInitialState } from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  validateCommercialCreateRows,
  withCommercialCreateGuard,
} from 'src/engine/twenty-orm/utils/with-commercial-create-guard.util';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const id = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const workspaceId = id(1);
const object = {
  id: id(2),
  workspaceId,
  isSystem: false,
  isRemote: false,
} as FlatObjectMetadata;
const table = {
  schema: getWorkspaceSchemaName(workspaceId),
  tableName: 'records',
};
const definition = {
  stageFieldId: id(3),
  phaseFieldId: id(4),
  completedOptionKey: 'id:completed',
  discardedOptionKey: 'id:discarded',
  discardDescriptionFieldId: id(5),
  discardBusinessFieldId: id(6),
  folioObjectId: id(7),
  folioNumberFieldId: id(8),
  folioDateFieldId: id(9),
  folioLeadFieldId: id(10),
  leadFoliosFieldId: id(11),
};
const field = {
  type: FieldMetadataType.SELECT as const,
  isSystem: false,
  isActive: true,
};
const fields = [
  {
    ...field,
    id: definition.stageFieldId,
    name: 'milestone',
    defaultValue: "'INITIAL'",
    options: [
      {
        id: 'initial',
        value: 'INITIAL',
        label: 'Renamed initial label',
        position: 0,
      },
      { id: 'advanced', value: 'ADVANCED', label: 'Advanced', position: 1 },
      { id: 'completed', value: 'COMPLETE', label: 'Complete', position: 2 },
      { id: 'discarded', value: 'DISCARDED', label: 'Discarded', position: 3 },
    ],
  },
  {
    ...field,
    id: definition.phaseFieldId,
    name: 'step',
    defaultValue: "'QUEUE'",
    options: [
      { value: 'QUEUE', label: 'Queue', position: 0 },
      { value: 'LATER', label: 'Later', position: 1 },
    ],
  },
];
const dependency = {
  controllerFieldId: definition.stageFieldId,
  dependentFieldId: definition.phaseFieldId,
  pairs: [
    { controllerOptionKey: 'id:initial', dependentOptionKey: 'value:QUEUE' },
    { controllerOptionKey: 'id:advanced', dependentOptionKey: 'value:LATER' },
  ],
};
const fieldsWith = (stageDefault: string, phaseDefault: string) => [
  { ...fields[0], defaultValue: stageDefault },
  { ...fields[1], defaultValue: phaseDefault },
];
const initial = {
  stage: { name: 'milestone', value: 'INITIAL' },
  phase: { name: 'step', value: 'QUEUE' },
};

describe('CI-01 initial state', () => {
  it('uses stable option identities and accepts defaults or the exact explicit pair', () => {
    expect(
      resolveCommercialInitialState(definition, fields, [dependency]),
    ).toEqual(initial);
    expect(() =>
      validateCommercialCreateRows(
        initial,
        [{}, { milestone: 'INITIAL', step: 'QUEUE' }],
        true,
      ),
    ).not.toThrow();
  });

  it.each([
    { milestone: 'ADVANCED', step: 'LATER' },
    { milestone: 'INITIAL', step: 'LATER' },
    { milestone: 'INITIAL' },
    { step: 'QUEUE' },
    { milestone: null, step: 'QUEUE' },
    { milestone: 'INITIAL', step: null },
    { milestone: '', step: 'QUEUE' },
  ])(
    'rejects a mixed insert when one input has an invalid pair (%j)',
    (invalid) => {
      expect(() =>
        validateCommercialCreateRows(initial, [{}, invalid], true),
      ).toThrow(
        'Commercial creation requires the configured initial stage and phase',
      );
    },
  );

  it('fails closed for inconsistent defaults, dependency identity and contact origin', () => {
    expect(
      resolveCommercialInitialState(
        definition,
        fieldsWith("'COMPLETE'", "'QUEUE'"),
        [dependency],
      ),
    ).toBeNull();
    expect(
      resolveCommercialInitialState(
        definition,
        fieldsWith("'INITIAL'", "'LATER'"),
        [dependency],
      ),
    ).toBeNull();
    expect(
      resolveCommercialInitialState(definition, fields, [
        dependency,
        dependency,
      ]),
    ).toBeNull();
    expect(
      resolveCommercialInitialState(
        {
          ...definition,
          contactRequirements: {
            enabled: true,
            originStageOptionKey: 'id:initial',
          } as NonNullable<
            Parameters<
              typeof resolveCommercialInitialState
            >[0]['contactRequirements']
          >,
        },
        fieldsWith("'ADVANCED'", "'LATER'"),
        [dependency],
      ),
    ).toBeNull();
  });
});

const buildRunner = (
  hasTransaction: boolean,
  publication: unknown,
  isolation = 'read committed',
) => {
  const runner = {
    isTransactionActive: hasTransaction,
    startTransaction: jest.fn(async () => {
      runner.isTransactionActive = true;
    }),
    commitTransaction: jest.fn(async () => {
      runner.isTransactionActive = false;
    }),
    rollbackTransaction: jest.fn(async () => {
      runner.isTransactionActive = false;
    }),
    query: jest.fn(async (sql: string, _parameters?: unknown[]) => {
      if (sql.includes('JOIN "core"."inconnectCommercialProcess"')) {
        return [
          { isolation, definition: publication, dependencies: [dependency] },
        ];
      }
      if (sql.includes('FROM "core"."fieldMetadata"')) {
        return fields;
      }
      return [];
    }),
  };
  const run = (
    write: Parameters<typeof withCommercialCreateGuard>[0]['write'],
  ) =>
    withCommercialCreateGuard({
      runner: runner as unknown as QueryRunner,
      workspaceId,
      object,
      table,
      write,
    });

  return { runner, run };
};

describe('CI-01 transaction boundary', () => {
  it('rejects a snapshot that can predate publication even if it sees no process', async () => {
    const { run } = buildRunner(true, null, 'repeatable read');
    const write = jest.fn();
    await expect(run(write)).rejects.toThrow('no valid initial state');
    expect(write).not.toHaveBeenCalled();
  });

  it('locks before reading live configuration and leaves an unpublished object untouched', async () => {
    const { runner, run } = buildRunner(false, null);
    const write = jest.fn(async () => 'done');
    await expect(run(write)).resolves.toBe('done');
    expect(runner.query.mock.calls[0][0]).toContain('IN ROW EXCLUSIVE MODE');
    expect(runner.query.mock.calls[1][1]).toEqual([workspaceId, object.id]);
    expect(write).toHaveBeenCalledWith(null);
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
  });

  it('does not reach the insert for corrupt published configuration', async () => {
    const { runner, run } = buildRunner(false, {
      ...definition,
      stageFieldId: '',
    });
    const write = jest.fn();
    await expect(run(write)).rejects.toThrow('no valid initial state');
    expect(write).not.toHaveBeenCalled();
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
  });

  it('rolls back the INSERT inside the caller transaction if RETURNING disagrees with metadata', async () => {
    const { runner, run } = buildRunner(true, definition);
    await expect(
      run(async (state) => {
        expect(state).toEqual(initial);
        validateCommercialCreateRows(
          initial,
          [{ milestone: 'ADVANCED', step: 'LATER' }],
          false,
        );
      }),
    ).rejects.toThrow('requires the configured initial stage and phase');
    expect(runner.query).toHaveBeenCalledWith(
      'ROLLBACK TO SAVEPOINT inconnect_commercial_create',
    );
    expect(runner.isTransactionActive).toBe(true);
    expect(runner.rollbackTransaction).not.toHaveBeenCalled();
    expect(runner.commitTransaction).not.toHaveBeenCalled();
  });

  it('rejects crossed workspace metadata before acquiring a lock', async () => {
    const { runner } = buildRunner(true, definition);
    const write = jest.fn();
    await expect(
      withCommercialCreateGuard({
        runner: runner as unknown as QueryRunner,
        workspaceId: id(12),
        object,
        table,
        write,
      }),
    ).rejects.toThrow('no valid initial state');
    expect(runner.query).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
