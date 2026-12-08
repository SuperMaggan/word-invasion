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
  /** Whether a boss arrives after all regular enemies are slain (difficulties 4, 8, 9 and the raid at 10). */
  boss: boolean;
  /** Which boss arrives. */
  bossType: 'boss' | 'overlord' | 'raid';
  /** Hits needed to destroy the boss. */
  bossLives: number;
}

/** Difficulties guarded by a boss; the last one is the raid. */
export const BOSS_DIFFICULTIES = [4, 8, 9, 10];
/** Hits a raid boss takes: far more than one player can deal before it flattens the base. */
export const RAID_BOSS_LIVES = 250;

export function difficultySettings(level: number): DifficultySettings {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(level)));
  return {
    level: d,
    speedMultiplier: 1 + 0.2 * (d - 1),
    spawnInterval: 6 * (1 - 0.07 * (d - 1)),
    maxEnemies: 3 + Math.floor(d / 2),
    goldMultiplier: 1 + 0.15 * (d - 1),
    boss: BOSS_DIFFICULTIES.includes(d),
    bossType: d >= 10 ? 'raid' : d === 9 ? 'overlord' : 'boss',
    bossLives: d >= 10 ? RAID_BOSS_LIVES : (d + 5) * 4,
  };
}

/** Dev shortcut: open the dev server with `?boss` in the URL to unlock every difficulty. Disabled in production builds. */
export const bossTestMode = (): boolean => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('boss');

/**
 * Enemies that must be slain to clear a level. Higher difficulties send more of them, so the
 * level's words come back repeatedly: 1x the word count at difficulty 1, +50% per step up.
 * Boss levels have none: the boss is the whole level.
 */
export function enemyQuota(difficulty: number, wordCount: number): number {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(difficulty)));
  if (BOSS_DIFFICULTIES.includes(d)) return 0;
  return Math.round(wordCount * (1 + 0.5 * (d - 1)));
}

/** Highest difficulty the player may start: one above the highest cleared. */
export function unlockedDifficulty(cleared: number): number {
  if (bossTestMode()) return MAX_DIFFICULTY;
  return Math.min(MAX_DIFFICULTY, cleared + 1);
}
