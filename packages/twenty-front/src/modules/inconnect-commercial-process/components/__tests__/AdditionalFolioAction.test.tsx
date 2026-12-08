import { AdditionalFolioAction } from '@/inconnect-commercial-process/components/AdditionalFolioAction';
import { type CommercialDefinition } from '@/inconnect-commercial-process/types/CommercialProcess';
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps } from 'react';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockQuery = jest.fn();
const mockRequest = jest.fn();
const mockRefresh = jest.fn();
const mockWarn = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock(
  '@/inconnect-commercial-process/hooks/useRefreshCommercialRecordPage',
  () => ({
    useRefreshCommercialRecordPage: () => mockRefresh,
  }),
);
jest.mock('@/object-record/hooks/useObjectPermissionsForObject', () => ({
  useObjectPermissionsForObject: () => ({ canUpdateObjectRecords: true }),
}));
jest.mock('@/record-creation-form/useRequestRecordCreationForm', () => ({
  useRequestRecordCreationForm: () => ({ requestCreationForm: mockRequest }),
}));
jest.mock('@/ui/feedback/snack-bar-manager/hooks/useSnackBar', () => ({
  useSnackBar: () => ({ enqueueErrorSnackBar: mockWarn }),
}));
jest.mock('twenty-ui/input', () => ({
  Button: ({ title, onClick }: ComponentProps<'button'>) => (
    <button type="button" onClick={onClick}>
      {title}
    </button>
  ),
}));

const metadata = getTestEnrichedObjectMetadataItemsMock()[0];
const leadObject = { ...metadata, id: 'lead-object' };
const folioObject = {
  ...metadata,
  id: 'folio-object',
  labelSingular: 'Folio',
  isSystem: false,
  isRemote: false,
  isUICreatable: true,
  isUIEditable: true,
};
const definition: CommercialDefinition = {
  stageFieldId: 'stage',
  phaseFieldId: 'phase',
  discardedOptionKey: 'discarded',
  completedOptionKey: 'completed',
  discardDescriptionFieldId: 'description',
  discardBusinessFieldId: 'business',
  folioObjectId: folioObject.id,
  folioNumberFieldId: 'folio-number',
  folioDateFieldId: 'folio-date',
  folioLeadFieldId: 'folio-lead',
  leadFoliosFieldId: 'lead-folios',
};
const context = {
  leadObjectId: leadObject.id,
  leadRecordId: 'origin-lead',
  processRevision: '11',
  proof: 'issued-proof',
};
const i18n = setupI18n({ locale: 'en', messages: { en: {} } });

const mount = (refreshCount?: () => Promise<unknown>) =>
  render(
    <I18nProvider i18n={i18n}>
      <AdditionalFolioAction
        leadObject={leadObject}
        leadRecordId="origin-lead"
        folioObject={folioObject}
        definition={definition}
        refreshCount={refreshCount}
      />
    </I18nProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

it('offers creation only when the server returns a context for this Lead', () => {
  mockQuery.mockReturnValue({
    data: { inconnectCommercialRecordState: { stage: 'CONTACTED' } },
  });
  mount();
  expect(screen.queryByRole('button', { name: 'New Folio' })).toBeNull();
});

it('refreshes the Lead and its Folio count after a receipt', async () => {
  mockQuery.mockReturnValue({
    data: {
      inconnectCommercialRecordState: { additionalFolioContext: context },
    },
  });
  mockRequest
    .mockResolvedValueOnce({ handled: true, recordId: null })
    .mockResolvedValueOnce({ handled: true, recordId: 'new-folio' });
  const refreshCount = jest.fn().mockResolvedValue(undefined);
  mount(refreshCount);

  const add = screen.getByRole('button', { name: 'New Folio' });
  fireEvent.click(add);
  await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
  expect(mockRefresh).not.toHaveBeenCalled();
  fireEvent.click(add);
  await waitFor(() => expect(refreshCount).toHaveBeenCalledTimes(1));
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(mockWarn).not.toHaveBeenCalled();
  expect(mockRequest).toHaveBeenCalledWith({
    object: folioObject,
    additionalFolio: {
      context,
      relationFieldId: 'folio-lead',
      numberFieldId: 'folio-number',
      dateFieldId: 'folio-date',
    },
  });
});

it.each([
  [
    true,
    false,
    'The Folio was created. Refresh the record to see the updated relation.',
  ],
  [
    false,
    true,
    'The Folio was created. Refresh the record to update the Folio count.',
  ],
])(
  'warns about the failed post-save read without creating again (%s, %s)',
  async (recordFails, countFails, message) => {
    mockQuery.mockReturnValue({
      data: {
        inconnectCommercialRecordState: { additionalFolioContext: context },
      },
    });
    mockRequest.mockResolvedValueOnce({ handled: true, recordId: 'new-folio' });
    mockRefresh.mockImplementationOnce(async () => {
      if (recordFails) throw new Error('Record refresh failed');
    });
    const refreshCount = jest.fn(async () => {
      if (countFails) throw new Error('Count refresh failed');
    });
    mount(refreshCount);

    fireEvent.click(screen.getByRole('button', { name: 'New Folio' }));
    await waitFor(() => expect(mockWarn).toHaveBeenCalledWith({ message }));
    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(refreshCount).toHaveBeenCalledTimes(1);
  },
);
