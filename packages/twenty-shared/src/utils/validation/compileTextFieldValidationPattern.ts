export const TEXT_FIELD_VALIDATION_PATTERN_MAX_LENGTH = 256;
export const TEXT_FIELD_VALIDATION_MESSAGE_MAX_LENGTH = 240;
export const TEXT_FIELD_VALIDATION_VALUE_MAX_LENGTH = 1024;

const MAX_REPEAT = 64;

export const compileTextFieldValidationPattern = (
  pattern: string,
): RegExp | null => {
  if (!pattern || pattern.length > TEXT_FIELD_VALIDATION_PATTERN_MAX_LENGTH) {
    return null;
  }

  // Only individual atoms can repeat, and only a fixed number of times.
  // One non-repeating group permits alternatives without multiplying branches.
  const atom =
    /(?:\[(?:\\[dDwWsS\\\][\-^]|[^\\\][\r\n])+\]|\\[dDwWsS.^$*+?()[\]{}|\\/]|[^\\()[\]{}|^$*+?\r\n])(?:\{([1-9][0-9]?)\})?/uy;
  let index = pattern.startsWith('^') ? 1 : 0;
  let hasGroup = false;
  let insideGroup = false;
  let hasAtom = false;

  while (index < pattern.length) {
    const character = pattern[index];

    if (character === '$' && index === pattern.length - 1) {
      break;
    }

    if (character === '(' && !hasGroup) {
      hasGroup = true;
      insideGroup = true;
      hasAtom = false;
      index += pattern.startsWith('(?:', index) ? 3 : 1;
      continue;
    }

    if (character === ')' && insideGroup && hasAtom) {
      insideGroup = false;
      index++;
      continue;
    }

    if (character === '|' && hasAtom) {
      hasAtom = false;
      index++;
      continue;
    }

    atom.lastIndex = index;
    const match = atom.exec(pattern);

    if (!match || Number(match[1] ?? 1) > MAX_REPEAT) {
      return null;
    }

    hasAtom = true;
    index = atom.lastIndex;
  }

  if (insideGroup || !hasAtom) {
    return null;
  }

  try {
    return new RegExp(`^(?:${pattern})$(?![\\s\\S])`, 'u');
  } catch {
    return null;
  }
};
