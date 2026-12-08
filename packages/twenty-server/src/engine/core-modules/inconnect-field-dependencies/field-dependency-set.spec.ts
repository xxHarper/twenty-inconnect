import { FieldMetadataType } from 'twenty-shared/types';

import {
  InvalidFieldDependencyError,
  validateFieldDependencies,
} from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';

const field = (id: string, isActive = true) => ({
  id,
  type: FieldMetadataType.SELECT,
  isActive,
  options: [
    {
      id: `${id}-option`,
      value: 'FIRST',
      label: 'First',
      color: 'blue' as const,
      position: 0,
    },
    { value: 'LEGACY', label: 'Legacy', color: 'gray' as const, position: 1 },
  ],
});

const rule = (controllerFieldId: string, dependentFieldId: string) => ({
  controllerFieldId,
  dependentFieldId,
  pairs: [
    {
      controllerOptionKey: `id:${controllerFieldId}-option`,
      dependentOptionKey: `id:${dependentFieldId}-option`,
    },
    {
      controllerOptionKey: 'value:LEGACY',
      dependentOptionKey: `id:${dependentFieldId}-option`,
    },
  ],
});

describe('field dependency publication', () => {
  const fields = ['A', 'B', 'C', 'D'].map((id) => field(id));

  it('accepts several values for the same option and several dependents for one controller', () => {
    const rules = [rule('A', 'B'), rule('A', 'C')];

    expect(validateFieldDependencies(rules, fields)).toEqual(rules);
  });

  it('retains the pair when option labels or colors change', () => {
    const changed = fields.map((item) => ({
      ...item,
      options: item.options.map((option) => ({
        ...option,
        label: 'Renamed',
        color: 'red' as const,
      })),
    }));

    expect(validateFieldDependencies([rule('A', 'B')], changed)).toEqual([
      rule('A', 'B'),
    ]);
  });

  it.each(
    [
      [rule('A', 'A')],
      [rule('A', 'B'), rule('B', 'A')],
      [rule('A', 'B'), rule('B', 'C')],
      [rule('A', 'C'), rule('B', 'C')],
      [rule('A', 'foreign-field')],
    ].map((rules) => [rules]),
  )(
    'rejects self-dependencies, cycles, chains and fields outside the selected object',
    (rules) => {
      expect(() => validateFieldDependencies(rules, fields)).toThrow(
        InvalidFieldDependencyError,
      );
    },
  );

  it('rejects duplicates, option keys from another field, and inactive fields', () => {
    const invalidRule = rule('A', 'B');

    expect(() =>
      validateFieldDependencies(
        [
          {
            ...invalidRule,
            pairs: [invalidRule.pairs[0], invalidRule.pairs[0]],
          },
        ],
        fields,
      ),
    ).toThrow(InvalidFieldDependencyError);

    expect(() =>
      validateFieldDependencies(
        [
          {
            ...invalidRule,
            pairs: [
              {
                controllerOptionKey: 'id:C-option',
                dependentOptionKey: 'id:B-option',
              },
            ],
          },
        ],
        fields,
      ),
    ).toThrow(InvalidFieldDependencyError);

    expect(() =>
      validateFieldDependencies([invalidRule], [field('A'), field('B', false)]),
    ).toThrow(InvalidFieldDependencyError);
  });

  it('accepts a rule with no allowed non-null combination and supports removing the rule', () => {
    const emptyMatrix = { ...rule('A', 'B'), pairs: [] };

    expect(validateFieldDependencies([emptyMatrix], fields)).toEqual([
      emptyMatrix,
    ]);
    expect(validateFieldDependencies([], fields)).toEqual([]);
  });
});
