import { describe, expect, it } from 'vitest';
import { createProfile } from './game';
import { commitRun, emptyRun, hardestWords, recordKill, recordMiss } from './stats';
import type { Word } from './types';

const a: Word = { id: 'a', prompt: 'house', answers: ['hus'] };
const b: Word = { id: 'b', prompt: 'water', answers: ['vatten'] };

describe('stats', () => {
  it('folds runs into word and level statistics and ranks the hardest words', () => {
    const run = emptyRun();
    recordKill(run, a);
    recordMiss(run, b);
    recordMiss(run, b);
    run.wrongEntries = 1;
    let p = commitRun(createProfile('p', 'P'), 'l', [a, b], run, true);
    p = commitRun(p, 'l', [a, b], run, false);
    expect(p.stats!.levels.l).toMatchObject({ plays: 2, wins: 1, kills: 2, misses: 4, wrongEntries: 2 });
    const hardest = hardestWords(p);
    expect(hardest.map((w) => w.prompt)).toEqual(['water']);
    expect(hardest[0]).toMatchObject({ misses: 4, missRate: 1 });
  });
});