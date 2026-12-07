import { difficultySettings, enemyQuota, type DifficultySettings } from './difficulty';
import { isCorrect } from './game';
import type { Level, Word } from './types';
import type { Point, World } from './world';

export type EnemyType = 'scarab' | 'crawler' | 'drone' | 'boss' | 'overlord' | 'missile';

/** The bosses: 'boss' guards difficulty 5, the unique 'overlord' difficulty 10. */
export function isBoss(type: EnemyType): boolean {
  return type === 'boss' || type === 'overlord';
}

/** Units per second towards the base. */
export const ENEMY_SPEED: Record<EnemyType, number> = { scarab: 22, crawler: 14, drone: 30, boss: 8, overlord: 6, missile: 20 };
/** Types that spawn as regular enemies; bosses are spawned separately. */
const ENEMY_TYPES: EnemyType[] = ['scarab', 'crawler', 'drone'];

/** Gold per kill; faster enemies are worth more, the easiest gives 1. */
export const ENEMY_GOLD: Record<EnemyType, number> = { crawler: 1, scarab: 2, drone: 3, boss: 25, overlord: 50, missile: 0 };

/** Hits needed to destroy; the bigger, slower enemies are tougher. The bosses' lives come from the difficulty. */
export const ENEMY_LIVES: Record<EnemyType, number> = { crawler: 3, scarab: 2, drone: 1, boss: 5, overlord: 10, missile: 1 };

const SPAWN_RADIUS = 470;
const BEAM_SECONDS = 0.2;
export const STARTING_HEALTH = 3;

/** Base damage when reaching the wall; bigger, slower enemies hit harder. */
export const ENEMY_DAMAGE: Record<EnemyType, number> = { crawler: 2, scarab: 1, drone: 1, boss: 3, overlord: 3, missile: 2 };

/** Damage taken from an enemy after wall reduction; never below 1. */
export function damageTaken(type: EnemyType, wallLevel: number): number {
  return Math.max(1, ENEMY_DAMAGE[type] - wallLevel);
}

export interface Enemy {
  id: number;
  type: EnemyType;
  word: Word;
  pos: Point;
  lives: number;
  maxLives: number;
}

export interface Beam {
  target: Point;
  ttl: number;
}

export interface GoldPopup {
  pos: Point;
  amount: number;
  ttl: number;
}

export const POPUP_SECONDS = 1;
export const EXPLOSION_SECONDS = 0.6;

export interface Explosion {
  pos: Point;
  ttl: number;
}

export interface BattleState {
  enemies: Enemy[];
  beams: Beam[];
  /** Blasts where enemies hit the wall. */
  explosions: Explosion[];
  /** Floating "+gold" labels shown where an enemy died. */
  popups: GoldPopup[];
  baseHealth: number;
  maxHealth: number;
  spawnTimer: number;
  /** Whether this run's boss has appeared. */
  bossSpawned: boolean;
  nextId: number;
  /** Direction the turret points, in radians. */
  turretAngle: number;
}

export function createBattle(maxHealth = STARTING_HEALTH): BattleState {
  return {
    enemies: [],
    beams: [],
    explosions: [],
    popups: [],
    baseHealth: maxHealth,
    maxHealth,
    spawnTimer: 0,
    bossSpawned: false,
    nextId: 1,
    turretAngle: -Math.PI / 2,
  };
}

export function isDefeated(state: BattleState): boolean {
  return state.baseHealth <= 0;
}

/**
 * Advances the battle. `masteredWordIds` lists the word of every enemy slain this run (repeats included);
 * the level is cleared once `enemyQuota` of them have been slain.
 * `rand` returns [0, 1) and is injectable for deterministic tests.
 */
export function stepBattle(
  state: BattleState,
  dt: number,
  level: Level,
  masteredWordIds: readonly string[],
  world: World,
  rand: () => number = Math.random,
  wallLevel = 0,
  difficulty: DifficultySettings = difficultySettings(1),
): BattleState {
  let baseHealth = state.baseHealth;
  const enemies: Enemy[] = [];
  const explosions = state.explosions.map((x) => ({ ...x, ttl: x.ttl - dt })).filter((x) => x.ttl > 0);
  for (const e of state.enemies) {
    const dist = Math.hypot(e.pos.x, e.pos.y);
    const travel = ENEMY_SPEED[e.type] * difficulty.speedMultiplier * dt;
    const next = dist - travel;
    if (next <= world.base.wallRadius) {
      baseHealth -= damageTaken(e.type, wallLevel);
      const k = world.base.wallRadius / dist;
      explosions.push({ pos: { x: e.pos.x * k, y: e.pos.y * k }, ttl: EXPLOSION_SECONDS });
      continue;
    }
    const k = next / dist;
    enemies.push({ ...e, pos: { x: e.pos.x * k, y: e.pos.y * k } });
  }

  const beams = state.beams.map((b) => ({ ...b, ttl: b.ttl - dt })).filter((b) => b.ttl > 0);
  const popups = state.popups.map((p) => ({ ...p, ttl: p.ttl - dt })).filter((p) => p.ttl > 0);
  let { nextId, spawnTimer, bossSpawned } = state;
  spawnTimer -= dt;

  // The boss only arrives once every regular enemy has been slain.
  const quota = enemyQuota(difficulty.level, level.words.length);
  const killed = masteredWordIds.length;
  const allSlain = level.words.length > 0 && killed >= quota;
  if (difficulty.boss && !bossSpawned && allSlain && enemies.length === 0) {
    const word = level.words[Math.floor(rand() * level.words.length)]!;
    const angle = rand() * Math.PI * 2;
    const pos = { x: Math.cos(angle) * SPAWN_RADIUS, y: Math.sin(angle) * SPAWN_RADIUS };
    enemies.push({ id: nextId++, type: difficulty.level >= 10 ? 'overlord' : 'boss', word, pos, lives: difficulty.bossLives, maxLives: difficulty.bossLives });
    bossSpawned = true;
  }

  const stillToSpawn = quota - killed - enemies.filter((e) => !isBoss(e.type) && e.type !== 'missile').length;
  if (spawnTimer <= 0 && stillToSpawn > 0 && enemies.length < difficulty.maxEnemies) {
    const taken = new Set(enemies.map((e) => e.word.id));
    const slainCount = (id: string) => masteredWordIds.filter((m) => m === id).length;
    const free = level.words.filter((w) => !taken.has(w.id));
    // Favour the words slain least so far, so repeats are spread evenly.
    const fewest = Math.min(...free.map((w) => slainCount(w.id)));
    const candidates = free.filter((w) => slainCount(w.id) === fewest);
    if (candidates.length > 0) {
      const word = candidates[Math.floor(rand() * candidates.length)]!;
      const type = ENEMY_TYPES[Math.floor(rand() * ENEMY_TYPES.length)]!;
      const angle = rand() * Math.PI * 2;
      const pos = { x: Math.cos(angle) * SPAWN_RADIUS, y: Math.sin(angle) * SPAWN_RADIUS };
      enemies.push({ id: nextId++, type, word, pos, lives: ENEMY_LIVES[type], maxLives: ENEMY_LIVES[type] });
      spawnTimer = difficulty.spawnInterval;
    } else {
      spawnTimer = 0;
    }
  }

  return { ...state, enemies, beams, explosions, popups, baseHealth, spawnTimer, nextId, bossSpawned };
}

export interface FireResult {
  state: BattleState;
  hit: Enemy | null;
  /** True when the hit took the enemy's last life. */
  killed: boolean;
}

/** Fires the turret at the enemy closest to the base whose word matches `typed`. */
/** `goldFor` turns an enemy's base gold into what the player actually earns. */
export function fire(state: BattleState, typed: string, goldFor: (baseGold: number) => number = (g) => g): FireResult {
  const matches = state.enemies
    .filter((e) => isCorrect(e.word, typed))
    .sort((a, b) => Math.hypot(a.pos.x, a.pos.y) - Math.hypot(b.pos.x, b.pos.y));
  const hit = matches[0];
  if (!hit) return { state, hit: null, killed: false };
  const killed = hit.lives <= 1;
  const base = {
    ...state,
    beams: [...state.beams, { target: hit.pos, ttl: BEAM_SECONDS }],
    turretAngle: Math.atan2(hit.pos.y, hit.pos.x),
  };
  if (!killed) {
    return {
      hit,
      killed,
      state: { ...base, enemies: state.enemies.map((e) => (e.id === hit.id ? { ...e, lives: e.lives - 1 } : e)) },
    };
  }
  return {
    hit,
    killed,
    state: {
      ...base,
      enemies: state.enemies.filter((e) => e.id !== hit.id),
      popups: [...state.popups, { pos: hit.pos, amount: goldFor(ENEMY_GOLD[hit.type]), ttl: POPUP_SECONDS }],
    },
  };
}
