import {
  ApolloClient,
  ApolloLink,
  InMemoryCache,
  Observable,
} from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps, type ReactNode } from 'react';

import { FieldHistoryValue } from '@/inconnect-field-history/components/FieldHistoryValue';
import { LeadFieldHistory } from '@/inconnect-field-history/components/LeadFieldHistory';
import { SettingsFieldHistory } from '@/inconnect-field-history/components/SettingsFieldHistory';
import {
  type FieldHistoryConfiguration,
  type FieldHistoryPage,
} from '@/inconnect-field-history/types/FieldHistory';

jest.mock('twenty-ui/input', () => ({
  Button: ({ title, disabled, onClick, type }: ComponentProps<'button'>) => (
    <button type={type} disabled={disabled} onClick={onClick}>
      {title}
    </button>
  ),
}));

const translation = setupI18n({ locale: 'en', messages: { en: {} } });
const objectId = '11111111-1111-4111-8111-111111111111';
const recordId = '22222222-2222-4222-8222-222222222222';
const fieldId = '33333333-3333-4333-8333-333333333333';

const configuration: FieldHistoryConfiguration = {
  enabled: false,
  revision: null,
  fieldIds: [],
  availableFields: [
    {
      id: fieldId,
      label: 'Campaign identifier',
      name: 'customCampaignIdentifier',
      type: 'TEXT',
    },
  ],
};

const page: FieldHistoryPage = {
  availableFields: [{ id: fieldId, label: 'Campaign identifier' }],
  nextCursor: '100',
  rows: [
    {
      id: '101',
      fieldMetadataId: fieldId,
      fieldType: 'TEXT',
      fieldLabel: 'Campaign identifier',
      fieldLabelAtChange: 'Campaign',
      changeKind: 'INSERT',
      oldValue: null,
      oldLabel: null,
      newValue: '987654321012345678',
      newLabel: null,
      actorId: objectId,
      actorName: 'Member A',
      actorKind: 'MEMBER',
      source: 'LEAD_CAPTURE',
      operationId: 'operation-fixture',
      occurredAt: '2026-12-21T12:00:00.123456Z',
    },
  ],
};

const mount = (
  children: ReactNode,
  resolve: (
    name: string,
    variables: Record<string, unknown>,
  ) => Record<string, unknown>,
) => {
  const requests = jest.fn(resolve);
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          observer.next({
            data: requests(operation.operationName ?? '', operation.variables),
          });
          observer.complete();
        }),
    ),
  });
  render(
    <ApolloProvider client={client}>
      <I18nProvider i18n={translation}>{children}</I18nProvider>
    </ApolloProvider>,
  );
  return { requests, client };
};

describe('Field history configuration and Lead display', () => {
  it('publishes the selected live metadata ID and revision from Settings', async () => {
    let current = configuration;
    const { requests } = mount(
      <SettingsFieldHistory objectId={objectId} readOnly={false} />,
      (name) => {
        if (name === 'ReplaceFieldHistoryConfiguration') {
          current = {
            ...configuration,
            enabled: true,
            fieldIds: [fieldId],
            revision: '1',
          };
          return { replaceInconnectFieldHistoryConfiguration: current };
        }
        return { inconnectFieldHistoryConfiguration: current };
      },
    );
    fireEvent.click(
      await screen.findByLabelText('Track changes to Lead fields'),
    );
    fireEvent.click(screen.getByLabelText(/Campaign identifier/));
    fireEvent.click(
      screen.getByRole('button', { name: 'Save tracking settings' }),
    );
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith(
        'ReplaceFieldHistoryConfiguration',
        {
          objectId,
          input: { enabled: true, fieldIds: [fieldId], expectedRevision: null },
        },
      ),
    );
  });

  it('keeps selected fields when the administrator turns tracking off', async () => {
    const active = {
      ...configuration,
      enabled: true,
      fieldIds: [fieldId],
      revision: '4',
    };
    const { requests } = mount(
      <SettingsFieldHistory objectId={objectId} readOnly={false} />,
      (name) =>
        name === 'ReplaceFieldHistoryConfiguration'
          ? {
              replaceInconnectFieldHistoryConfiguration: {
                ...active,
                enabled: false,
                revision: '5',
              },
            }
          : { inconnectFieldHistoryConfiguration: active },
    );
    fireEvent.click(
      await screen.findByLabelText('Track changes to Lead fields'),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Save tracking settings' }),
    );
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith(
        'ReplaceFieldHistoryConfiguration',
        {
          objectId,
          input: { enabled: false, fieldIds: [fieldId], expectedRevision: '4' },
        },
      ),
    );
  });

  it('loads on opening, displays exact values, and sends filters and keyset cursor to the backend', async () => {
    const { requests, client } = mount(
      <LeadFieldHistory objectId={objectId} recordId={recordId} />,
      () => ({ inconnectFieldHistory: page }),
    );
    expect(requests).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Field change history'));
    expect(await screen.findByText('987654321012345678')).toBeInTheDocument();
    expect(screen.getByText('Null value')).toBeInTheDocument();
    expect(screen.getByText('Member A')).toBeInTheDocument();
    expect(screen.getByText(/operation-fixture/)).toBeInTheDocument();
    expect(JSON.stringify(client.cache.extract())).not.toContain(
      '987654321012345678',
    );
    fireEvent.change(screen.getByLabelText('Field'), {
      target: { value: fieldId },
    });
    fireEvent.change(screen.getByLabelText('Actor'), {
      target: { value: 'Member A' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('GetFieldHistory', {
        objectId,
        recordId,
        filter: { fieldId, actor: 'Member A' },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('GetFieldHistory', {
        objectId,
        recordId,
        filter: { fieldId, actor: 'Member A', beforeId: '100' },
      }),
    );
  });

  it('renders authorized Owner and SELECT labels while retaining precise values', () => {
    mount(
      <>
        <FieldHistoryValue value={recordId} label="Owner A" type="RELATION" />
        <FieldHistoryValue value="PENDING" label="Pending" type="SELECT" />
        <FieldHistoryValue
          value="9007199254740993.12345"
          label={null}
          type="NUMERIC"
        />
        <FieldHistoryValue value="" label={null} type="TEXT" />
      </>,
      () => ({}),
    );
    expect(screen.getByText('Owner A')).toHaveAttribute('title', recordId);
    expect(screen.getByText('Pending')).toHaveAttribute('title', 'PENDING');
    expect(screen.getByText('9007199254740993.12345')).toBeInTheDocument();
    expect(screen.getByText('Empty text')).toBeInTheDocument();
  });

  it('distinguishes a creation value from an update starting at null', async () => {
    const update = {
      ...page.rows[0],
      id: '102',
      changeKind: 'UPDATE' as const,
      operationId: 'update-fixture',
      newValue: 'changed',
    };
    mount(<LeadFieldHistory objectId={objectId} recordId={recordId} />, () => ({
      inconnectFieldHistory: { ...page, rows: [update, ...page.rows] },
    }));
    fireEvent.click(screen.getByText('Field change history'));
    expect(await screen.findByText('Initial value')).toBeInTheDocument();
    expect(screen.getByText('Modification')).toBeInTheDocument();
    expect(screen.getAllByText('Null value')).toHaveLength(2);
  });
});
