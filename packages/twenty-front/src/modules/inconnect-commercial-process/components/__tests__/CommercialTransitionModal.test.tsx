import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps, type ReactNode } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';

import { CommercialTransitionModal } from '@/inconnect-commercial-process/components/CommercialTransitionModal';
import {
  type CommercialContactStatus,
  type CommercialDefinition,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockSubmit = jest.fn();
const mockContactQuery = jest.fn();
const mockRefetch = jest.fn();
jest.mock('@apollo/client/react', () => ({
  useMutation: () => [mockSubmit, { loading: false }],
  skipToken: Symbol(),
  useQuery: (...args: unknown[]) => mockContactQuery(...args),
}));
jest.mock('@/ui/layout/modal/components/ModalStatefulWrapper', () => ({
  ModalStatefulWrapper: ({ children }: { children: ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
}));
jest.mock('twenty-ui/input', () => ({
  Button: ({ title, ...props }: ComponentProps<'button'>) => (
    <button {...props}>{title}</button>
  ),
}));
jest.mock(
  '@/settings/data-model/field-dependencies/hooks/useFieldDependencies',
  () => ({
    useFieldDependencies: () => ({
      data: {
        inconnectFieldDependencies: {
          revision: '2',
          dependencies: [
            {
              controllerFieldId: 'stage',
              dependentFieldId: 'phase',
              pairs: [
                {
                  controllerOptionKey: 'id:open',
                  dependentOptionKey: 'id:queue',
                },
                {
                  controllerOptionKey: 'id:won',
                  dependentOptionKey: 'id:signed',
                },
                {
                  controllerOptionKey: 'id:closed',
                  dependentOptionKey: 'id:lost',
                },
                {
                  controllerOptionKey: 'id:closed',
                  dependentOptionKey: 'id:other',
                },
              ],
            },
          ],
        },
      },
    }),
  }),
);
jest.mock(
  '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules',
  () => ({
    useConditionalFieldRules: () => ({
      data: { inconnectConditionalFieldRules: { revision: '3', rules: [] } },
    }),
  }),
);

const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const object = getTestEnrichedObjectMetadataItemsMock()[0];
const field = { ...object.fields[0], isUIEditable: true };
const option = (id: string, label: string, position: number) => ({
  id,
  label,
  position,
  color: 'green' as const,
  value: id.toUpperCase(),
});
const stage = {
  ...field,
  id: 'stage',
  label: 'Stage',
  type: FieldMetadataType.SELECT,
  options: [
    option('open', 'Open', 0),
    option('closed', 'Discarded', 1),
    option('won', 'Completed', 2),
  ],
};
const phase = {
  ...field,
  id: 'phase',
  label: 'Phase',
  type: FieldMetadataType.SELECT,
  options: [
    option('queue', 'Queue', 0),
    option('lost', 'Lost interest', 1),
    option('other', 'Other', 2),
    option('signed', 'With Folio', 3),
  ],
};
const description = {
  ...field,
  id: 'description',
  label: 'Discard description',
  type: FieldMetadataType.TEXT,
};
const business = {
  ...field,
  id: 'business',
  label: 'Discard business',
  type: FieldMetadataType.SELECT,
  options: [option('trade', 'Trade', 0)],
};
const fields = [stage, phase, description, business];
const definition: CommercialDefinition = {
  stageFieldId: stage.id,
  phaseFieldId: phase.id,
  discardedOptionKey: 'id:closed',
  completedOptionKey: 'id:won',
  discardDescriptionFieldId: description.id,
  discardBusinessFieldId: business.id,
  folioObjectId: 'folio',
  folioNumberFieldId: 'folioNumber',
  folioDateFieldId: 'date',
  folioLeadFieldId: 'lead',
  leadFoliosFieldId: 'folios',
};
const renderModal = (
  contactRequirements?: CommercialDefinition['contactRequirements'],
) => {
  const onClose = jest.fn();
  const onSaved = jest.fn();
  render(
    <I18nProvider i18n={i18n}>
      <CommercialTransitionModal
        object={{ ...object, fields, updatableFields: fields }}
        recordId="test"
        modalId="test-modal"
        definition={{ ...definition, contactRequirements }}
        stage={stage}
        phase={phase}
        current={{
          stage: 'OPEN',
          phase: 'QUEUE',
          version: 'v',
          processRevision: '1',
          rulesRevision: '3',
          dependenciesRevision: '2',
          canEdit: true,
          values: { description: 'Historical reason', business: 'TRADE' },
        }}
        onClose={onClose}
        onSaved={onSaved}
      />
    </I18nProvider>,
  );
  return { onClose, onSaved };
};

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  mockSubmit.mockReset();
  mockContactQuery.mockReset();
  mockContactQuery.mockReturnValue({ loading: false });
  mockRefetch.mockReset();
  Object.defineProperty(crypto, 'randomUUID', {
    value: () => '00000000-0000-4000-8000-000000000001',
    configurable: true,
  });
});

const contactDefinition = {
  enabled: true,
  originStageOptionKey: 'id:open',
  sourceFieldId: 'source',
  phoneFieldId: 'phone',
  exemptSourceOptionKeys: [],
  exemptExistingFolio: true,
  exemptShortMexicanPhone: true,
  longCallSeconds: 10,
  minimumLongCalls: 1,
  minimumShortCalls: 2,
};

const contactResult = (contact: CommercialContactStatus) => ({
  loading: false,
  refetch: mockRefetch,
  data: {
    inconnectCommercialRecordState: {
      canEdit: true,
      version: 'v',
      processRevision: '1',
      contact,
    },
  },
});

it('prevents confirming a new Folio when contact evidence is missing and refreshes inline', () => {
  mockRefetch.mockResolvedValue(undefined);
  mockContactQuery.mockReturnValue(
    contactResult({
      state: 'required',
      thresholds: contactDefinition,
      visibleCalls: { long: 0, short: 1, unconfirmed: 1 },
    }),
  );
  renderModal(contactDefinition);
  choose('New stage', 'id:won');
  choose('Folio number', 'ISO-000123');
  expect(
    screen.getByRole('button', { name: 'Complete and create Folio' }),
  ).toBeDisabled();
  expect(
    screen.getByText(
      'Meet one of the call requirements before changing stage.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Required long calls: 1 (10 seconds or more).'),
  ).toBeInTheDocument();
  expect(screen.getByText('Required short calls: 2.')).toBeInTheDocument();
  expect(
    screen.getByText('Calls you can see: 0 long and 1 short.'),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Refresh contact check' }),
  );
  expect(mockRefetch).toHaveBeenCalledTimes(1);
  expect(mockSubmit).not.toHaveBeenCalled();
});

it('offers confirmation after a satisfied check without presenting call metrics', () => {
  mockContactQuery.mockReturnValue(contactResult({ state: 'satisfied' }));
  renderModal(contactDefinition);
  choose('New stage', 'id:won');
  choose('Folio number', 'ISO-000123');
  expect(
    screen.getByRole('button', { name: 'Complete and create Folio' }),
  ).toBeEnabled();
  expect(screen.queryByText(/Calls you can see/)).not.toBeInTheDocument();
});

it('preselects the single permitted phase and sends the editable Folio date in one operation', async () => {
  const { onSaved } = renderModal();
  mockSubmit.mockResolvedValue({
    data: { executeInconnectCommercialTransition: { attemptId: 'attempt' } },
  });
  choose('New stage', 'id:won');
  expect(screen.getByLabelText('New phase')).toHaveValue('id:signed');
  expect(
    screen.queryByRole('option', { name: 'Queue' }),
  ).not.toBeInTheDocument();
  expect(
    (screen.getByLabelText('Folio date') as HTMLInputElement).value,
  ).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  choose('Folio date', '2026-11-29');
  choose('Folio number', 'INC-000123');
  fireEvent.click(
    screen.getByRole('button', { name: 'Complete and create Folio' }),
  );
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(mockSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      variables: expect.objectContaining({
        input: expect.objectContaining({
          stageKey: 'id:won',
          phaseKey: 'id:signed',
          folio: { number: 'INC-000123', date: '2026-11-29' },
        }),
      }),
    }),
  );
});

it('leaves multiple phases unselected, asks for current discard reasons and cancels without mutation', () => {
  const { onClose } = renderModal();
  choose('New stage', 'id:closed');
  expect(screen.getByLabelText('New phase')).toHaveValue('');
  expect(screen.getByLabelText('Discard description')).toHaveValue('');
  expect(screen.getByLabelText('Discard business')).toHaveValue('');
  expect(
    screen.getByRole('button', { name: 'Save transition' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockSubmit).not.toHaveBeenCalled();
});

it('keeps the modal open and skips the post-save refresh when the backend rejects the transition', async () => {
  const { onSaved, onClose } = renderModal();
  mockSubmit.mockRejectedValue(new Error('Folio already exists'));
  choose('New stage', 'id:won');
  choose('Folio number', 'ISO-000123');
  fireEvent.click(
    screen.getByRole('button', { name: 'Complete and create Folio' }),
  );

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Folio already exists',
  );
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(onSaved).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
