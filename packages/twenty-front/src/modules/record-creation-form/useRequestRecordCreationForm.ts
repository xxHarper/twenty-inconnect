import { currentCommercialDate } from '@/inconnect-commercial-process/utils/commercialTransitionForm';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { getFieldMetadataItemGqlFieldName } from '@/object-metadata/utils/getFieldMetadataItemGqlFieldName';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { getCreationFieldDefault } from '@/record-creation-form/creationFormFields';
import {
  type ActiveCreationForm,
  type AdditionalFolioForm,
  type CreationValues,
  creationFormQuery,
} from '@/record-creation-form/recordCreationFormApi';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useApolloClient } from '@apollo/client/react';
import { t } from '@lingui/core/macro';
import { atom, useStore } from 'jotai';
import { useCallback } from 'react';

type CreationFormRequest = {
  object: EnrichedObjectMetadataItem;
  form: ActiveCreationForm;
  initialValues: CreationValues;
  additionalFolio?: AdditionalFolioForm;
  resolve: (recordId: string | null) => void;
};

export const creationFormRequestState = atom<CreationFormRequest | null>(null);
export const creationFormHostIsMountedState = atom(false);
export const CREATION_FORM_LOOKUP_TIMEOUT_MS = 15_000;
const creationFormLookupPendingState = atom(false);

type CreationFormRequestOptions = {
  object: EnrichedObjectMetadataItem;
  input?: Partial<ObjectRecord>;
  form?: ActiveCreationForm;
  requiredContextField?: string;
  additionalFolio?: AdditionalFolioForm;
};

type CreationFormRequestResult =
  | { handled: false }
  | { handled: true; recordId: string | null };

export const useRequestRecordCreationForm = () => {
  const store = useStore();
  const client = useApolloClient();
  const { enqueueErrorSnackBar } = useSnackBar();

  const requestCreationForm = useCallback(
    async ({
      object,
      input,
      form,
      requiredContextField,
      additionalFolio,
    }: CreationFormRequestOptions): Promise<CreationFormRequestResult> => {
      if (object.isSystem || object.isRemote || !object.isActive) {
        return { handled: false };
      }
      if (
        store.get(creationFormRequestState) ||
        store.get(creationFormLookupPendingState)
      ) {
        return { handled: true, recordId: null };
      }
      store.set(creationFormLookupPendingState, true);

      try {
        const configuration =
          form ??
          (
            await client.query({
              query: creationFormQuery,
              variables: { objectId: object.id },
              fetchPolicy: 'no-cache',
              context: {
                fetchOptions: {
                  signal: AbortSignal.timeout(CREATION_FORM_LOOKUP_TIMEOUT_MS),
                },
              },
            })
          ).data?.inconnectRecordCreationForm;

        if (!configuration) {
          throw new Error('Missing form configuration');
        }
        if (!configuration.enabled && additionalFolio) {
          enqueueErrorSnackBar({
            message: t`Publish a creation form for this object to add a Folio.`,
          });
          return { handled: true, recordId: null };
        }
        if (!configuration.enabled) {
          return { handled: false };
        }
        if (!store.get(creationFormHostIsMountedState)) {
          throw new Error('The creation form host is unavailable.');
        }

        const initialValues: CreationValues = {};
        for (const field of object.fields) {
          if (!configuration.fieldIds.includes(field.id)) {
            continue;
          }
          const key = getFieldMetadataItemGqlFieldName(field);
          if (input && Object.hasOwn(input, key)) {
            initialValues[field.id] = input[key];
          }
        }

        if (
          requiredContextField &&
          !Object.hasOwn(initialValues, requiredContextField)
        ) {
          enqueueErrorSnackBar({
            message: t`The related field must be available in the creation form.`,
          });
          return { handled: true, recordId: null };
        }

        let activeForm = configuration;
        if (additionalFolio) {
          const { context, numberFieldId, dateFieldId, relationFieldId } =
            additionalFolio;
          const requiredIds = [relationFieldId, numberFieldId, dateFieldId];
          const dateField = object.updatableFields.find(
            ({ id }) => id === dateFieldId,
          );
          if (
            !dateField ||
            requiredIds.some(
              (id) =>
                !object.readableFields.some((field) => field.id === id) ||
                !object.updatableFields.some((field) => field.id === id),
            )
          ) {
            enqueueErrorSnackBar({
              message: t`You do not have permission to complete this creation form.`,
            });
            return { handled: true, recordId: null };
          }

          const defaultDate = getCreationFieldDefault(dateField);
          initialValues[relationFieldId] = context.leadRecordId;
          initialValues[dateFieldId] =
            typeof defaultDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(defaultDate)
              ? defaultDate
              : currentCommercialDate();
          activeForm = {
            ...configuration,
            fieldIds: [...new Set([...configuration.fieldIds, ...requiredIds])],
            requiredIds: [
              ...new Set([...configuration.requiredIds, ...requiredIds]),
            ],
            defaultFieldIds: configuration.defaultFieldIds.filter(
              (id) => !requiredIds.includes(id),
            ),
            rules: configuration.rules.filter(
              ({ fieldId }) => !requiredIds.includes(fieldId),
            ),
          };
        }

        const recordId = await new Promise<string | null>((resolve) => {
          store.set(creationFormRequestState, {
            object,
            form: activeForm,
            initialValues,
            additionalFolio,
            resolve,
          });
        });

        return { handled: true, recordId };
      } catch {
        enqueueErrorSnackBar({
          message: t`The creation form could not be opened. Try again.`,
        });
        return { handled: true, recordId: null };
      } finally {
        store.set(creationFormLookupPendingState, false);
      }
    },
    [client, enqueueErrorSnackBar, store],
  );

  return { requestCreationForm };
};
