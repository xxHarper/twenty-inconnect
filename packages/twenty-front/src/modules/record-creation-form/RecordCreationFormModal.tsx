import { PreComputedChipGeneratorsProvider } from '@/object-metadata/components/PreComputedChipGeneratorsProvider';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import {
  collectCreationValues,
  getCreationFieldState,
} from '@/record-creation-form/creationFormFields';
import { RecordCreationField } from '@/record-creation-form/RecordCreationField';
import {
  type ActiveCreationForm,
  type AdditionalFolioForm,
  type CreationValues,
  additionalFolioContextKey,
  submitCreationFormMutation,
} from '@/record-creation-form/recordCreationFormApi';
import { InputHint } from '@/ui/input/components/InputHint';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useRef, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/input';
import {
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from 'twenty-ui/surfaces';
import { H2Title } from 'twenty-ui/typography';
import { useIsMobile } from 'twenty-ui/utilities';
import { v4 } from 'uuid';
import { FieldMetadataType } from '~/generated-metadata/graphql';

const StyledFields = styled.fieldset`
  border: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin: 0;
  min-width: 0;
  padding: 0;
`;

type RecordCreationFormModalProps = {
  object: EnrichedObjectMetadataItem;
  form: ActiveCreationForm;
  initialValues: CreationValues;
  additionalFolio?: AdditionalFolioForm;
  onClose: (recordId: string | null) => void;
};

export const RecordCreationFormModal = ({
  object,
  form,
  initialValues,
  additionalFolio,
  onClose,
}: RecordCreationFormModalProps) => {
  const { t } = useLingui();
  const isMobile = useIsMobile();
  const [submit] = useMutation(submitCreationFormMutation);
  const [values, setValues] = useState(initialValues);
  const latestValues = useRef(initialValues);
  const pendingInputConfirmers = useRef(new Map<string, () => boolean>());
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [message, setMessage] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState<{
    attemptId: string;
    values: CreationValues;
  }>();
  const sending = useRef(false);
  const [attemptId] = useState(() => v4());

  const fields = form.fieldIds
    .map((id) => object.fields.find((field) => field.id === id))
    .filter(isDefined);
  const readable = object.readableFields;
  const getVisibleFields = (draft: CreationValues) =>
    fields
      .map((field) => ({
        field,
        ...getCreationFieldState(field, form, readable, draft),
      }))
      .filter(({ visible }) => visible);
  const lockedFieldId = additionalFolio?.relationFieldId;
  const visibleFields = getVisibleFields(values);
  const modelChanged = fields.length !== form.fieldIds.length;
  const title = t`New ${object.labelSingular}`;

  const handleSubmit = async () => {
    if (sending.current || modelChanged) {
      return;
    }

    if (!retry) {
      for (const { field } of getVisibleFields(latestValues.current)) {
        if (pendingInputConfirmers.current.get(field.id)?.() === false) {
          setMessage(t`Enter a valid value for ${field.label}.`);
          return;
        }
      }

      for (const { field, required, options, value } of getVisibleFields(
        latestValues.current,
      )) {
        const omittedWithDefault =
          !Object.hasOwn(latestValues.current, field.id) &&
          form.defaultFieldIds.includes(field.id);
        if (
          fieldErrors[field.id] ||
          (required &&
            !omittedWithDefault &&
            (value === null ||
              value === undefined ||
              (typeof value === 'string' && !value.trim()))) ||
          (field.type === FieldMetadataType.SELECT &&
            typeof value === 'string' &&
            value !== '' &&
            !options.some((option) => option.value === value))
        ) {
          setMessage(
            t`Complete the required fields and select values allowed by the form.`,
          );
          return;
        }
      }
    }

    const payload = retry ?? {
      attemptId,
      values: collectCreationValues(
        fields.filter(({ id }) => id !== lockedFieldId),
        readable,
        form,
        latestValues.current,
      ),
    };
    if (additionalFolio && !retry) {
      payload.values[additionalFolioContextKey] = additionalFolio.context;
    }
    sending.current = true;
    setSaving(true);
    setMessage(undefined);
    try {
      const result = await submit({
        variables: { objectId: object.id, revision: form.revision, ...payload },
      });
      const id = result.data?.submitInconnectRecordCreationForm.recordId;
      if (!id) {
        throw new Error('Missing creation receipt');
      }
      onClose(id);
    } catch (error) {
      const code =
        CombinedGraphQLErrors.is(error) && error.errors.length === 1
          ? error.errors[0].extensions
          : undefined;
      const subCode = code?.subCode;
      if (
        subCode === 'INCONNECT_CREATION_FORM_STALE' ||
        subCode === 'INCONNECT_CREATION_FORM_INVALID'
      ) {
        setMessage(
          t`The creation form changed. Close it and reload before creating the record.`,
        );
      } else if (
        subCode === 'INCONNECT_CREATION_ADDITIONAL_FOLIO_UNAVAILABLE'
      ) {
        setMessage(
          t`This Lead is unavailable for additional Folio creation. Close the form and refresh the record.`,
        );
      } else if (subCode === 'INCONNECT_CREATION_RELATION_UNAVAILABLE') {
        setMessage(
          t`The selected record is unavailable. Choose another record.`,
        );
      } else if (subCode === 'INCONNECT_CREATION_DUPLICATE') {
        setMessage(
          t`A unique value is already in use. Enter a different value.`,
        );
      } else if (subCode === 'INCONNECT_CREATION_INCOMPATIBLE_VALUES') {
        setMessage(t`The selected field values cannot be used together.`);
      } else if (subCode === 'INCONNECT_CREATION_REQUIRED_VALUE') {
        setMessage(t`A required field is missing.`);
      } else if (
        subCode === 'INCONNECT_CREATION_FIELD_VALIDATION' &&
        code?.code === 'BAD_USER_INPUT' &&
        typeof code.userFriendlyMessage === 'string' &&
        code.userFriendlyMessage.trim() !== ''
      ) {
        setMessage(code.userFriendlyMessage);
      } else if (
        subCode === 'INCONNECT_CREATION_VALUE_INVALID' ||
        subCode === 'INCONNECT_CREATION_FIELD_VALIDATION'
      ) {
        setMessage(
          t`A value has an invalid format or is outside the allowed range.`,
        );
      } else if (
        code?.code === 'FORBIDDEN' ||
        code?.code === 'UNAUTHENTICATED'
      ) {
        setMessage(
          t`You do not have permission to complete this creation form.`,
        );
      } else if (code?.code === 'BAD_USER_INPUT' || code?.code === 'CONFLICT') {
        setMessage(
          t`The record was rejected. Check the format, required fields, allowed options, and unique values.`,
        );
      } else {
        // A transport failure can occur after commit. Only replay the same input.
        setRetry(payload);
        setMessage(
          t`The server did not confirm the result. Retry to confirm this same submission.`,
        );
      }
    } finally {
      sending.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      ariaLabel={title}
      autoHeight
      size="medium"
      padding="none"
      isMobile={isMobile}
    >
      <ModalHeader>
        <H2Title title={title} />
      </ModalHeader>
      <ModalContent gap={3}>
        <PreComputedChipGeneratorsProvider>
          <StyledFields disabled={saving || !!retry}>
            {visibleFields.map(({ field, required, options, value }) => (
              <RecordCreationField
                key={field.id}
                field={field}
                required={required}
                options={options}
                value={value}
                ownerIds={
                  field.id === form.ownerFieldId ? form.ownerIds : undefined
                }
                disabled={saving || !!retry || field.id === lockedFieldId}
                onChange={(next) => {
                  if (field.id === lockedFieldId) {
                    return;
                  }
                  // Editor confirmation and payload construction run in the same event.
                  latestValues.current = {
                    ...latestValues.current,
                    [field.id]: next,
                  };
                  setValues(latestValues.current);
                }}
                confirmPendingInputRef={(confirm) => {
                  if (confirm) {
                    pendingInputConfirmers.current.set(field.id, confirm);
                  } else {
                    pendingInputConfirmers.current.delete(field.id);
                  }
                }}
                onError={(next) =>
                  setFieldErrors((previous) => ({
                    ...previous,
                    [field.id]: next,
                  }))
                }
              />
            ))}
          </StyledFields>
        </PreComputedChipGeneratorsProvider>
        {modelChanged && (
          <InputHint
            danger
            role="alert"
          >{t`Reload to use the current fields for this object.`}</InputHint>
        )}
        {message && (
          <InputHint danger role="alert">
            {message}
          </InputHint>
        )}
      </ModalContent>
      <ModalFooter>
        <Button
          title={t`Cancel`}
          variant="secondary"
          disabled={saving || !!retry}
          onClick={() => onClose(null)}
        />
        <Button
          title={retry ? t`Retry` : t`Create record`}
          accent="blue"
          isLoading={saving}
          disabled={saving || modelChanged}
          onClick={handleSubmit}
        />
      </ModalFooter>
    </Modal>
  );
};
