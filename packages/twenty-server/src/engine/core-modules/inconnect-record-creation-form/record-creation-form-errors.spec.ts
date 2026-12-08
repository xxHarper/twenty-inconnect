import { msg } from '@lingui/core/macro';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import { reportRecordCreationError } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-errors';
import {
  TextFieldValidationException,
  TwentyORMException,
  TwentyORMExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';

describe('reportRecordCreationError', () => {
  it('preserves only the configured message from CP-01', () => {
    const violation = new TextFieldValidationException(
      'Use the configured format.',
    );
    expect(violation.code).toBe(TwentyORMExceptionCode.INVALID_INPUT);

    expect(() => reportRecordCreationError(violation)).toThrow(
      new UserInputError('A field did not meet its validation rule.', {
        subCode: 'INCONNECT_CREATION_FIELD_VALIDATION',
        userFriendlyMessage: violation.userFriendlyMessage,
      }),
    );

    try {
      reportRecordCreationError(violation);
    } catch (mapped) {
      expect(mapped).toMatchObject({
        extensions: {
          code: 'BAD_USER_INPUT',
          subCode: 'INCONNECT_CREATION_FIELD_VALIDATION',
          userFriendlyMessage: violation.userFriendlyMessage,
        },
      });
    }
  });

  it.each([
    [TwentyORMExceptionCode.INVALID_INPUT, 'INCONNECT_CREATION_VALUE_INVALID'],
    [
      TwentyORMExceptionCode.DUPLICATE_ENTRY_DETECTED,
      'INCONNECT_CREATION_DUPLICATE',
    ],
  ])('keeps %s details private', (code, subCode) => {
    expect.assertions(4);
    const failure = Object.assign(
      new TwentyORMException('Internal SQL or value detail', code, {
        userFriendlyMessage: msg`An unrelated message`,
      }),
      { conflictingRecordId: 'protected-record-id' },
    );

    try {
      reportRecordCreationError(failure);
    } catch (mapped) {
      expect(mapped).toBeInstanceOf(UserInputError);
      expect(mapped).toMatchObject({
        message: 'A field could not be saved.',
        extensions: { code: 'BAD_USER_INPUT', subCode },
      });
      expect((mapped as UserInputError).extensions).not.toHaveProperty(
        'userFriendlyMessage',
      );
      expect((mapped as UserInputError).extensions).not.toHaveProperty(
        'conflictingRecordId',
      );
    }
  });
});
