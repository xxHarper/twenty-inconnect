type SelectOption = { id?: string; value: string };

export const planSelectEnumRenames = (
  previous: readonly SelectOption[],
  next: readonly SelectOption[],
): { oldValue: string; newValue: string }[] | null => {
  if (previous.length !== next.length) {
    return null;
  }

  const previousValues = new Set(previous.map((option) => option.value));
  const renames: { oldValue: string; newValue: string }[] = [];

  for (const [index, option] of previous.entries()) {
    const replacement = next[index];

    if (
      option.id !== replacement.id ||
      (!option.id && option.value !== replacement.value)
    ) {
      return null;
    }

    if (option.value !== replacement.value) {
      if (previousValues.has(replacement.value)) {
        return null;
      }

      renames.push({ oldValue: option.value, newValue: replacement.value });
    }
  }

  return renames;
};
