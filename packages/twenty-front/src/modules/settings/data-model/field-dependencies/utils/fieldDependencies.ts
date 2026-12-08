export type FieldDependencyPair = {
  controllerOptionKey: string;
  dependentOptionKey: string;
};

export type FieldDependency = {
  controllerFieldId: string;
  dependentFieldId: string;
  pairs: FieldDependencyPair[];
};

export type FieldDependencySet = {
  revision: string | null;
  dependencies: FieldDependency[];
};

export type FieldDependencyInput = FieldDependency[];

export const getFieldDependencyOptionKey = ({
  id,
  value,
}: {
  id?: string;
  value: string;
}) => (id ? `id:${id}` : `value:${value}`);

export const isFieldDependencyPairAllowed = (
  dependency: FieldDependency,
  controllerOptionKey: string | undefined,
  dependentOptionKey: string | undefined,
) =>
  dependency.pairs.some(
    (pair) =>
      pair.controllerOptionKey === controllerOptionKey &&
      pair.dependentOptionKey === dependentOptionKey,
  );
