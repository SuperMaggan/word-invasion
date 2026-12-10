import { describe, expect, it } from 'vitest';
import { buildClue } from './clues';

describe('buildClue', () => {
  it('reveals more letters at higher levels but never the whole answer', () => {
    expect(buildClue('vatten', 1)).toBe('v _ _ _ _ _');
    expect(buildClue('vatten', 6)).toBe('v a t _ _ _');
    expect(buildClue('vatten', 10)).toBe('v a t t e _');
  });

  it('keeps spaces and handles short answers', () => {
    expect(buildClue('hus', 10)).toBe('h u _');
    expect(buildClue('a b', 5)).toBe('a _ _'.replace('a _ _', 'a   _'));
    expect(buildClue('x', 10)).toBe('_');
  });

  it('reveals all but the last letter once the house level is high enough', () => {
    expect(buildClue('abcdefghijklmnopqrst', 12)).toBe('a b c d e f g h i j k l m n o p q r s _');
  });
});
