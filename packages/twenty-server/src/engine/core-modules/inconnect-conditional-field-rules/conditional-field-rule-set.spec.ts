import { FieldMetadataType } from 'twenty-shared/types';

import { parseConditionalFieldRules } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';

const control = {
  id: 'control',
  name: 'stage',
  type: FieldMetadataType.SELECT,
  isActive: true,
  isSystem: false,
  options: [
    {
      id: 'discarded',
      value: 'DISCARDED',
      label: 'Removed',
      color: 'gray' as const,
      position: 0,
    },
    { value: 'NEW', label: 'New', color: 'blue' as const, position: 1 },
  ],
};
const note = {
  id: 'note',
  name: 'description',
  type: FieldMetadataType.TEXT,
  isActive: true,
  isSystem: false,
  options: null,
};
const fields = [control, note];
const conditional = {
  fieldId: note.id,
  required: 'when',
  visibility: 'when',
  condition: { controllerFieldId: control.id, optionKey: 'id:discarded' },
};

describe('conditional field rules', () => {
  it('persists the field and option identities without storing labels or colors', () => {
    expect(parseConditionalFieldRules([conditional], fields)).toEqual([
      conditional,
    ]);
    expect(
      parseConditionalFieldRules(
        [
          {
            ...conditional,
            condition: {
              controllerFieldId: control.id,
              optionKey: 'value:NEW',
            },
          },
        ],
        fields,
      ),
    ).toHaveLength(1);
  });

  it('can require a field in every state or remove the rule entirely', () => {
    const optional = {
      fieldId: note.id,
      required: 'optional',
      visibility: 'always',
      condition: null,
    };
    const required = { ...optional, required: 'always' };

    expect(parseConditionalFieldRules([required], fields)).toEqual([required]);
    expect(parseConditionalFieldRules([optional], fields)).toEqual([]);
  });

  it.each(
    [
      [{ ...conditional, fieldId: 'other-object-field' }],
      [
        {
          ...conditional,
          condition: {
            controllerFieldId: 'other-object-field',
            optionKey: 'id:discarded',
          },
        },
      ],
      [
        {
          ...conditional,
          condition: { controllerFieldId: control.id, optionKey: 'id:gone' },
        },
      ],
      [{ ...conditional, required: 'always' }],
      [{ ...conditional, fieldId: control.id }],
      [conditional, conditional],
    ].map((candidate) => ({ candidate })),
  )('rejects unsupported or contradictory rules', ({ candidate }) => {
    expect(() => parseConditionalFieldRules(candidate, fields)).toThrow();
  });

  it('does not use inactive fields or a field that can itself be hidden as a controller', () => {
    expect(() =>
      parseConditionalFieldRules(
        [conditional],
        [{ ...control, isActive: false }, note],
      ),
    ).toThrow();
    const another = { ...control, id: 'another', name: 'another' };
    expect(() =>
      parseConditionalFieldRules(
        [
          conditional,
          {
            ...conditional,
            fieldId: control.id,
            condition: {
              controllerFieldId: another.id,
              optionKey: 'id:discarded',
            },
          },
        ],
        [control, note, another],
      ),
    ).toThrow();
  });
});
