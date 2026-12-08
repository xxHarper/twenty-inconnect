import { RecordCreationFormModalManager } from '@/record-creation-form/RecordCreationFormModalManager';
import { type ActiveCreationForm } from '@/record-creation-form/recordCreationFormApi';
import { useRequestRecordCreationForm } from '@/record-creation-form/useRequestRecordCreationForm';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockQuery = jest.fn();
const mockError = jest.fn();
const mockResult = jest.fn();
let mockThrowWhileRendering = false;

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({ query: mockQuery }),
}));
jest.mock('@/ui/feedback/snack-bar-manager/hooks/useSnackBar', () => ({
  useSnackBar: () => ({ enqueueErrorSnackBar: mockError }),
}));
jest.mock('@/record-creation-form/RecordCreationFormModal', () => ({
  RecordCreationFormModal: ({
    onClose,
  }: {
    onClose: (recordId: string | null) => void;
  }) => {
    if (mockThrowWhileRendering) {
      throw new Error('Editor initialization failed');
    }
    return (
      <div role="dialog" aria-label="Creation form">
        <button type="button" onClick={() => onClose(null)}>
          Cancel
        </button>
      </div>
    );
  },
}));

const object = {
  ...getTestEnrichedObjectMetadataItemsMock()[0],
  isSystem: false,
  isRemote: false,
  isActive: true,
};
const form: ActiveCreationForm = {
  enabled: true,
  revision: '4',
  fieldIds: [],
  requiredIds: [],
  defaultFieldIds: [],
  dependencies: [],
  rules: [],
};
const published = { data: { inconnectRecordCreationForm: form } };

const OpenForm = () => {
  const { requestCreationForm } = useRequestRecordCreationForm();

  return (
    <button
      type="button"
      onClick={async () => mockResult(await requestCreationForm({ object }))}
    >
      Open
    </button>
  );
};

describe('creation form request lifecycle', () => {
  beforeEach(() => {
    mockQuery.mockReset().mockResolvedValue(published);
    mockError.mockClear();
    mockResult.mockClear();
    mockThrowWhileRendering = false;
  });

  it('settles a published request when the host is unavailable and opens again once mounted', async () => {
    const store = createStore();
    const { rerender } = render(
      <Provider store={store}>
        <OpenForm />
      </Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() =>
      expect(mockResult).toHaveBeenCalledWith({
        handled: true,
        recordId: null,
      }),
    );
    expect(mockError).toHaveBeenCalledTimes(1);

    rerender(
      <Provider store={store}>
        <OpenForm />
        <RecordCreationFormModalManager />
      </Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByRole('dialog');
  });

  it('only starts one lookup and permits reopening after cancel', async () => {
    render(
      <Provider store={createStore()}>
        <OpenForm />
        <RecordCreationFormModalManager />
      </Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByRole('dialog');
    expect(mockQuery).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(mockResult).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByRole('dialog');
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('reports a failed lookup, preserves inactive flow and can retry', async () => {
    mockQuery
      .mockRejectedValueOnce(new Error('Transport unavailable'))
      .mockResolvedValueOnce({
        data: { inconnectRecordCreationForm: { enabled: false } },
      });
    render(
      <Provider store={createStore()}>
        <OpenForm />
        <RecordCreationFormModalManager />
      </Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(mockError).toHaveBeenCalledTimes(1));
    expect(mockResult).toHaveBeenLastCalledWith({
      handled: true,
      recordId: null,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() =>
      expect(mockResult).toHaveBeenLastCalledWith({ handled: false }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByRole('dialog');
  });

  it('isolates an editor mount failure and releases the request for the next attempt', async () => {
    const errorLog = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      mockThrowWhileRendering = true;
      render(
        <Provider store={createStore()}>
          <OpenForm />
          <RecordCreationFormModalManager />
        </Provider>,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Open' }));
      await waitFor(() => expect(mockError).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(mockResult).toHaveBeenLastCalledWith({
        handled: true,
        recordId: null,
      });
      mockThrowWhileRendering = false;
      fireEvent.click(screen.getByRole('button', { name: 'Open' }));
      await screen.findByRole('dialog');
    } finally {
      errorLog.mockRestore();
    }
  });
});
