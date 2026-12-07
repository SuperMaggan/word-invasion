export const MAX_DIFFICULTY = 10;

export interface DifficultySettings {
  level: number;
  /** Multiplier on enemy movement speed. */
  speedMultiplier: number;
  /** Seconds between enemy spawns. */
  spawnInterval: number;
  /** Most enemies alive at once. */
  maxEnemies: number;
  /** Multiplier on gold earned per kill, the incentive for replaying. */
  goldMultiplier: number;
  /** Whether a boss arrives after all regular enemies are slain (every 5th difficulty). */
  boss: boolean;
  /** Hits needed to destroy the boss. */
  bossLives: number;
}

export function difficultySettings(level: number): DifficultySettings {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(level)));
  return {
    level: d,
    speedMultiplier: 1 + 0.15 * (d - 1),
    spawnInterval: 6 * (1 - 0.06 * (d - 1)),
    maxEnemies: 3 + Math.floor((d - 1) / 2),
    goldMultiplier: 1 + 0.2 * (d - 1),
    boss: d % 5 === 0,
    bossLives: d + 5,
  };
}

/**
 * Enemies that must be slain to clear a level. Higher difficulties send more of them, so the
 * level's words come back repeatedly: 1x the word count at difficulty 1, +50% per step up.
 */
export function enemyQuota(difficulty: number, wordCount: number): number {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(difficulty)));
  return Math.round(wordCount * (1 + 0.5 * (d - 1)));
}

/** Highest difficulty the player may start: one above the highest cleared. */
export function unlockedDifficulty(cleared: number): number {
  return Math.min(MAX_DIFFICULTY, cleared + 1);
}
