import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import {
  collectCreationValues,
  getCreationFieldState,
} from '@/record-creation-form/creationFormFields';
import { type ActiveCreationForm } from '@/record-creation-form/recordCreationFormApi';
import { FieldMetadataType } from '~/generated-metadata/graphql';

const select = (id: string, option: string) =>
  ({
    id,
    type: FieldMetadataType.SELECT,
    defaultValue: `'${option}'`,
    options: [
      { id: option, value: option, label: option, color: 'blue', position: 0 },
    ],
  }) as FieldMetadataItem;

const controller = select('controller', 'A');
const dependent = select('dependent', 'B');
const fields = [controller, dependent];
const form: ActiveCreationForm = {
  enabled: true,
  revision: '1',
  fieldIds: ['controller', 'dependent'],
  requiredIds: [],
  defaultFieldIds: ['controller', 'dependent'],
  dependencies: [
    {
      controllerFieldId: 'controller',
      dependentFieldId: 'dependent',
      pairs: [{ controllerOptionKey: 'id:A', dependentOptionKey: 'id:B' }],
    },
  ],
  rules: [
    {
      fieldId: 'dependent',
      visibility: 'when',
      required: 'when',
      condition: { controllerFieldId: 'controller', optionKey: 'id:A' },
    },
  ],
};

describe('creation form draft', () => {
  it('uses effective defaults to display conditional fields and options without serializing them', () => {
    expect(getCreationFieldState(dependent, form, fields, {})).toMatchObject({
      visible: true,
      required: true,
      value: 'B',
      options: dependent.options,
    });
    expect(collectCreationValues(fields, fields, form, {})).toEqual({});
  });

  it('honors explicit clear and drops hidden draft fields from the submitted values', () => {
    const draft = { controller: null, dependent: 'B' };
    expect(getCreationFieldState(dependent, form, fields, draft)).toMatchObject(
      {
        visible: false,
        required: false,
        options: [],
      },
    );
    expect(collectCreationValues(fields, fields, form, draft)).toEqual({
      controller: null,
    });
  });

  it('keeps a user-entered empty value distinct from omission', () => {
    expect(
      collectCreationValues(fields, fields, form, { dependent: '' }),
    ).toEqual({ dependent: '' });
  });
});
