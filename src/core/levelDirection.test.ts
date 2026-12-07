import { describe, expect, it } from 'vitest';
import { isCorrect } from './game';
import { inDirection } from './levelDirection';
import type { Level } from './types';

const level: Level = {
  id: 'l', name: 'L', worldId: 'w', week: 1, promptLanguage: 'en', answerLanguage: 'sv',
  words: [{ id: 'a', prompt: 'house', answers: ['hus', 'hem'] }],
};

describe('levelDirection', () => {
  it('keeps the level as is when not reversed', () => {
    expect(inDirection(level, false)).toBe(level);
  });

  it('swaps languages and words when reversed', () => {
    const r = inDirection(level, true);
    expect(r.promptLanguage).toBe('sv');
    expect(r.answerLanguage).toBe('en');
    expect(r.words[0]!.prompt).toBe('hus');
    expect(isCorrect(r.words[0]!, 'house')).toBe(true);
    expect(r.words[0]!.id).not.toBe('a');
  });
});
