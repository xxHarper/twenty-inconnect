import { withWorkspaceWriteTransaction } from 'src/engine/twenty-orm/utils/with-workspace-write-transaction.util';

const makeRunner = () => ({
  isTransactionActive: false,
  startTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  release: jest.fn(),
});

describe('workspace write transaction', () => {
  it('runs the batch on one runner and commits before releasing it', async () => {
    const runner = makeRunner();
    const execute = jest.fn().mockResolvedValue('result');

    await expect(withWorkspaceWriteTransaction(runner, execute)).resolves.toBe(
      'result',
    );

    expect(execute).toHaveBeenCalledWith(runner);
    expect(runner.startTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      execute.mock.invocationCallOrder[0],
    );
    expect(runner.commitTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      runner.release.mock.invocationCallOrder[0],
    );
    expect(runner.rollbackTransaction).not.toHaveBeenCalled();
  });

  it('rolls back a partially executed batch and releases the runner', async () => {
    const runner = makeRunner();
    const execute = jest
      .fn()
      .mockRejectedValue(new Error('dependency validation failed'));
    runner.startTransaction.mockImplementation(() => {
      runner.isTransactionActive = true;
    });

    await expect(
      withWorkspaceWriteTransaction(runner, execute),
    ).rejects.toThrow('dependency validation failed');

    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(runner.rollbackTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      runner.release.mock.invocationCallOrder[0],
    );
  });
});
