import {
  getFieldDependencyOptionKey,
  isFieldDependencyPairAllowed,
} from '@/settings/data-model/field-dependencies/utils/fieldDependencies';

const dependency = {
  controllerFieldId: 'first-field',
  dependentFieldId: 'second-field',
  pairs: [
    { controllerOptionKey: 'id:one', dependentOptionKey: 'id:common' },
    { controllerOptionKey: 'id:two', dependentOptionKey: 'id:common' },
    { controllerOptionKey: 'id:one', dependentOptionKey: 'id:exclusive' },
  ],
};

describe('available dependent SELECT options', () => {
  it('keeps a dependent value across compatible controller changes', () => {
    expect(
      isFieldDependencyPairAllowed(dependency, 'id:one', 'id:common'),
    ).toBe(true);
    expect(
      isFieldDependencyPairAllowed(dependency, 'id:two', 'id:common'),
    ).toBe(true);
    expect(
      isFieldDependencyPairAllowed(dependency, 'id:two', 'id:exclusive'),
    ).toBe(false);
  });

  it('allows no non-null options if the controller is absent', () => {
    expect(
      isFieldDependencyPairAllowed(dependency, undefined, 'id:common'),
    ).toBe(false);
  });

  it('uses an ID ahead of a legacy stored value', () => {
    expect(getFieldDependencyOptionKey({ id: 'common', value: 'FIRST' })).toBe(
      'id:common',
    );
    expect(
      getFieldDependencyOptionKey({ id: 'common', value: 'RENAMED' }),
    ).toBe('id:common');
    expect(getFieldDependencyOptionKey({ value: 'LEGACY' })).toBe(
      'value:LEGACY',
    );
  });
});
