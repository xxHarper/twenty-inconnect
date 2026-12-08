import { planSelectEnumRenames } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/action-handlers/field/utils/plan-select-enum-renames.util';

describe('editing existing SELECT options in place', () => {
  const original = [
    { id: 'one', value: 'FIRST' },
    { id: 'two', value: 'SECOND' },
  ];

  it('changes labels and colors without any enum operations', () => {
    const edited = original.map((option) => ({
      ...option,
      label: 'Label',
      color: 'blue',
    }));

    expect(planSelectEnumRenames(original, edited)).toEqual([]);
  });

  it('renames a stored value in place when the option ID is unchanged', () => {
    expect(
      planSelectEnumRenames(original, [
        { id: 'one', value: 'RENAMED' },
        original[1],
      ]),
    ).toEqual([{ oldValue: 'FIRST', newValue: 'RENAMED' }]);
  });

  it('keeps structural alterations and ambiguous identities on the existing rebuild path', () => {
    expect(planSelectEnumRenames(original, original.slice(0, 1))).toBeNull();
    expect(planSelectEnumRenames(original, [...original].reverse())).toBeNull();
    expect(
      planSelectEnumRenames(original, [
        { id: 'one', value: 'SECOND' },
        { id: 'two', value: 'THIRD' },
      ]),
    ).toBeNull();
    expect(
      planSelectEnumRenames([{ value: 'LEGACY' }], [{ value: 'RENAMED' }]),
    ).toBeNull();
  });
});
