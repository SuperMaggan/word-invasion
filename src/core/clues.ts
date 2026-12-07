/**
 * Builds a hint for an answer by revealing its first letters. The higher the
 * house level (1-10), the more of the answer is revealed; never all of it.
 */
export function buildClue(answer: string, houseLevel: number, maxLevel = 10): string {
  const letters = [...answer];
  const letterCount = letters.filter((c) => c !== ' ').length;
  const reveal = Math.min(letterCount - 1, Math.ceil((letterCount * houseLevel) / (maxLevel + 2)));
  let shown = 0;
  return letters
    .map((c) => {
      if (c === ' ') return ' ';
      return shown++ < reveal ? c : '_';
    })
    .join(' ');
}
