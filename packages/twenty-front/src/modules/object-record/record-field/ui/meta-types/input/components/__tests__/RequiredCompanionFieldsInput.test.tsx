import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FieldMetadataType } from 'twenty-shared/types';

import { RequiredCompanionFieldsInput } from '@/object-record/record-field/ui/meta-types/input/components/RequiredCompanionFieldsInput';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

jest.mock('twenty-ui/input', () => ({
  Button: ({ title, type, ...props }: React.ComponentProps<'button'>) => (
    <button type={type} {...props}>
      {title}
    </button>
  ),
}));

const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const field = getTestEnrichedObjectMetadataItemsMock()[0].fields[0];

it('requires an explicit compatible option and nonblank description before one save', async () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  render(
    <I18nProvider i18n={i18n}>
      <RequiredCompanionFieldsInput
        fields={[
          {
            field: {
              ...field,
              name: 'phase',
              label: 'Phase',
              type: FieldMetadataType.SELECT,
            },
            options: [
              {
                id: 'closed',
                value: 'CLOSED',
                label: 'Closed',
                color: 'red',
                position: 0,
              },
            ],
          },
          {
            field: {
              ...field,
              id: 'description',
              name: 'description',
              label: 'Description',
              type: FieldMetadataType.TEXT,
            },
            options: null,
          },
        ]}
        onCancel={jest.fn()}
        onSave={onSave}
      />
    </I18nProvider>,
  );

  const save = screen.getByRole('button', { name: 'Save changes' });
  const phase = screen.getByRole('combobox', { name: 'Phase' });
  const description = screen.getByRole('textbox', { name: 'Description' });

  expect(phase).toHaveValue('');
  fireEvent.change(phase, { target: { value: 'CLOSED' } });
  fireEvent.change(description, { target: { value: ' \t' } });
  expect(save).toBeDisabled();
  fireEvent.change(description, { target: { value: 'Synthetic reason' } });
  fireEvent.click(save);

  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  expect(onSave).toHaveBeenCalledWith({
    phase: 'CLOSED',
    description: 'Synthetic reason',
  });
});
