import { type QueryRunner } from 'typeorm';

type TransactionRunner = Pick<
  QueryRunner,
  | 'startTransaction'
  | 'commitTransaction'
  | 'rollbackTransaction'
  | 'isTransactionActive'
  | 'release'
>;

export const withWorkspaceWriteTransaction = async <
  Result,
  Runner extends TransactionRunner,
>(
  queryRunner: Runner,
  execute: (runner: NoInfer<Runner>) => Promise<Result>,
): Promise<Result> => {
  try {
    await queryRunner.startTransaction();
    const result = await execute(queryRunner);
    await queryRunner.commitTransaction();

    return result;
  } catch (error) {
    if (queryRunner.isTransactionActive) {
      await queryRunner.rollbackTransaction();
    }
    throw error;
  } finally {
    await queryRunner.release();
  }
};
