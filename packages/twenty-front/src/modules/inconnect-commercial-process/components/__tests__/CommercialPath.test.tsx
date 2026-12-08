import {
  ApolloClient,
  ApolloLink,
  gql,
  InMemoryCache,
  Observable,
} from '@apollo/client';
import { ApolloProvider, useQuery } from '@apollo/client/react';
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Provider } from 'jotai';
import { type ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { FieldMetadataType } from 'twenty-shared/types';

import { CommercialPath } from '@/inconnect-commercial-process/components/CommercialPath';
import { useRefreshCommercialRecordPage } from '@/inconnect-commercial-process/hooks/useRefreshCommercialRecordPage';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

const mockRecordPageQuery = gql`
  query FindOneLead($objectRecordId: UUID!) {
    lead(filter: { id: { eq: $objectRecordId } }) {
      id
      stage
      phase
      description
      folios {
        edges {
          node {
            id
            name
          }
        }
      }
    }
  }
`;
const mockDefinition = {
  stageFieldId: 'stage',
  phaseFieldId: 'phase',
  folioObjectId: 'folio',
};
let mockCoreClient: ApolloClient;
let mockConfirm: () => void;

jest.mock('@/inconnect-commercial-process/hooks/useCommercialProcess', () => ({
  useCommercialProcess: () => ({
    configuration: { definition: mockDefinition },
  }),
}));
jest.mock('@/object-metadata/hooks/useApolloCoreClient', () => ({
  useApolloCoreClient: () => mockCoreClient,
}));
jest.mock('@/object-metadata/hooks/useObjectMetadataItems', () => ({
  useObjectMetadataItems: () => ({ objectMetadataItems: [] }),
}));
jest.mock('@/object-record/hooks/useFindOneRecordQuery', () => ({
  useFindOneRecordQuery: () => ({ findOneRecordQuery: mockRecordPageQuery }),
}));
jest.mock(
  '@/object-record/record-show/graphql/operations/factories/findOneRecordForShowPageOperationSignatureFactory',
  () => ({
    buildFindOneRecordForShowPageOperationSignature: () => ({ fields: {} }),
  }),
);
jest.mock('@/ui/layout/modal/hooks/useModal', () => ({
  useModal: () => ({ openModal: jest.fn(), closeModal: jest.fn() }),
}));
jest.mock(
  '@/inconnect-commercial-process/components/CommercialTransitionModal',
  () => ({
    CommercialTransitionModal: ({ onSaved }: { onSaved: () => void }) => (
      <div role="dialog">
        <button
          type="button"
          onClick={() => {
            mockConfirm();
            onSaved();
          }}
        >
          Confirm transition
        </button>
      </div>
    ),
  }),
);
jest.mock('twenty-ui/input', () => ({
  Button: ({ title, ...props }: ComponentProps<'button'>) => (
    <button {...props}>{title}</button>
  ),
}));
jest.mock('twenty-ui/data-display', () => ({
  Tag: ({ text }: { text: string }) => <span>{text}</span>,
}));

const base = getTestEnrichedObjectMetadataItemsMock()[0];
const option = (id: string, label: string, position: number) => ({
  id,
  label,
  position,
  value: id.toUpperCase(),
  color: 'blue' as const,
});
const fields = [
  {
    ...base.fields[0],
    id: 'stage',
    name: 'stage',
    type: FieldMetadataType.SELECT,
    options: [option('open', 'Open', 0), option('won', 'Completed', 1)],
  },
  {
    ...base.fields[0],
    id: 'phase',
    name: 'phase',
    type: FieldMetadataType.SELECT,
    options: [option('queue', 'Queue', 0), option('signed', 'With Folio', 1)],
  },
];
const object = {
  ...base,
  nameSingular: 'lead',
  fields,
  readableFields: fields,
};
const i18n = setupI18n({ locale: 'en', messages: { en: {} } });

const RecordSurface = ({ recordId }: { recordId: string }) => {
  const { data } = useQuery<{
    lead: {
      stage: string;
      phase: string;
      description: string;
      folios: { edges: { node: { id: string; name: string } }[] };
    };
  }>(mockRecordPageQuery, {
    client: mockCoreClient,
    variables: { objectRecordId: recordId },
  });

  return (
    <section aria-label={recordId}>
      <div>
        {data?.lead.stage} / {data?.lead.phase}
      </div>
      {data?.lead.stage === 'OPEN' && <div>{data.lead.description}</div>}
      {data?.lead.folios.edges.map(({ node }) => (
        <div key={node.id}>{node.name}</div>
      ))}
    </section>
  );
};

it('refetches the authorized relation, fields and visible history for the saved record alone', async () => {
  let saved = false;
  mockConfirm = () => {
    saved = true;
  };
  const detailReads: string[] = [];
  const historyReads: boolean[] = [];
  const stateReads: boolean[] = [];
  mockCoreClient = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const recordId = operation.variables.objectRecordId;
          detailReads.push(recordId);
          const updated = saved && recordId === 'lead-test';
          const data = {
            id: recordId,
            __typename: 'Lead',
            stage: updated ? 'WON' : 'OPEN',
            phase: updated ? 'SIGNED' : 'QUEUE',
            description: 'Visible only before the new stage',
            folios: {
              edges: updated
                ? [
                    {
                      node: {
                        __typename: 'Folio',
                        id: 'folio-test',
                        name: 'ISO-123456',
                      },
                    },
                  ]
                : [],
            },
          };
          observer.next({ data: { lead: data } });
          observer.complete();
        }),
    ),
  });
  const metaClient = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          if (operation.operationName === 'GetCommercialRecordState') {
            stateReads.push(saved);
            observer.next({
              data: {
                inconnectCommercialRecordState: {
                  version: saved ? 'after' : 'before',
                  stage: saved ? 'WON' : 'OPEN',
                  phase: saved ? 'SIGNED' : 'QUEUE',
                  values: {},
                  canEdit: true,
                },
              },
            });
          } else if (
            operation.operationName === 'GetCommercialTransitionHistory'
          ) {
            historyReads.push(saved);
            observer.next({
              data: {
                inconnectCommercialTransitionHistory: saved
                  ? [
                      {
                        attemptId: 'attempt-r1',
                        actorId: 'operator-test',
                        appliedAt: '2026-12-04T12:00:00.000Z',
                        previousStage: 'OPEN',
                        previousStageKey: null,
                        previousPhase: 'QUEUE',
                        previousPhaseKey: null,
                        stage: 'WON',
                        stageKey: 'id:won',
                        phase: 'SIGNED',
                        phaseKey: 'id:signed',
                        folioId: 'folio-test',
                      },
                    ]
                  : [],
              },
            });
          }
          observer.complete();
        }),
    ),
  });
  render(
    <Provider>
      <ApolloProvider client={metaClient}>
        <I18nProvider i18n={i18n}>
          <MemoryRouter
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          >
            <CommercialPath object={object} recordId="lead-test" />
            <RecordSurface recordId="lead-test" />
            <RecordSurface recordId="other-record" />
          </MemoryRouter>
        </I18nProvider>
      </ApolloProvider>
    </Provider>,
  );
  const left = within(screen.getByRole('region', { name: 'lead-test' }));
  const unrelated = within(
    screen.getByRole('region', { name: 'other-record' }),
  );
  await left.findByText('OPEN / QUEUE');
  await unrelated.findByText('OPEN / QUEUE');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show transition history' }),
  );
  await screen.findByText('No transitions yet.');
  fireEvent.click(
    screen.getByRole('button', { name: 'Change stage and phase' }),
  );
  expect(left.queryByText('ISO-123456')).not.toBeInTheDocument();
  expect(detailReads.filter((id) => id === 'lead-test')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm transition' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(await left.findByText('ISO-123456')).toBeInTheDocument();
  expect(left.getAllByText('ISO-123456')).toHaveLength(1);
  expect(left.getByText('WON / SIGNED')).toBeInTheDocument();
  expect(
    left.queryByText('Visible only before the new stage'),
  ).not.toBeInTheDocument();
  expect(screen.getByText('With Folio', { exact: true })).toBeInTheDocument();
  expect(
    await screen.findByText(/Open · Queue → Completed · With Folio/),
  ).toBeInTheDocument();
  expect(detailReads.filter((id) => id === 'lead-test')).toHaveLength(2);
  expect(detailReads.filter((id) => id === 'other-record')).toHaveLength(1);
  expect(stateReads).toEqual([false, true]);
  expect(historyReads).toEqual([false, true]);
});

it('completes the record refresh when a second surface closes during the read', async () => {
  let saved = false;
  let completeRefresh: (() => void) | undefined;
  mockCoreClient = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable((observer) => {
          const complete = () => {
            observer.next({
              data: {
                lead: {
                  __typename: 'Lead',
                  id: 'same-lead',
                  stage: 'WON',
                  phase: 'SIGNED',
                  description: '',
                  folios: {
                    edges: saved
                      ? [
                          {
                            node: {
                              __typename: 'Folio',
                              id: 'new-folio',
                              name: 'ISO-123456',
                            },
                          },
                        ]
                      : [],
                  },
                },
              },
            });
            observer.complete();
          };
          if (saved) {
            completeRefresh = complete;
          } else {
            complete();
          }
        }),
    ),
  });
  const watch = () =>
    mockCoreClient.watchQuery({
      query: mockRecordPageQuery,
      variables: { objectRecordId: 'same-lead' },
    });
  const recordPage = watch();
  const pageObserver = recordPage.subscribe(() => undefined);
  const panelObserver = watch().subscribe(() => undefined);

  try {
    await waitFor(() =>
      expect(recordPage.getCurrentResult().data).toBeDefined(),
    );
    const { result } = renderHook(() =>
      useRefreshCommercialRecordPage(object, 'same-lead'),
    );
    saved = true;
    const refresh = result.current();
    await waitFor(() => expect(completeRefresh).toBeDefined());
    panelObserver.unsubscribe();
    completeRefresh?.();

    await expect(refresh).resolves.toBeDefined();
    expect(recordPage.getCurrentResult().data).toMatchObject({
      lead: { folios: { edges: [{ node: { id: 'new-folio' } }] } },
    });
  } finally {
    panelObserver.unsubscribe();
    pageObserver.unsubscribe();
    mockCoreClient.stop();
  }
});
