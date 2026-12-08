import { workspaceQueryRunnerGraphqlApiExceptionHandler } from 'src/engine/api/graphql/workspace-query-runner/utils/workspace-query-runner-graphql-api-exception-handler.util';
import {
  BaseGraphQLError,
  ConflictError,
  ForbiddenError,
  UserInputError,
} from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { InconnectRecordAccessException } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.exception';
import {
  TextFieldValidationException,
  TwentyORMException,
  TwentyORMExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';

export const reportRecordCreationError = (error: unknown): never => {
  if (
    error instanceof ForbiddenError ||
    error instanceof ConflictError ||
    (error instanceof UserInputError &&
      typeof error.extensions.subCode === 'string' &&
      error.extensions.subCode.startsWith('INCONNECT_CREATION_'))
  ) {
    throw error;
  }

  if (
    error instanceof InconnectRecordAccessException ||
    (error instanceof TwentyORMException &&
      error.code === TwentyORMExceptionCode.RLS_VALIDATION_FAILED)
  ) {
    throw new ForbiddenError(
      'The requested record or owner is not available to you.',
    );
  }

  if (error instanceof TextFieldValidationException) {
    throw new UserInputError('A field did not meet its validation rule.', {
      subCode: 'INCONNECT_CREATION_FIELD_VALIDATION',
      userFriendlyMessage: error.userFriendlyMessage,
    });
  }

  if (error instanceof TwentyORMException) {
    const code =
      error.code === TwentyORMExceptionCode.DUPLICATE_ENTRY_DETECTED
        ? 'INCONNECT_CREATION_DUPLICATE'
        : error.message === 'The selected field values are incompatible'
          ? 'INCONNECT_CREATION_INCOMPATIBLE_VALUES'
          : error.message === 'A required field is missing'
            ? 'INCONNECT_CREATION_REQUIRED_VALUE'
            : [
                  TwentyORMExceptionCode.CONNECT_NOT_ALLOWED,
                  TwentyORMExceptionCode.CONNECT_RECORD_NOT_FOUND,
                ].includes(error.code)
              ? 'INCONNECT_CREATION_RELATION_UNAVAILABLE'
              : error.code === TwentyORMExceptionCode.INVALID_INPUT
                ? 'INCONNECT_CREATION_VALUE_INVALID'
                : undefined;

    if (code) {
      throw new UserInputError('A field could not be saved.', {
        subCode: code,
      });
    }
  }

  try {
    workspaceQueryRunnerGraphqlApiExceptionHandler(error as Error);
  } catch (mapped) {
    // The standard mapping can include a conflicting record ID, a database
    // value or a protected field name. RC-01 exposes only the safe category.
    if (mapped instanceof BaseGraphQLError) {
      if (
        mapped.extensions.code === 'FORBIDDEN' ||
        mapped.extensions.code === 'UNAUTHENTICATED'
      ) {
        throw new ForbiddenError(
          'The requested record or owner is not available to you.',
        );
      }
      if (
        mapped.extensions.code === 'BAD_USER_INPUT' ||
        mapped.extensions.code === 'CONFLICT'
      ) {
        throw new UserInputError('A field could not be saved.', {
          subCode: 'INCONNECT_CREATION_VALUE_INVALID',
        });
      }
    }
    throw mapped;
  }

  throw error;
};
