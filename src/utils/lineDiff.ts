export interface DiffPart {
  type: 'same' | 'removed' | 'added';
  text: string;
}

// Words, punctuation and the whitespace between them, so a diff never splits a word and a comma
// after a word doesn't make it a different word.
const tokenize = (text: string) => text.match(/\s+|[^\s.,;:!?"“”„()]+|[.,;:!?"“”„()]/g) ?? [];

/**
 * The changes from one line to another, word by word: the parts both have, the parts only the
 * first has (removed) and the parts only the second has (added). Removed parts come before the
 * added parts that replace them.
 */
export const diffWords = (before: string, after: string): DiffPart[] => {
  const a = tokenize(before);
  const b = tokenize(after);
  // lengths[i][j]: length of the longest common subsequence of a[i..] and b[j..].
  const lengths = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i][j] =
        a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const parts: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    const last = parts[parts.length - 1];
    if (last?.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push('same', a[i]);
      i += 1;
      j += 1;
    } else if (j >= b.length || (i < a.length && lengths[i + 1][j] >= lengths[i][j + 1])) {
      push('removed', a[i]);
      i += 1;
    } else {
      push('added', b[j]);
      j += 1;
    }
  }
  return parts;
};
