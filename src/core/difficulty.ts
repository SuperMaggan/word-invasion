export const MAX_DIFFICULTY = 20;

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
  /** Whether a boss arrives after all regular enemies are slain (difficulties 4, 8, 9, 12, 13, 15, 17, 18 and the raids at 10 and 20). */
  boss: boolean;
  /** Which boss arrives first (the only one except at difficulty 20). */
  bossType: BossType;
  /** Hits needed to destroy the first boss. */
  bossLives: number;
  /** Every boss, in the order they arrive; each comes once the previous is slain. */
  bosses: BossType[];
  /** Co-op: how many times more enemies a team faces than one player (already applied to the spawn rate and the enemy cap). */
  crowd?: number;
}

/** Every extra co-op player brings this many times more enemies, spawning that much faster. */
export const COOP_CROWD_PER_PLAYER = 1.2;

/** The settings for a co-op team: more enemies, spawning faster, for every player beyond the first. */
export function coopSettings(base: DifficultySettings, players: number): DifficultySettings {
  const crowd = COOP_CROWD_PER_PLAYER ** Math.max(0, players - 1);
  return { ...base, crowd, spawnInterval: base.spawnInterval / crowd, maxEnemies: Math.ceil(base.maxEnemies * crowd) };
}

export type BossType = 'boss' | 'overlord' | 'raid' | 'wordcloud';

/** Every boss encounter, by difficulty, in arrival order. The single source for which levels have bosses, which kinds, and (at 10 and 20) the raids. */
export const BOSS_SCHEDULE: Readonly<Record<number, readonly BossType[]>> = {
  4: ['boss'],
  8: ['boss'],
  9: ['overlord'],
  10: ['raid'],
  12: ['wordcloud'],
  13: ['boss'],
  15: ['overlord'],
  17: ['overlord'],
  18: ['wordcloud'],
  20: ['wordcloud', 'boss', 'overlord', 'raid'],
};

/** Hits needed to destroy a boss of `type` on difficulty `d`. */
export function bossLivesFor(d: number, type: BossType): number {
  return type === 'raid' ? RAID_BOSS_LIVES * (d / 10) : type === 'wordcloud' ? (d + 5) * 2 : (d + 5) * 4;
}

/** Difficulties guarded by a boss; 10 and 20 are raids. */
export const BOSS_DIFFICULTIES = Object.keys(BOSS_SCHEDULE).map(Number);
/** Hits a raid boss takes at difficulty 10: far more than one player can deal before it flattens the base. The difficulty 20 raid has double. */
export const RAID_BOSS_LIVES = 250;

/** Past difficulty 10 the curve flattens so speed and spawn rate stay playable. */
export function difficultySettings(level: number): DifficultySettings {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(level)));
  const late = Math.max(0, d - 10);
  const early = d - late;
  const bosses: BossType[] = [...(BOSS_SCHEDULE[d] ?? ['boss'])];
  return {
    level: d,
    speedMultiplier: 1 + 0.2 * (early - 1) + 0.1 * late,
    spawnInterval: 6 * (1 - 0.07 * (early - 1)) * 0.93 ** late,
    maxEnemies: 3 + Math.floor(d / 2),
    goldMultiplier: 1 + 0.15 * (d - 1),
    boss: BOSS_DIFFICULTIES.includes(d),
    bossType: bosses[0]!,
    bossLives: bossLivesFor(d, bosses[0]!),
    bosses,
  };
}

/** Dev shortcut: open the dev server with `?boss` in the URL to unlock every difficulty. Disabled in production builds. */
export const bossTestMode = (): boolean => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('boss');

/**
 * Enemies that must be slain to clear a level. Higher difficulties send more of them, so the
 * level's words come back repeatedly: 1x the word count at difficulty 1, +50% per step up to 10, then +25%.
 * `crowd` scales it for co-op teams. Boss levels have none: the boss is the whole level.
 */
export function enemyQuota(difficulty: number, wordCount: number, crowd = 1): number {
  const d = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(difficulty)));
  if (BOSS_DIFFICULTIES.includes(d)) return 0;
  return Math.round(wordCount * (1 + 0.5 * (Math.min(d, 10) - 1) + 0.25 * Math.max(0, d - 10)) * crowd);
}

/** Highest difficulty the player may start: one above the highest cleared. */
export function unlockedDifficulty(cleared: number): number {
  if (bossTestMode()) return MAX_DIFFICULTY;
  return Math.min(MAX_DIFFICULTY, cleared + 1);
}
