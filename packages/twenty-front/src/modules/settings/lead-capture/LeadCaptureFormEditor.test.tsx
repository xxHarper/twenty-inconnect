import { LeadCaptureFormEditor } from '@/settings/lead-capture/LeadCaptureFormEditor';
import { type LeadCaptureSettingsData } from '@/settings/lead-capture/leadCaptureApi';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('@linaria/react', () => ({
  styled: new Proxy({}, { get: (_target, tag) => () => tag }),
}));

jest.mock('@/settings/lead-capture/leadCaptureApi', () => ({
  leadCaptureApi: { preview: jest.fn() },
}));

jest.mock('twenty-ui/input', () => ({
  Button: ({
    title,
    onClick,
    type,
    disabled,
  }: {
    title: string;
    onClick?: () => void;
    type?: 'button' | 'submit';
    disabled?: boolean;
  }) => (
    <button type={type ?? 'button'} onClick={onClick} disabled={disabled}>
      {title}
    </button>
  ),
}));

const settings: LeadCaptureSettingsData = {
  accounts: [],
  pages: [],
  forms: [],
  teams: [{ id: 'team', name: 'Edenred' }],
  members: [],
  fields: [
    {
      id: 'source',
      label: 'Source',
      type: 'SELECT',
      options: [{ label: 'Meta', value: 'META' }],
    },
  ],
  unit: {
    label: 'Business unit',
    type: 'SELECT',
    options: [{ label: 'Edenred', value: 'EDENRED' }],
  },
  historicalEnabled: false,
  historicalRuns: [],
};

const form = {
  id: '123',
  status: 'ACTIVE',
  name: 'Edenred',
  questions: [
    { key: 'phone', label: 'Phone', type: 'PHONE' },
    { key: 'campaign', label: 'Campaign', type: 'CUSTOM' },
  ],
};

describe('Lead Capture mapping form', () => {
  beforeEach(() => i18n.loadAndActivate({ locale: 'en', messages: {} }));

  it('publishes the configured question, fallback, unit and Round Robin team', () => {
    const save = jest.fn();
    render(
      <I18nProvider i18n={i18n}>
        <LeadCaptureFormEditor
          settings={settings}
          form={form}
          busy={false}
          canActivate
          onSave={save}
          onError={jest.fn()}
        />
      </I18nProvider>,
    );

    fireEvent.change(screen.getByLabelText('Primary phone question'), {
      target: { value: 'phone' },
    });
    fireEvent.change(screen.getByLabelText('Business unit'), {
      target: { value: 'EDENRED' },
    });
    fireEvent.change(screen.getByLabelText('Assignment'), {
      target: { value: 'ROUND_ROBIN' },
    });
    fireEvent.change(screen.getByLabelText('Commercial team'), {
      target: { value: 'team' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }));
    fireEvent.change(screen.getByLabelText('Lead field'), {
      target: { value: 'source' },
    });
    fireEvent.change(screen.getByLabelText('Question', { exact: true }), {
      target: { value: 'campaign' },
    });
    fireEvent.change(screen.getByLabelText('Default if unanswered'), {
      target: { value: 'META' },
    });
    fireEvent.click(screen.getByLabelText('Activate this form'));
    fireEvent.click(screen.getByRole('button', { name: 'Save configuration' }));

    expect(save).toHaveBeenCalledWith(
      {
        identityQuestion: 'phone',
        unit: 'EDENRED',
        assignee: { kind: 'ROUND_ROBIN', teamId: 'team' },
        mappings: [
          { fieldId: 'source', question: 'campaign', fallback: 'META' },
        ],
      },
      true,
    );
  });

  it('shows unmapped custom questions and saves a metadata mapping on an existing revision', () => {
    const save = jest.fn();
    const extended = {
      ...settings,
      fields: [
        ...settings.fields,
        { id: 'lead-id', label: 'Meta Lead ID', type: 'TEXT', options: [] },
      ],
    };
    render(
      <I18nProvider i18n={i18n}>
        <LeadCaptureFormEditor
          settings={extended}
          form={form}
          busy={false}
          canActivate
          saved={{
            id: 'saved',
            name: form.name,
            pageId: '10',
            formId: form.id,
            active: true,
            revision: '2',
            scanThrough: null,
            scanError: null,
            configuration: {
              identityQuestion: 'phone',
              unit: 'EDENRED',
              assignee: { kind: 'ROUND_ROBIN', teamId: 'team' },
              mappings: [{ fieldId: 'source', fixed: 'META' }],
            },
          }}
          onSave={save}
          onError={jest.fn()}
        />
      </I18nProvider>,
    );
    expect(
      screen.getByLabelText('Campaign', { exact: true }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }));
    fireEvent.change(screen.getAllByLabelText('Lead field')[1], {
      target: { value: 'lead-id' },
    });
    fireEvent.change(screen.getAllByLabelText('Value source')[1], {
      target: { value: 'META' },
    });
    fireEvent.change(screen.getByLabelText('Meta field'), {
      target: { value: 'leadId' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save configuration' }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        mappings: [
          { fieldId: 'source', fixed: 'META' },
          { fieldId: 'lead-id', meta: 'leadId' },
        ],
      }),
      true,
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Remove mapping' })[0],
    );
    expect(screen.getByRole('button', { name: 'Add mapping' })).toBeEnabled();
  });

  it('disallows activation before the page subscription is ready', () => {
    render(
      <I18nProvider i18n={i18n}>
        <LeadCaptureFormEditor
          settings={settings}
          form={form}
          busy={false}
          canActivate={false}
          onSave={jest.fn()}
          onError={jest.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByLabelText('Activate this form')).toBeDisabled();
  });
});
