import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { checkCommercialContact } from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-evidence';
import { CommercialProcessService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.service';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { FieldMetadataType } from 'twenty-shared/types';

jest.mock(
  'src/engine/core-modules/inconnect-commercial-process/commercial-contact-evidence',
  () => ({ checkCommercialContact: jest.fn() }),
);

const id = (value: number) =>
  `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const workspaceId = id(1);
const objectId = id(2);
const recordId = id(3);
const actorId = id(4);
const attemptId = id(5);
const descriptionId = id(6);
const businessId = id(7);
const stage = {
  id: id(8),
  name: 'stage',
  options: [
    { id: 'origin', value: 'ORIGIN' },
    { id: 'normal', value: 'NORMAL' },
    { id: 'completed', value: 'COMPLETED' },
    { id: 'discarded', value: 'DISCARDED' },
  ],
};
const phase = {
  id: id(9),
  name: 'phase',
  options: [
    { id: 'new', value: 'NEW' },
    { id: 'prior', value: 'PRIOR' },
  ],
};
const auth = {
  workspace: { id: workspaceId },
  workspaceMemberId: actorId,
} as UserWorkspaceAuthContext;
const runner = {} as WorkspaceQueryRunner;
const contactCheck = jest.mocked(checkCommercialContact);
const appliedAt = new Date('2026-12-04T14:00:00Z');

const prepare = (priorStage = 'ORIGIN') => {
  const create = jest
    .fn()
    .mockResolvedValue({ recordId: id(10), objectMetadataId: id(11) });
  const update = jest.fn().mockResolvedValue(undefined);
  const service = new CommercialProcessService(
    ...([
      { executeInWorkspaceContext: (work: () => unknown) => work() },
      {},
      { executeCreateOnlyForWriteReceiptWithQueryRunner: create },
      { executeWithQueryRunner: update },
      {},
      { get: jest.fn() },
    ] as unknown as ConstructorParameters<typeof CommercialProcessService>),
  );
  const getReceipt = jest
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ attemptId, appliedAt });
  const insertReceipt = jest.fn().mockResolvedValue(undefined);
  const methods = service as unknown as {
    inTransaction: (
      auth: UserWorkspaceAuthContext,
      fn: (runner: WorkspaceQueryRunner) => unknown,
    ) => unknown;
    load: () => Promise<unknown>;
    readRecord: () => Promise<unknown>;
    ledger: () => unknown;
    buildExtraFields: () => unknown;
    commonContext: () => unknown;
    recordQuery: () => unknown;
    idField: () => string;
  };
  const builder = {
    andWhere: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    updateEntity: jest.fn().mockReturnThis(),
    execute: insertReceipt,
    getOne: getReceipt,
  };
  jest
    .spyOn(methods, 'inTransaction')
    .mockImplementation((_auth, fn) => fn(runner));
  jest.spyOn(methods, 'load').mockResolvedValue({
    configuration: {
      revision: '1',
      definition: {
        completedOptionKey: 'id:completed',
        discardedOptionKey: 'id:discarded',
        leadFoliosFieldId: id(15),
        stageFieldId: stage.id,
      },
    },
    revisions: { rules: '2', dependencies: '3' },
    stage,
    phase,
    description: { id: descriptionId },
    business: { id: businessId },
    lead: { id: objectId, nameSingular: 'lead' },
    folio: { id: id(11) },
    number: { id: id(12), name: 'number' },
    date: { id: id(13), name: 'date' },
    relation: { id: id(14), name: 'lead' },
  });
  jest.spyOn(methods, 'readRecord').mockResolvedValue({
    record: { version: 'a'.repeat(32), stage: priorStage, phase: 'PRIOR' },
    canEdit: true,
  });
  jest.spyOn(methods, 'ledger').mockReturnValue(builder);
  jest.spyOn(methods, 'commonContext').mockReturnValue({ authContext: auth });
  jest.spyOn(methods, 'buildExtraFields').mockReturnValue({});

  const transition = (target: string, processRevision = '1') =>
    service.transition(auth, objectId, recordId, {
      attemptId,
      version: 'a'.repeat(32),
      processRevision,
      rulesRevision: '2',
      dependenciesRevision: '3',
      stageKey: `id:${target}`,
      phaseKey: 'id:new',
      folio:
        target === 'completed'
          ? { number: 'ISO-000001', date: '2026-12-04' }
          : null,
      extras:
        target === 'discarded'
          ? { [descriptionId]: 'Synthetic', [businessId]: 'TEST' }
          : {},
    });

  return {
    transition,
    create,
    update,
    insertReceipt,
    service,
    methods,
    builder,
  };
};

it.each([
  { priorStage: 'NORMAL', applyLatest: true, resets: true },
  { priorStage: 'COMPLETED', applyLatest: true, resets: false },
  { priorStage: 'NORMAL', applyLatest: false, resets: false },
])(
  'reentry preserves converted state and resets only a current nonconverted request ($priorStage, $applyLatest)',
  async ({ priorStage, applyLatest, resets }) => {
    const { service, methods, update, create, builder, insertReceipt } =
      prepare(priorStage);
    const type = {
      type: FieldMetadataType.SELECT,
      isActive: true,
      isSystem: false,
    };
    const definition = {
      stageFieldId: stage.id,
      phaseFieldId: phase.id,
      completedOptionKey: 'id:completed',
      discardedOptionKey: 'id:discarded',
    };
    jest.mocked(methods.load).mockResolvedValue({
      configuration: { definition },
      lead: { id: objectId },
      stage: { ...type, ...stage, defaultValue: "'ORIGIN'" },
      phase: { ...type, ...phase, defaultValue: "'NEW'" },
      dependency: {
        controllerFieldId: stage.id,
        dependentFieldId: phase.id,
        pairs: [
          { controllerOptionKey: 'id:origin', dependentOptionKey: 'id:new' },
        ],
      },
    });
    builder.getOne.mockReset().mockResolvedValue({ appliedAt });
    update.mockResolvedValue({ results: { id: recordId } });
    const currentRunner = {
      isTransactionActive: true,
      query: jest.fn().mockResolvedValue([{ id: attemptId }]),
    } as unknown as WorkspaceQueryRunner;
    await expect(
      service.applyLeadCaptureReentry({
        runner: currentRunner,
        auth: { ...auth, userWorkspaceId: id(17) },
        objectId,
        recordId,
        receiptId: attemptId,
        lease: 'lease',
        data: { counter: 2 },
        applyLatest,
      }),
    ).resolves.toEqual({ completed: priorStage === 'COMPLETED' });
    expect(update).toHaveBeenCalledWith(
      {
        id: recordId,
        data: resets
          ? { counter: 2, stage: 'ORIGIN', phase: 'NEW' }
          : { counter: 2 },
        selectedFields: { id: true },
      },
      expect.anything(),
      currentRunner,
    );
    expect(insertReceipt).toHaveBeenCalledTimes(resets ? 1 : 0);
    expect(create).not.toHaveBeenCalled();
  },
);

beforeEach(() => contactCheck.mockReset());

it.each(['normal', 'completed', 'discarded'])(
  'checks persisted contact evidence before writes when changing to %s',
  async (target) => {
    contactCheck.mockResolvedValue({
      state: 'required',
      thresholds: {
        longCallSeconds: 10,
        minimumLongCalls: 1,
        minimumShortCalls: 2,
      },
    });
    const { transition, create, update, insertReceipt } = prepare();
    await expect(transition(target)).rejects.toMatchObject({
      extensions: { subCode: 'INCONNECT_COMMERCIAL_CONTACT_REQUIRED' },
    });
    expect(contactCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        runner,
        workspaceId,
        recordId,
        currentStage: 'ORIGIN',
        lock: true,
      }),
    );
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(insertReceipt).not.toHaveBeenCalled();
  },
);

it('keeps the transaction available for a compatible phase change', async () => {
  const { transition, update, create } = prepare();
  await expect(transition('origin')).resolves.toMatchObject({
    folioCreated: false,
  });
  expect(contactCheck).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    runner,
  );
});

it('checks existing evidence before invoking the Folio and Lead writes', async () => {
  const { transition, create, update } = prepare();
  contactCheck.mockImplementation(async () => {
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    return { state: 'satisfied' };
  });
  await expect(transition('completed')).resolves.toMatchObject({
    folioCreated: true,
  });
  expect(create).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    runner,
  );
  expect(update).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    runner,
  );
});

it('keeps reactivation on the regular CP-04 path when the prior stage is outside CP-06', async () => {
  contactCheck.mockResolvedValue({ state: 'not-applicable' });
  const { transition, update } = prepare('DISCARDED');
  await expect(transition('normal')).resolves.toMatchObject({ attemptId });
  expect(contactCheck).toHaveBeenCalledWith(
    expect.objectContaining({ currentStage: 'DISCARDED' }),
  );
  expect(update).toHaveBeenCalledTimes(1);
});

it('rejects a stale publication revision before evaluating evidence or writing', async () => {
  const { transition, create, update, insertReceipt } = prepare();
  await expect(transition('completed', '9')).rejects.toThrow(
    'Reload before saving',
  );
  expect(contactCheck).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(insertReceipt).not.toHaveBeenCalled();
});

const prepareAdditionalFolio = () => {
  const { service, methods, create, update, insertReceipt } = prepare();
  const query = {
    objectRecordsPermissions: {
      [objectId]: { canReadObjectRecords: true, restrictedFields: {} },
    },
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue({ id: recordId }),
  };
  jest.spyOn(methods, 'recordQuery').mockReturnValue(query);
  jest.spyOn(methods, 'idField').mockReturnValue(id(16));
  const lockLead = (replay = false, processRevision = '1') =>
    service.lockAdditionalFolioLead(
      runner,
      auth,
      id(11),
      { leadObjectId: objectId, leadRecordId: recordId, processRevision },
      replay,
    );

  return { lockLead, query, create, update, insertReceipt };
};

it('locks only the authorized active Lead in the completed stage for a fresh Folio', async () => {
  const { lockLead, query, create, update, insertReceipt } =
    prepareAdditionalFolio();
  await expect(lockLead()).resolves.toEqual({
    numberFieldId: id(12),
    dateFieldId: id(13),
    relationFieldId: id(14),
  });
  expect(query.where).toHaveBeenCalledWith('commercial_record.id = :recordId', {
    recordId,
  });
  expect(query.andWhere).toHaveBeenCalledWith(
    '"commercial_record"."stage" = :stage',
    { stage: 'COMPLETED' },
  );
  expect(query.setLock).toHaveBeenCalledWith('pessimistic_read');
  expect(create).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(insertReceipt).not.toHaveBeenCalled();
});

it('rejects an inaccessible Lead or stale publication and checks access again on replay', async () => {
  const { lockLead, query } = prepareAdditionalFolio();
  await expect(lockLead(false, '2')).rejects.toThrow('unavailable');
  expect(query.getRawOne).not.toHaveBeenCalled();
  query.getRawOne.mockResolvedValueOnce(undefined);
  await expect(lockLead()).rejects.toThrow('unavailable');

  query.andWhere.mockClear();
  await expect(lockLead(true)).resolves.toBeDefined();
  expect(query.andWhere).not.toHaveBeenCalled();
  query.objectRecordsPermissions[objectId].canReadObjectRecords = false;
  await expect(lockLead(true)).rejects.toThrow('unavailable');
});
