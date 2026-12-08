import { describe, expect, it } from 'vitest';
import { difficultySettings, MAX_DIFFICULTY, unlockedDifficulty } from './difficulty';

describe('difficulty', () => {
  it('level 1 is the baseline and each level is harder but pays more', () => {
    const base = difficultySettings(1);
    expect(base).toMatchObject({ speedMultiplier: 1, spawnInterval: 6, maxEnemies: 3, goldMultiplier: 1 });
    for (let d = 2; d <= MAX_DIFFICULTY; d++) {
      const a = difficultySettings(d - 1);
      const b = difficultySettings(d);
      expect(b.speedMultiplier).toBeGreaterThan(a.speedMultiplier);
      expect(b.spawnInterval).toBeLessThan(a.spawnInterval);
      expect(b.goldMultiplier).toBeGreaterThan(a.goldMultiplier);
    }
  });

  it('unlocks one difficulty at a time, capped at the max', () => {
    expect(unlockedDifficulty(0)).toBe(1);
    expect(unlockedDifficulty(3)).toBe(4);
    expect(unlockedDifficulty(10)).toBe(11);
    expect(unlockedDifficulty(25)).toBe(MAX_DIFFICULTY);
    expect(MAX_DIFFICULTY).toBe(20);
  });
});
