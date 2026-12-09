import { describe, expect, it } from 'vitest';
import { addExp, characterTitle, ENEMY_EXP, levelProgress, playerLevel } from './experience';
import { createProfile } from './game';

describe('experience', () => {
  it('starts at level 1 and levels up as exp accumulates', () => {
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, needed: 10 });
    expect(levelProgress(5)).toMatchObject({ level: 1, into: 5 });
    expect(levelProgress(10)).toMatchObject({ level: 2, into: 0 });
    expect(levelProgress(1e6).level).toBeGreaterThan(10);
  });

  it('the easiest enemy gives 1 exp and harder ones more', () => {
    expect(ENEMY_EXP.crawler).toBe(1);
    expect(ENEMY_EXP.boss).toBeGreaterThan(ENEMY_EXP.golem);
    expect(ENEMY_EXP.hatchling).toBe(0);
  });

  it('titles the character N00b until a class is chosen', () => {
    const p = addExp(createProfile('p', 'P'), 23);
    expect(playerLevel(p)).toBe(2);
    expect(characterTitle(p)).toBe('N00b level 2');
    expect(characterTitle({ ...p, playerClass: 'chronomancer' })).toBe('Chronomancer level 2');
  });
});
