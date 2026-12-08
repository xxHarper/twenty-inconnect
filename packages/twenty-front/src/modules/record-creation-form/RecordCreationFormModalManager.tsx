import { RecordCreationFormModal } from '@/record-creation-form/RecordCreationFormModal';
import {
  creationFormHostIsMountedState,
  creationFormRequestState,
} from '@/record-creation-form/useRequestRecordCreationForm';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { t } from '@lingui/core/macro';
import { useAtomValue, useStore } from 'jotai';
import { useEffect } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

export const RecordCreationFormModalManager = () => {
  const request = useAtomValue(creationFormRequestState);
  const store = useStore();
  const { enqueueErrorSnackBar } = useSnackBar();

  useEffect(() => {
    store.set(creationFormHostIsMountedState, true);

    return () => {
      store.set(creationFormHostIsMountedState, false);
      const pendingRequest = store.get(creationFormRequestState);
      store.set(creationFormRequestState, null);
      pendingRequest?.resolve(null);
    };
  }, [store]);

  if (!request) {
    return null;
  }

  const finish = (id: string | null) => {
    if (store.get(creationFormRequestState) === request) {
      store.set(creationFormRequestState, null);
      request.resolve(id);
    }
  };

  return (
    <ErrorBoundary
      fallback={null}
      onError={() => {
        finish(null);
        enqueueErrorSnackBar({
          message: t`The creation form could not be opened. Try again.`,
        });
      }}
    >
      <RecordCreationFormModal
        object={request.object}
        form={request.form}
        initialValues={request.initialValues}
        additionalFolio={request.additionalFolio}
        onClose={finish}
      />
    </ErrorBoundary>
  );
};
