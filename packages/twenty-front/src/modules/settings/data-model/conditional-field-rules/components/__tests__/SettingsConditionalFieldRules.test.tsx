import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';

import { SettingsConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/components/SettingsConditionalFieldRules';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockPublish = jest.fn();
const mockRefetch = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useMutation: () => [mockPublish, { loading: false }],
}));
jest.mock(
  '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules',
  () => ({
    useConditionalFieldRules: () => ({
      data: { inconnectConditionalFieldRules: { revision: null, rules: [] } },
      refetch: mockRefetch,
    }),
  }),
);
jest.mock('twenty-ui/input', () => ({
  Button: ({ title, ...props }: ComponentProps<'button'>) => (
    <button {...props}>{title}</button>
  ),
}));

const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const base = getTestEnrichedObjectMetadataItemsMock()[0];
const object = {
  ...base,
  fields: [
    {
      ...base.fields[0],
      id: 'description',
      label: 'Description',
      type: FieldMetadataType.TEXT,
      isSystem: false,
      isActive: true,
    },
    {
      ...base.fields[0],
      id: 'stage',
      label: 'Step',
      type: FieldMetadataType.SELECT,
      isSystem: false,
      isActive: true,
      options: [
        {
          id: 'closed',
          value: 'CLOSED',
          label: 'Closed',
          color: 'red' as const,
          position: 0,
        },
      ],
    },
  ],
};

it('publishes stable identities and reopens the persisted rule through reload', async () => {
  const rule = {
    fieldId: 'description',
    visibility: 'when',
    required: 'when',
    condition: { controllerFieldId: 'stage', optionKey: 'id:closed' },
  };
  const persisted = { revision: '1', rules: [rule] };
  mockPublish.mockResolvedValue({
    data: { replaceInconnectConditionalFieldRules: persisted },
  });
  mockRefetch.mockResolvedValue({
    data: { inconnectConditionalFieldRules: persisted },
  });

  render(
    <I18nProvider i18n={i18n}>
      <SettingsConditionalFieldRules object={object} readonly={false} />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'New field rule' }));
  const choose = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('combobox', { name }), {
      target: { value },
    });
  choose('Field', 'description');
  choose('Visibility', 'when');
  choose('Required', 'when');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  choose('Controlling field', 'stage');
  choose('Equals option', 'id:closed');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(mockPublish).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          objectId: object.id,
          expectedRevision: null,
          rules: [rule],
        },
      }),
    ),
  );
  await screen.findByText('Field rules saved.');
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(mockRefetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: 'Description' }));
  expect(screen.getByRole('combobox', { name: 'Equals option' })).toHaveValue(
    'id:closed',
  );
});
