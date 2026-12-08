import { FieldInputEventContext } from '@/object-record/record-field/ui/contexts/FieldInputEventContext';
import { useEmailsField } from '@/object-record/record-field/ui/meta-types/hooks/useEmailsField';
import { EmailsFieldMenuItem } from '@/object-record/record-field/ui/meta-types/input/components/EmailsFieldMenuItem';
import { MULTI_ITEM_FIELD_INPUT_DROPDOWN_ID_PREFIX } from '@/object-record/record-field/ui/meta-types/input/constants/MultiItemFieldInputDropdownClickOutsideId';
import { recordFieldInputIsFieldInErrorComponentState } from '@/object-record/record-field/ui/states/recordFieldInputIsFieldInErrorComponentState';
import { type FieldEmailsValue } from '@/object-record/record-field/ui/types/FieldMetadata';
import { emailsFieldValueSchema } from '@/object-record/record-field/ui/validation-schemas/emailsFieldValueSchema';
import { useSetAtomComponentState } from '@/ui/utilities/state/jotai/hooks/useSetAtomComponentState';
import { useLingui } from '@lingui/react/macro';
import { type Ref, useCallback, useContext, useMemo } from 'react';
import { MULTI_ITEM_FIELD_DEFAULT_MAX_VALUES } from 'twenty-shared/constants';
import { emailSchema, isDefined } from 'twenty-shared/utils';
import { FieldMetadataType } from '~/generated-metadata/graphql';
import { useCopyToClipboard } from '~/hooks/useCopyToClipboard';
import { MultiItemFieldInput } from './MultiItemFieldInput';

export const EmailsFieldInput = () => {
  const { fieldDefinition, setDraftValue, draftValue } = useEmailsField();
  const setFieldError = useSetAtomComponentState(
    recordFieldInputIsFieldInErrorComponentState,
  );

  return (
    <EmailsValueEditor
      fieldName={fieldDefinition.metadata.fieldName}
      draftValue={draftValue}
      setDraftValue={setDraftValue}
      maxNumberOfValues={fieldDefinition.metadata.settings?.maxNumberOfValues}
      onError={(hasError, count) => setFieldError(hasError && count === 0)}
    />
  );
};

type EmailsValueEditorProps = {
  fieldName: string;
  draftValue?: FieldEmailsValue | null;
  setDraftValue: (value: FieldEmailsValue) => void;
  maxNumberOfValues?: number;

  onError?: (hasError: boolean, count: number) => void;
  confirmPendingInputRef?: Ref<() => boolean>;
  label?: string;
};

export const EmailsValueEditor = ({
  fieldName,
  draftValue,
  setDraftValue,
  maxNumberOfValues = MULTI_ITEM_FIELD_DEFAULT_MAX_VALUES,

  onError,
  confirmPendingInputRef,
  label,
}: EmailsValueEditorProps) => {
  const { copyToClipboard } = useCopyToClipboard();
  const { t } = useLingui();
  const { onEscape, onClickOutside, onEnter, onSubmit } = useContext(
    FieldInputEventContext,
  );

  const emails = useMemo<string[]>(
    () =>
      [
        draftValue?.primaryEmail ? draftValue?.primaryEmail : null,
        ...(draftValue?.additionalEmails ?? []),
      ].filter(isDefined),
    [draftValue?.primaryEmail, draftValue?.additionalEmails],
  );

  const parseStringArrayToEmailsValue = (emails: string[]) => {
    const [nextPrimaryEmail, ...nextAdditionalEmails] = emails;

    const nextValue: FieldEmailsValue = {
      primaryEmail: nextPrimaryEmail ?? '',
      additionalEmails: nextAdditionalEmails,
    };

    const parseResponse = emailsFieldValueSchema.safeParse(nextValue);

    if (parseResponse.success) {
      return parseResponse.data;
    }
  };

  const handleChange = (updatedEmails: string[]) => {
    const nextValue = parseStringArrayToEmailsValue(updatedEmails);

    if (!isDefined(nextValue)) {
      return false;
    }

    setDraftValue(nextValue);
  };

  const validateInput = useCallback(
    (input: string) => ({
      isValid: emailSchema.safeParse(input).success,
      errorMessage: '',
    }),
    [],
  );

  const getShowPrimaryIcon = (index: number) =>
    index === 0 && emails.length > 1;
  const getShowSetAsPrimaryButton = (index: number) => index > 0;

  const handleCopy = (email: string) => {
    copyToClipboard(email, t`Email copied to clipboard`);
  };

  const handleClickOutside = (
    updatedEmails: string[],
    event: MouseEvent | TouchEvent,
  ) => {
    onClickOutside?.({
      newValue: parseStringArrayToEmailsValue(updatedEmails),
      event,
    });
  };

  const handleEscape = (updatedEmails: string[]) => {
    onEscape?.({ newValue: parseStringArrayToEmailsValue(updatedEmails) });
  };

  const handleEnter = (updatedEmails: string[]) => {
    onEnter?.({ newValue: parseStringArrayToEmailsValue(updatedEmails) });
  };

  const handleSubmit = (updatedEmails: string[]) => {
    onSubmit?.({
      newValue: parseStringArrayToEmailsValue(updatedEmails),
      skipClose: true,
    });
  };

  return (
    <MultiItemFieldInput
      confirmPendingInputRef={confirmPendingInputRef}
      label={label}
      items={emails}
      onChange={handleChange}
      onEnter={handleEnter}
      onSubmit={handleSubmit}
      onEscape={handleEscape}
      onClickOutside={handleClickOutside}
      placeholder={t`Email`}
      fieldMetadataType={FieldMetadataType.EMAILS}
      validateInput={validateInput}
      renderItem={({
        value: email,
        index,
        handleEdit,
        handleSetPrimary,
        handleDelete,
      }) => (
        <EmailsFieldMenuItem
          key={index}
          dropdownId={`${MULTI_ITEM_FIELD_INPUT_DROPDOWN_ID_PREFIX}-${fieldName}-${index}`}
          isDropdownInModal={isDefined(confirmPendingInputRef)}
          showPrimaryIcon={getShowPrimaryIcon(index)}
          showSetAsPrimaryButton={getShowSetAsPrimaryButton(index)}
          showCopyButton={true}
          email={email}
          onEdit={handleEdit}
          onSetAsPrimary={handleSetPrimary}
          onDelete={handleDelete}
          onCopy={handleCopy}
        />
      )}
      onError={(hasError, values) => onError?.(hasError, values.length)}
      maxItemCount={maxNumberOfValues}
    />
  );
};
