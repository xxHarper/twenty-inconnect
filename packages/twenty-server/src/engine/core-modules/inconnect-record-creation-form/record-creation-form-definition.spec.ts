import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { type CommercialProcessDefinition } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import {
  type CreationFields,
  isCreationField,
  validateCreationForm,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-definition';
import { readLiteralDefault } from 'src/engine/core-modules/inconnect-commercial-process/commercial-initial-state';
import {
  hashCreationInput,
  isCreationValue,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-input';

const field = (
  id: string,
  values: Partial<CreationFields[number]> = {},
): CreationFields[number] => ({
  id,
  name: id,
  type: FieldMetadataType.TEXT,
  isActive: true,
  isSystem: false,
  isSystemSideEffect: false,
  isUIEditable: true,
  isNullable: true,
  defaultValue: null,
  options: null,
  settings: null,
  relationTargetObjectMetadataId: null,
  ...values,
});

const settings = {
  fields: [
    field('label'),
    field('number', { isNullable: false }),
    field('inactive', { isActive: false }),
  ],
  fieldIds: ['number', 'label'],
  rules: [],
  dependencies: [],
  process: null,
};

describe('record creation form definition', () => {
  it('accepts ordered stable IDs and rejects duplicate, foreign and inactive references', () => {
    expect(() => validateCreationForm(settings)).not.toThrow();
    for (const id of ['number', 'other', 'inactive']) {
      expect(() =>
        validateCreationForm({ ...settings, fieldIds: ['number', id] }),
      ).toThrow();
    }
  });

  it('requires a selected editor for a nonnullable field without a usable default', () => {
    expect(() =>
      validateCreationForm({ ...settings, fieldIds: ['label'] }),
    ).toThrow('Include every required field');
    expect(() =>
      validateCreationForm({
        ...settings,
        fields: [
          field('label'),
          field('number', { isNullable: false, defaultValue: "'ISO-000001'" }),
        ],
        fieldIds: ['label'],
      }),
    ).not.toThrow();
  });

  it('excludes inverse relationships and internal fields', () => {
    expect(
      isCreationField(
        field('lead', {
          type: FieldMetadataType.RELATION,
          settings: { relationType: RelationType.MANY_TO_ONE },
          relationTargetObjectMetadataId: 'target',
        }),
      ),
    ).toBe(true);
    expect(
      isCreationField(
        field('leads', {
          type: FieldMetadataType.RELATION,
          settings: { relationType: RelationType.ONE_TO_MANY },
          relationTargetObjectMetadataId: 'target',
        }),
      ),
    ).toBe(false);
    expect(
      isCreationField(field('computed', { isSystemSideEffect: true })),
    ).toBe(false);
  });

  it('keep defaults separate from literal empty values and SQL expressions', () => {
    expect(readLiteralDefault("''")).toBe('');
    expect(readLiteralDefault("'Pendiente'")).toBe('Pendiente');
    expect(readLiteralDefault('now()')).toBeUndefined();
    expect(readLiteralDefault(false)).toBe(false);
  });

  it('reserves commercial fields and verifies starting defaults without imposing discard-only fields', () => {
    const select = (id: string, values: string[], defaultValue: string) =>
      field(id, {
        type: FieldMetadataType.SELECT,
        defaultValue,
        options: values.map((value, position) => ({
          id: value,
          value,
          label: value,
          position,
          color: 'blue',
        })),
      });
    const stage = select('stage', ['OPEN', 'NEXT', 'WON', 'LOST'], "'OPEN'");
    const phase = select('phase', ['QUEUE', 'AFTER'], "'QUEUE'");
    const commercial = {
      ...settings,
      fields: [...settings.fields, stage, phase, field('notes')],
      process: {
        stageFieldId: 'stage',
        phaseFieldId: 'phase',
        completedOptionKey: 'id:WON',
        discardedOptionKey: 'id:LOST',
        contactRequirements: { enabled: true, originStageOptionKey: 'id:OPEN' },
      } as CommercialProcessDefinition,
      dependencies: [
        {
          controllerFieldId: 'stage',
          dependentFieldId: 'phase',
          pairs: [
            { controllerOptionKey: 'id:OPEN', dependentOptionKey: 'id:QUEUE' },
            { controllerOptionKey: 'id:NEXT', dependentOptionKey: 'id:AFTER' },
          ],
        },
      ],
      rules: [
        {
          fieldId: 'notes',
          visibility: 'always' as const,
          required: 'when' as const,
          condition: { controllerFieldId: 'stage', optionKey: 'id:LOST' },
        },
      ],
    };

    expect(() => validateCreationForm(commercial)).not.toThrow();
    expect(() =>
      validateCreationForm({
        ...commercial,
        fieldIds: [...commercial.fieldIds, 'stage'],
      }),
    ).toThrow();
    expect(() =>
      validateCreationForm({
        ...commercial,
        fields: [
          ...settings.fields,
          { ...stage, defaultValue: "'NEXT'" },
          { ...phase, defaultValue: "'AFTER'" },
          field('notes'),
        ],
      }),
    ).toThrow('valid commercial starting stage and phase');
  });
});

describe('record creation form input', () => {
  it('uses the same retry hash for identical JSON and distinguishes explicit empty values and revision', () => {
    expect(
      hashCreationInput('1', {
        label: 'RC-01',
        email: { primaryEmail: '', additionalEmails: [] },
      }),
    ).toBe(
      hashCreationInput('1', {
        email: { additionalEmails: [], primaryEmail: '' },
        label: 'RC-01',
      }),
    );
    expect(hashCreationInput('1', {})).not.toBe(
      hashCreationInput('1', { lead: null }),
    );
    expect(hashCreationInput('1', {})).not.toBe(hashCreationInput('2', {}));
  });

  it('preserves the metadata maximum for primary and additional phone numbers', () => {
    const phones = field('phone', {
      type: FieldMetadataType.PHONES,
      settings: { maxNumberOfValues: 1 },
    });
    expect(
      isCreationValue(phones, {
        primaryPhoneNumber: '5512345678',
        additionalPhones: null,
      }),
    ).toBe(true);
    expect(
      isCreationValue(phones, {
        primaryPhoneNumber: '5512345678',
        additionalPhones: [
          { number: '5512345679', callingCode: '+52', countryCode: 'MX' },
        ],
      }),
    ).toBe(false);
  });

  it('accepts a relation UUID and rejects caller-supplied nested writes', () => {
    const relation = field('relation', { type: FieldMetadataType.RELATION });
    expect(
      isCreationValue(relation, '068042e5-44b8-4f2d-8b0f-5d2e50fe262d'),
    ).toBe(true);
    expect(
      isCreationValue(relation, { connect: { where: { name: 'target' } } }),
    ).toBe(false);
    expect(isCreationValue(relation, null)).toBe(true);
  });
});
