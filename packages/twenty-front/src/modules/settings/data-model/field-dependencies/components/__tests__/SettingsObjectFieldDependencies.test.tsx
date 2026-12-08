import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FieldMetadataType } from 'twenty-shared/types';

import { SettingsObjectFieldDependencies } from '@/settings/data-model/field-dependencies/components/SettingsObjectFieldDependencies';
import { type FieldDependencySet } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockReplace = jest.fn();
const mockGetDependencies = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useMutation: () => [mockReplace, { loading: false }],
}));

jest.mock(
  '@/settings/data-model/field-dependencies/hooks/useFieldDependencies',
  () => ({ useFieldDependencies: () => mockGetDependencies() }),
);

jest.mock('twenty-ui/input', () => ({
  Button: ({
    title,
    onClick,
    disabled,
  }: {
    title: string;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button disabled={disabled} onClick={onClick}>
      {title}
    </button>
  ),
}));

jest.mock('twenty-ui/data-display', () => ({
  Tag: ({ text }: { text: string }) => <span>{text}</span>,
}));

const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const base = getTestEnrichedObjectMetadataItemsMock()[0];
const objectMetadataItem = {
  ...base,
  fields: [
    {
      ...base.fields[0],
      id: 'control-field',
      label: 'Step',
      type: FieldMetadataType.SELECT,
      isActive: true,
      options: [
        {
          id: 'first',
          label: 'First',
          value: 'FIRST',
          color: 'blue' as const,
          position: 0,
        },
        {
          id: 'second',
          label: 'Second',
          value: 'SECOND',
          color: 'green' as const,
          position: 1,
        },
      ],
    },
    {
      ...base.fields[0],
      id: 'dependent-field',
      label: 'Phase',
      type: FieldMetadataType.SELECT,
      isActive: true,
      options: [
        {
          id: 'shared',
          label: 'Shared',
          value: 'SHARED',
          color: 'gray' as const,
          position: 0,
        },
      ],
    },
  ],
};
const dependencies = [
  {
    controllerFieldId: 'control-field',
    dependentFieldId: 'dependent-field',
    pairs: [
      { controllerOptionKey: 'id:first', dependentOptionKey: 'id:shared' },
      { controllerOptionKey: 'id:second', dependentOptionKey: 'id:shared' },
    ],
  },
];

const renderEditor = (state: FieldDependencySet) => {
  mockGetDependencies.mockReturnValue({
    data: { inconnectFieldDependencies: state },
  });
  render(
    <I18nProvider i18n={i18n}>
      <SettingsObjectFieldDependencies
        objectMetadataItem={objectMetadataItem}
        readonly={false}
      />
    </I18nProvider>,
  );
};

afterEach(() => jest.resetAllMocks());

describe('Settings field dependency matrix', () => {
  it('retains the unsaved selection and asks for a reload after a revision conflict', async () => {
    mockReplace.mockRejectedValue(
      new CombinedGraphQLErrors({
        errors: [
          { message: 'Stale revision', extensions: { code: 'CONFLICT' } },
        ],
      }),
    );
    renderEditor({ revision: '7', dependencies });

    fireEvent.click(screen.getByRole('button', { name: 'Step → Phase' }));
    const pairing = screen.getByRole('checkbox', { name: 'First → Shared' });
    fireEvent.click(pairing);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(
        'Field dependencies changed. Reload before saving again.',
      ),
    ).toBeInTheDocument();
    expect(pairing).not.toBeChecked();
  });

  it('publishes one dependent option under multiple controlling options', async () => {
    mockReplace.mockResolvedValue({
      data: {
        replaceInconnectFieldDependencies: { revision: '1', dependencies },
      },
    });
    renderEditor({ revision: null, dependencies: [] });

    fireEvent.click(screen.getByRole('button', { name: 'New dependency' }));
    fireEvent.change(screen.getByLabelText('Controlling field'), {
      target: { value: 'control-field' },
    });
    fireEvent.change(screen.getByLabelText('Dependent field'), {
      target: { value: 'dependent-field' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'First → Shared' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Second → Shared' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(mockReplace).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          objectId: objectMetadataItem.id,
          expectedRevision: null,
          dependencies,
        },
      }),
    );
    expect(
      await screen.findByRole('button', { name: 'Step → Phase' }),
    ).toBeInTheDocument();
  });

  it('uses a recovered revision to deactivate a published dependency', async () => {
    mockReplace.mockResolvedValue({
      data: {
        replaceInconnectFieldDependencies: { revision: '8', dependencies: [] },
      },
    });
    renderEditor({ revision: '7', dependencies });
    fireEvent.click(screen.getByRole('button', { name: 'Step → Phase' }));
    expect(
      screen.getByRole('checkbox', { name: 'First → Shared' }),
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'Second → Shared' }),
    ).toBeChecked();
    fireEvent.click(
      screen.getByRole('button', { name: 'Deactivate dependency' }),
    );
    expect(mockReplace).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          objectId: objectMetadataItem.id,
          expectedRevision: '7',
          dependencies: [],
        },
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Step → Phase' }),
      ).not.toBeInTheDocument(),
    );
  });
});
