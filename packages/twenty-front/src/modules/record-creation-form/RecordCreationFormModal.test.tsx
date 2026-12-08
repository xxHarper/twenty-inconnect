import { RecordCreationFormModal } from '@/record-creation-form/RecordCreationFormModal';
import {
  type ActiveCreationForm,
  additionalFolioContextKey,
} from '@/record-creation-form/recordCreationFormApi';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useImperativeHandle,
} from 'react';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockSubmit = jest.fn();
const mockConfirmPending = jest.fn<boolean, [(value: string) => void]>();

jest.mock('@apollo/client/react', () => ({
  useMutation: () => [mockSubmit],
}));
jest.mock(
  '@/object-metadata/components/PreComputedChipGeneratorsProvider',
  () => ({
    PreComputedChipGeneratorsProvider: ({
      children,
    }: {
      children: ReactNode;
    }) => children,
  }),
);
jest.mock('@/record-creation-form/RecordCreationField', () => ({
  RecordCreationField: ({
    field,
    value,
    disabled,
    onChange,
    confirmPendingInputRef,
  }: {
    field: { label: string };
    value?: string;
    disabled?: boolean;
    onChange: (value: string) => void;
    confirmPendingInputRef: Ref<() => boolean>;
  }) => {
    useImperativeHandle(
      confirmPendingInputRef,
      () => () => mockConfirmPending(onChange),
    );
    return (
      <input
        aria-label={field.label}
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    );
  },
}));
jest.mock('twenty-ui/surfaces', () => {
  const Section = ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Modal: Section,
    ModalContent: Section,
    ModalFooter: Section,
    ModalHeader: Section,
  };
});
jest.mock('twenty-ui/input', () => ({
  Button: ({ title, onClick, disabled }: ComponentProps<'button'>) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {title}
    </button>
  ),
}));
jest.mock('twenty-ui/utilities', () => ({ useIsMobile: () => false }));

const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const metadata = getTestEnrichedObjectMetadataItemsMock()[0];
const field = {
  ...metadata.fields[0],
  id: 'rc-name',
  label: 'Test name',
  defaultValue: null,
};
const object = {
  ...metadata,
  fields: [field],
  readableFields: [field],
  updatableFields: [field],
};
const form: ActiveCreationForm = {
  fieldIds: [field.id],
  enabled: true,
  revision: '2',
  requiredIds: [field.id],
  defaultFieldIds: [],
  rules: [],
  dependencies: [],
};

const mount = () => {
  const close = jest.fn();
  render(
    <I18nProvider i18n={i18n}>
      <RecordCreationFormModal
        object={object}
        form={form}
        initialValues={{}}
        onClose={close}
      />
    </I18nProvider>,
  );
  return close;
};

describe('record creation confirmation', () => {
  beforeEach(() => {
    mockSubmit.mockReset();
    mockConfirmPending.mockReset().mockReturnValue(true);
  });

  it('includes the value confirmed during the same click in the creation payload', async () => {
    mockConfirmPending.mockImplementation((change) => {
      change('just confirmed');
      return true;
    });
    mockSubmit.mockResolvedValueOnce({
      data: { submitInconnectRecordCreationForm: { recordId: 'created-id' } },
    });
    const close = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }));
    await waitFor(() => expect(close).toHaveBeenCalledWith('created-id'));
    expect(mockSubmit).toHaveBeenCalledWith({
      variables: expect.objectContaining({
        values: { [field.id]: 'just confirmed' },
      }),
    });
  });

  it('blocks a pending value that the editor rejects and allows correction', async () => {
    mockConfirmPending
      .mockReturnValueOnce(false)
      .mockImplementation((change) => {
        change('corrected');
        return true;
      });
    mockSubmit.mockResolvedValueOnce({
      data: { submitInconnectRecordCreationForm: { recordId: 'created-id' } },
    });
    const close = mount();
    const create = screen.getByRole('button', { name: 'Create record' });
    fireEvent.click(create);
    expect(screen.getByRole('alert').textContent).toContain(
      'Enter a valid value for Test name.',
    );
    expect(mockSubmit).not.toHaveBeenCalled();

    fireEvent.click(create);
    await waitFor(() => expect(close).toHaveBeenCalledWith('created-id'));
  });

  it('does not submit on render or cancel', () => {
    const close = mount();
    fireEvent.change(screen.getByRole('textbox', { name: 'Test name' }), {
      target: { value: 'will cancel' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(close).toHaveBeenCalledWith(null);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('shows the authorized CP-01 message and retains the draft', async () => {
    mockSubmit.mockRejectedValueOnce(
      new CombinedGraphQLErrors({
        errors: [
          {
            message: 'A field was rejected.',
            extensions: {
              code: 'BAD_USER_INPUT',
              subCode: 'INCONNECT_CREATION_FIELD_VALIDATION',
              userFriendlyMessage:
                'Use the field format configured in Settings.',
            },
          },
        ],
      }),
    );
    const close = mount();
    const input = screen.getByRole('textbox', {
      name: 'Test name',
    }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'invalid value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Use the field format configured in Settings.',
    );
    expect(input.value).toBe('invalid value');
    expect(close).not.toHaveBeenCalled();
  });

  it('retains the captured value after a backend validation rejection', async () => {
    mockSubmit.mockRejectedValueOnce(
      new CombinedGraphQLErrors({
        errors: [
          {
            message: 'A field could not be saved.',
            extensions: {
              code: 'BAD_USER_INPUT',
              subCode: 'INCONNECT_CREATION_VALUE_INVALID',
              userFriendlyMessage: 'Never render an unrelated error detail.',
            },
          },
        ],
      }),
    );
    const close = mount();
    fireEvent.change(screen.getByRole('textbox', { name: 'Test name' }), {
      target: { value: 'first entry' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'invalid format',
    );
    expect(
      (screen.getByRole('textbox', { name: 'Test name' }) as HTMLInputElement)
        .value,
    ).toBe('first entry');
    expect(screen.getByRole('alert').textContent).not.toContain(
      'Never render an unrelated error detail.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('ignores consecutive clicks and replays the same payload after an unconfirmed response', async () => {
    let reject: (reason: Error) => void = () => undefined;
    mockSubmit.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    mockSubmit.mockResolvedValueOnce({
      data: { submitInconnectRecordCreationForm: { recordId: 'created-id' } },
    });
    const close = mount();
    fireEvent.change(screen.getByRole('textbox', { name: 'Test name' }), {
      target: { value: 'retry entry' },
    });
    const button = screen.getByRole('button', { name: 'Create record' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mockSubmit).toHaveBeenCalledTimes(1);
    reject(new Error('Connection lost'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(close).toHaveBeenCalledWith('created-id'));
    expect(mockSubmit.mock.calls[1][0]).toEqual(mockSubmit.mock.calls[0][0]);
  });

  it('shows the fixed Lead and sends its context with the edited Folio date', async () => {
    const relation = { ...field, id: 'lead', label: 'Lead' };
    const date = { ...field, id: 'date', label: 'Folio date' };
    const fields = [field, relation, date];
    const fieldIds = fields.map(({ id }) => id);
    const context = {
      leadObjectId: 'lead-object',
      leadRecordId: 'origin-lead',
      processRevision: '11',
      proof: 'server-proof',
    };
    mockSubmit.mockResolvedValueOnce({
      data: { submitInconnectRecordCreationForm: { recordId: 'new-folio' } },
    });
    const close = jest.fn();
    render(
      <I18nProvider i18n={i18n}>
        <RecordCreationFormModal
          object={{ ...object, fields, readableFields: fields }}
          form={{ ...form, fieldIds, requiredIds: fieldIds }}
          initialValues={{
            [relation.id]: 'origin-lead',
            [date.id]: '2026-12-08',
          }}
          additionalFolio={{
            relationFieldId: relation.id,
            numberFieldId: field.id,
            dateFieldId: date.id,
            context,
          }}
          onClose={close}
        />
      </I18nProvider>,
    );
    const lead = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Lead',
    });
    expect(lead.disabled).toBe(true);
    expect(lead.value).toBe('origin-lead');
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }));
    expect(mockSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Test name' }), {
      target: { value: 'ISO-000692' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Folio date' }), {
      target: { value: '2026-12-09' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }));
    await waitFor(() => expect(close).toHaveBeenCalledWith('new-folio'));
    expect(mockSubmit).toHaveBeenCalledWith({
      variables: expect.objectContaining({
        values: {
          [field.id]: 'ISO-000692',
          [date.id]: '2026-12-09',
          [additionalFolioContextKey]: context,
        },
      }),
    });
  });
});
