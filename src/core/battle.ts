import { bossLivesFor, difficultySettings, enemyQuota, type DifficultySettings } from './difficulty';
import { absorbDamage, bulkBonus, tickBuffs, type PlayerBuffs, type Spell } from './buffs';
import { isCorrect } from './game';
import type { Level, Word } from './types';
import { stepHarvester, HARVESTER_RADIUS, type Harvester, type SpiceField } from './harvester';
import type { Worm } from './worm';
import type { Point, World } from './world';

export type EnemyType = 'scarab' | 'crawler' | 'drone' | 'wasp' | 'wraith' | 'golem' | 'runner' | 'carrier' | 'hatchling' | 'boss' | 'overlord' | 'raid' | 'wordcloud' | 'missile';

/** The harvester closest to `from`, if any. */
export function nearestHarvester(harvesters: readonly Harvester[], from: Point): Harvester | undefined {
  let best: Harvester | undefined;
  let bestDist = Infinity;
  for (const h of harvesters) {
    if (h.status === 'idle') continue;
    const d = Math.hypot(from.x - h.pos.x, from.y - h.pos.y);
    if (d < bestDist) {
      best = h;
      bestDist = d;
    }
  }
  return best;
}

/** The bosses: the Hive Queen ('boss') guards difficulties 4, 8 and 13, the 'overlord' 9, 15 and 17, and the 'raid' boss 10 and 20. */
export function isBoss(type: EnemyType): boolean {
  return type === 'boss' || type === 'overlord' || type === 'raid' || type === 'wordcloud';
}

/** Enemies launched by others (boss missiles, carrier hatchlings): they pay no gold and never count towards a level's quota. */
export function isSummoned(type: EnemyType): boolean {
  return type === 'missile' || type === 'hatchling';
}

/** Units per second towards the base. */
export const ENEMY_SPEED: Record<EnemyType, number> = { scarab: 10, crawler: 7, drone: 14, wasp: 20, wraith: 11, golem: 5, runner: 32, carrier: 5, hatchling: 13, boss: 4, overlord: 3, raid: 3, wordcloud: 3, missile: 11 };
/** Types that spawn as regular enemies, with the first difficulty they appear on; bosses are spawned separately. */
const ENEMY_TYPES: { type: EnemyType; from: number }[] = [
  { type: 'scarab', from: 1 },
  { type: 'crawler', from: 1 },
  { type: 'drone', from: 1 },
  { type: 'wasp', from: 3 },
  { type: 'wraith', from: 4 },
  { type: 'golem', from: 5 },
  { type: 'runner', from: 6 },
  { type: 'carrier', from: 7 },
];

/** Enemy types that can appear on a difficulty: the boss alone on boss levels, otherwise every regular type unlocked by then. */
export function enemyTypesAt(difficulty: number): EnemyType[] {
  const settings = difficultySettings(difficulty);
  const regular = ENEMY_TYPES.filter((t) => t.from <= settings.level).map((t) => t.type);
  // Bosses lead the way and fire missiles, while regular enemies keep coming alongside them.
  if (settings.boss) return [...new Set([...settings.bosses, ...regular, 'missile' as const])];
  return regular;
}

/** Seconds between the hatchlings a carrier releases, and how far past the usual enemy cap they may push. */
export const CARRIER_INTERVAL = 4;
const CARRIER_EXTRA_SLOTS = 4;

/** Gold per kill; faster enemies are worth more, the easiest gives 1. */
export const ENEMY_GOLD: Record<EnemyType, number> = { crawler: 1, scarab: 2, drone: 3, wasp: 4, wraith: 3, golem: 5, runner: 6, carrier: 6, hatchling: 0, boss: 50, overlord: 100, raid: 400, wordcloud: 150, missile: 0 };

/** Experience for slaying an enemy: the harder the enemy, the more. Summoned enemies give none. */
export const ENEMY_EXP: Record<EnemyType, number> = { crawler: 1, scarab: 2, drone: 3, wasp: 4, wraith: 4, golem: 5, runner: 6, carrier: 6, hatchling: 0, missile: 0, boss: 30, overlord: 60, wordcloud: 80, raid: 200 };

/** Hits needed to destroy; the bigger, slower enemies are tougher. The bosses' lives come from the difficulty. */
export const ENEMY_LIVES: Record<EnemyType, number> = { crawler: 3, scarab: 2, drone: 1, wasp: 1, wraith: 2, golem: 4, runner: 1, carrier: 4, hatchling: 1, boss: 5, overlord: 10, raid: 250, wordcloud: 20, missile: 1 };

const SPAWN_RADIUS = 470;
const BEAM_SECONDS = 0.2;
export const STARTING_HEALTH = 3;

/** Base damage when reaching the wall; bigger, slower enemies hit harder. */
export const ENEMY_DAMAGE: Record<EnemyType, number> = { crawler: 2, scarab: 1, drone: 1, wasp: 1, wraith: 2, golem: 3, runner: 1, carrier: 2, hatchling: 1, boss: 3, overlord: 3, raid: 12, wordcloud: 3, missile: 2 };

/** A boss that reaches the base defeats the player outright, whatever the walls or taunts. */
export const LETHAL_DAMAGE = 999;

/** Damage taken from an enemy after wall reduction; never below 1. */
export function damageTaken(type: EnemyType, wallLevel: number, damage = ENEMY_DAMAGE[type]): number {
  if (isBoss(type)) return LETHAL_DAMAGE;
  return Math.max(1, damage - wallLevel);
}

export interface Enemy {
  id: number;
  type: EnemyType;
  word: Word;
  pos: Point;
  lives: number;
  maxLives: number;
  /** Co-op: the player whose health this enemy damages when it reaches the wall. */
  target?: string;
  /** Overrides the type's usual damage, e.g. for a missile fired by another player. */
  damage?: number;
  /** The hit was a critical strike. */
  crit?: boolean;
  /** Seconds this enemy is held in place by a chronomancer's Stasis. */
  stasis?: number;
  /** Carriers: seconds until the next hatchling. */
  spawnTimer?: number;
  /** Wordcloud boss: the words on its body, one per layout slot. */
  cloud?: CloudWord[];
  /** While set, typing cannot hurt the boss: its correct cloud words must be clicked first. */
  shielded?: boolean;
  /** Wordcloud boss: seconds until it teleports while shielded. */
  teleportTimer?: number;
}

/** A shielded wordcloud boss jumps to a new spot this often. */
export const CLOUD_TELEPORT_SECONDS = 10;
/** The wordcloud boss shows up this many seconds into the battle at the earliest. */
export const CLOUD_ARRIVAL_SECONDS = 6;
/** Length of the fade in after arriving and the fade out before each teleport. */
export const CLOUD_FADE_SECONDS = 0.6;

/** 0 (invisible) to 1 (solid): how much of the shielded cloud shows, fading around its teleports. */
export function cloudPresence(e: Enemy): number {
  if (e.type !== 'wordcloud' || !e.shielded || e.teleportTimer === undefined) return 1;
  const appearing = (CLOUD_TELEPORT_SECONDS - e.teleportTimer) / CLOUD_FADE_SECONDS;
  const vanishing = e.teleportTimer / CLOUD_FADE_SECONDS;
  return Math.max(0, Math.min(1, appearing, vanishing));
}

/** A random spot well inside the field, around `anchor`, where the cloud (and its words) stay on screen. */
function cloudSpot(anchor: Point, spawnRadius: number, stretch: Point, rand: () => number): Point {
  const angle = rand() * Math.PI * 2;
  const r = spawnRadius * (0.5 + rand() * 0.25);
  return { x: anchor.x + Math.cos(angle) * r * stretch.x, y: anchor.y + Math.sin(angle) * r * stretch.y };
}

export interface CloudWord {
  text: string;
  correct: boolean;
  /** A correct word that has been clicked. */
  done?: boolean;
  /** Seconds left of the red flash after a wrong click. */
  flash?: number;
}

export const CLOUD_FLASH_SECONDS = 0.5;
/** The cloud is drawn this much bigger on the zoomed-out co-op field, like the word labels. */
export const CLOUD_MATCH_SCALE = 1.4;
const CLOUD_SLOTS: Point[] = [
  { x: -150, y: -52 }, { x: 0, y: -64 }, { x: 150, y: -52 },
  { x: -75, y: 0 }, { x: 75, y: 0 },
  { x: -150, y: 52 }, { x: 0, y: 64 }, { x: 150, y: 52 },
];
export const CLOUD_WORD_HEIGHT = 26;
/** How much smaller the cloud's layout and body are than the original design. */
export const CLOUD_SIZE = 0.75;

export function isShielded(e: Enemy): boolean {
  return e.shielded === true;
}

/** Where a cloud word sits, relative to the boss and before scaling. */
export function cloudSlot(index: number): Point {
  const s = CLOUD_SLOTS[index] ?? ORIGIN;
  return { x: s.x * CLOUD_SIZE, y: s.y * CLOUD_SIZE };
}

export function cloudWordWidth(text: string): number {
  return Math.min(108, Math.max(56, text.length * 9 + 14));
}

function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A plausible misspelling: swapped, dropped, doubled or changed letter. Never equal to the input. */
export function misspell(text: string, rand: () => number, salt = 0): string {
  const chars = [...text];
  const n = chars.length;
  const start = Math.floor(rand() * 4);
  for (let k = 0; k < 4; k++) {
    const op = (start + salt + k) % 4;
    const i = (Math.floor(rand() * n) + salt) % n;
    const c = [...chars];
    if (op === 0 && n > 1) {
      const j = Math.min(i, n - 2);
      [c[j], c[j + 1]] = [c[j + 1]!, c[j]!];
    } else if (op === 1 && n > 2) c.splice(i, 1);
    else if (op === 2) c.splice(i, 0, c[i]!);
    else if (op === 3) c[i] = String.fromCharCode(c[i]!.charCodeAt(0) + 1);
    const result = c.join('');
    if (result !== text && result.trim() !== '') return result;
  }
  return `${text}${chars[n - 1] ?? 'x'}`;
}

/** The words on a wordcloud boss: `correctCount` right answers among misspelled ones, in random slots. */
export function makeCloud(words: readonly Word[], rand: () => number, correctCount = 4, total = CLOUD_SLOTS.length): CloudWord[] {
  const texts = [...new Set(words.flatMap((w) => w.answers.slice(0, 1)))];
  if (texts.length === 0) texts.push('word');
  const order = shuffled(texts, rand);
  const right = order.slice(0, Math.min(correctCount, order.length));
  const used = new Set(right);
  const wrong: string[] = [];
  for (let i = 0; wrong.length < total - right.length && i < 60; i++) {
    const m = misspell(order[i % order.length]!, rand, i);
    if (used.has(m) || texts.includes(m)) continue;
    used.add(m);
    wrong.push(m);
  }
  return shuffled<CloudWord>([...right.map((text) => ({ text, correct: true })), ...wrong.map((text) => ({ text, correct: false }))], rand);
}

/** The cloud word under a world point, if a shielded wordcloud boss has one there. */
export function cloudHit(state: BattleState, p: Point, scale = 1): { enemyId: number; index: number } | null {
  for (const e of state.enemies) {
    if (!e.cloud || !isShielded(e)) continue;
    for (let i = 0; i < e.cloud.length; i++) {
      const slot = cloudSlot(i);
      const w = cloudWordWidth(e.cloud[i]!.text) * scale;
      const h = CLOUD_WORD_HEIGHT * scale;
      if (Math.abs(p.x - (e.pos.x + slot.x * scale)) <= w / 2 && Math.abs(p.y - (e.pos.y + slot.y * scale)) <= h / 2) return { enemyId: e.id, index: i };
    }
  }
  return null;
}

/**
 * Clicks a word on a wordcloud boss. A correct word turns green and, once all are found, the shield drops.
 * A wrong word flashes red; the caller deals the damage. Words already found do nothing.
 */
export function clickCloudWord(state: BattleState, enemyId: number, index: number): { state: BattleState; result: 'ok' | 'bad' | null; cleared: boolean } {
  const boss = state.enemies.find((e) => e.id === enemyId);
  const word = boss?.cloud?.[index];
  if (!boss || !boss.cloud || !word || !isShielded(boss) || word.done) return { state, result: null, cleared: false };
  const cloud = boss.cloud.map((w, i) => (i !== index ? w : word.correct ? { ...w, done: true } : { ...w, flash: CLOUD_FLASH_SECONDS }));
  const cleared = cloud.every((w) => !w.correct || w.done);
  const enemies = state.enemies.map((e) => (e.id === enemyId ? { ...e, cloud, shielded: !cleared } : e));
  return { state: { ...state, enemies }, result: word.correct ? 'ok' : 'bad', cleared };
}

export type PickupKind = 'clock' | 'shield' | 'whirlwind' | 'rampage' | 'bloodbath' | 'fortify' | 'bash' | 'quake' | 'fireball' | 'nova' | 'missiles' | 'meteor' | 'rewind' | 'haste' | 'stasis' | 'harvester' | Spell;

/** A word-carrying item only its owner can claim: a clock flying past (chronomancer) or a shield (tank). */
export interface Pickup {
  id: number;
  kind: PickupKind;
  owner: string;
  word: Word;
  pos: Point;
  vel: Point;
  ttl: number;
}

export interface Beam {
  target: Point;
  /** Where the shot came from when it is not the origin (co-op, with several bases). */
  from?: Point;
  ttl: number;
  /** A shot that hit nothing. */
  miss?: boolean;
}

export interface GoldPopup {
  pos: Point;
  amount: number;
  /** Artifact icon that floats up after a drop. */
  icon?: string;
  /** Rarity of the artifact, which sets the glow around its icon. */
  tier?: 'common' | 'boss' | 'epic' | 'mythic';
  exp?: number;
  ttl: number;
  /** Shown instead of the gold amount, e.g. "miss". */
  label?: string;
  /** A hit's damage, shown beside the enemy instead of gold. */
  damage?: number;
  /** The hit was a critical strike. */
  crit?: boolean;
  /** The correctly spelled answer, shown over a killed enemy so the player learns it. */
  answer?: string;
}

export const POPUP_SECONDS = 1;
export const ARTIFACT_POPUP_SECONDS = 1.5;
export const ANSWER_SECONDS = 2;
const answerPopup = (enemy: Enemy): GoldPopup => ({ pos: enemy.pos, amount: 0, answer: enemy.word?.answers?.[0] ?? '', ttl: ANSWER_SECONDS });
const damagePopup = (pos: Point, damage: number, crit: boolean): GoldPopup => ({ pos, amount: 0, damage, ...(crit ? { crit } : {}), ttl: POPUP_SECONDS });
export const EXPLOSION_SECONDS = 0.6;
export const MISSED_ANSWER_SECONDS = 2.5;

export interface Explosion {
  pos: Point;
  ttl: number;
}

export const BLAST_SECONDS = 0.45;

/** A mage's area blast, shown as an expanding ring of the splash radius. */
export interface Blast {
  pos: Point;
  radius: number;
  ttl: number;
}

/** The correct answer of an enemy that hit the wall, drifting away from the blast. */
export interface MissedAnswer {
  pos: Point;
  /** Unit vector pointing away from the base that was hit. */
  drift: Point;
  text: string;
  ttl: number;
}

export interface BattleState {
  enemies: Enemy[];
  beams: Beam[];
  /** Blasts where enemies hit the wall. */
  explosions: Explosion[];
  /** Mage area blasts that are still fading out. */
  blasts?: Blast[];
  /** Correct answers of the enemies that reached the wall, floating away from the blast. */
  missed: MissedAnswer[];
  /** Floating "+gold" labels shown where an enemy died. */
  popups: GoldPopup[];
  baseHealth: number;
  maxHealth: number;
  spawnTimer: number;
  /** Whether this run's boss has appeared. */
  bossSpawned: boolean;
  /** How many bosses have appeared so far (difficulty 20 has four). */
  bossCount?: number;
  nextId: number;
  /** Direction the turret points, in radians. */
  turretAngle: number;
  /** Seconds left in which every enemy is frozen in place. */
  freeze: number;
  /** Chronomancer: extra freeze seconds banked by kills (Time bank), used by the next freeze. */
  timeBank?: number;
  /** Chronomancer: what happens once the running freeze ends (Slow field and Time warp). */
  afterFreeze?: { slow: number; warp: number };
  /** Seconds enemies keep moving at slowFactor of their speed after a freeze. */
  slowTtl?: number;
  slowFactor?: number;
  /** Seconds in which no new enemies spawn. */
  warpTtl?: number;
  /** Seconds left of a tank's taunt, which halves the damage the tank takes. */
  taunt: number;
  tauntBy?: string;
  /** Buffs a healer has cast on themselves in this battle. */
  buffs?: PlayerBuffs;
  pickups: Pickup[];
  /** Seconds until the next pickup for `owner:kind`. */
  pickupTimers: Record<string, number>;
  bossShotTimer: number;
  /** Seconds the battle has run, used to delay the wordcloud boss's arrival. */
  elapsed?: number;
  /** Enemies that reached the wall during the last step. */
  landed: Enemy[];
  /** The spice harvesters that are out. Enemies nearer to one than to the base go for it. */
  harvesters?: Harvester[];
  /** Spice fields on the level; they shrink as they are harvested and vanish when empty. */
  fields?: SpiceField[];
  /** Enemies the harvester turrets killed during the last step. */
  turretKills?: Enemy[];
  /** The Dune worm stalking a harvester, if one is near. */
  worm?: Worm;
  /** Seconds until the next worm may appear. */
  wormTimer?: number;
  /** Gold the harvester unloaded during the last step. */
  harvested?: number;
}

/** How long Slow field keeps enemies slowed once a freeze ends. */
export const SLOW_SECONDS = 5;

export const BOSS_SHOT_INTERVAL = 6;
/** The raid boss launches missiles far more often. */
export const RAID_SHOT_INTERVAL = 2.5;
/** Share of the raid boss's volleys that deploy a regular enemy instead of a missile, and the most it keeps in the field. */
export const RAID_MINION_CHANCE = 0.5;
export const RAID_MAX_MINIONS = 6;
const shotInterval = (boss: Enemy): number => (boss.type === 'raid' ? RAID_SHOT_INTERVAL : BOSS_SHOT_INTERVAL);
/** Most lives a regular enemy can spawn with: 1 on difficulty 1-2, 2 on difficulty 3; tougher ones come from 4. */
function maxSpawnLives(difficultyLevel: number): number {
  return difficultyLevel <= 2 ? 1 : difficultyLevel === 3 ? 2 : Infinity;
}

/** Several bases share one battlefield: enemies head for their target's anchor and spawn on a ring of spawnRadius. */
export interface BattleField {
  anchors?: Record<string, Point>;
  spawnRadius?: number;
  /** Stretches the spawn ring into an ellipse, so a tall or wide screen is used in full. */
  spawnStretch?: Point;
  /** Tank Bulwark: chance that a hit is blocked completely while taunting. */
  tauntBlock?: number;
}

const ORIGIN: Point = { x: 0, y: 0 };

export function createBattle(maxHealth = STARTING_HEALTH): BattleState {
  return {
    enemies: [],
    beams: [],
    explosions: [],
    missed: [],
    popups: [],
    baseHealth: maxHealth,
    maxHealth,
    spawnTimer: 0,
    bossSpawned: false,
    nextId: 1,
    turretAngle: -Math.PI / 2,
    freeze: 0,
    taunt: 0,
    pickups: [],
    pickupTimers: {},
    bossShotTimer: BOSS_SHOT_INTERVAL,
    landed: [],
  };
}

export function isDefeated(state: BattleState): boolean {
  return state.baseHealth <= 0;
}

/** True once every boss of the level has appeared and been slain. */
export function allBossesSlain(state: BattleState, difficulty: DifficultySettings): boolean {
  return difficulty.boss && (state.bossCount ?? (state.bossSpawned ? 1 : 0)) >= difficulty.bosses.length && !state.enemies.some((e) => isBoss(e.type));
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
  field?: BattleField,
): BattleState {
  const spawnRadius = field?.spawnRadius ?? SPAWN_RADIUS;
  const stretch = field?.spawnStretch ?? { x: 1, y: 1 };
  let baseHealth = state.baseHealth;
  let buffs = state.buffs;
  const frozen = state.freeze > 0;
  const freeze = Math.max(0, state.freeze - dt);
  let { afterFreeze, slowTtl = 0, slowFactor = 1, warpTtl = 0 } = state;
  if (!frozen) {
    slowTtl = Math.max(0, slowTtl - dt);
    warpTtl = Math.max(0, warpTtl - dt);
  } else if (freeze <= 0 && afterFreeze) {
    if (afterFreeze.slow > 0) {
      slowTtl = SLOW_SECONDS;
      slowFactor = 1 - afterFreeze.slow;
    }
    warpTtl = afterFreeze.warp;
    afterFreeze = undefined;
  }
  const noSpawn = frozen || warpTtl > 0;
  const taunt = Math.max(0, state.taunt - dt);
  const enemies: Enemy[] = [];
  const landed: Enemy[] = [];
  const explosions = state.explosions.map((x) => ({ ...x, ttl: x.ttl - dt })).filter((x) => x.ttl > 0);
  const blasts = (state.blasts ?? []).map((b) => ({ ...b, ttl: b.ttl - dt })).filter((b) => b.ttl > 0);
  const missed = state.missed.map((m) => ({ ...m, ttl: m.ttl - dt })).filter((m) => m.ttl > 0);
  let harvesters = state.harvesters ?? [];
  const lostPopups: GoldPopup[] = [];
  for (const e of state.enemies) {
    if (frozen) {
      enemies.push(e);
      continue;
    }
    if (e.stasis && e.stasis > 0) {
      const { stasis, ...rest } = e;
      enemies.push(stasis - dt > 0 ? { ...rest, stasis: stasis - dt } : rest);
      continue;
    }
    const anchor = (e.target && field?.anchors?.[e.target]) || ORIGIN;
    if (e.type === 'wordcloud' && e.shielded) {
      // A shielded cloud hangs in the field and hops to a new spot now and then instead of advancing.
      const timer = (e.teleportTimer ?? CLOUD_TELEPORT_SECONDS) - dt;
      const hopped = timer <= 0;
      const cloud = e.cloud?.some((w) => w.flash) ? e.cloud.map((w) => (w.flash ? { ...w, flash: Math.max(0, w.flash - dt) } : w)) : e.cloud;
      enemies.push({ ...e, ...(cloud ? { cloud } : {}), pos: hopped ? cloudSpot(anchor, spawnRadius, stretch, rand) : e.pos, teleportTimer: hopped ? CLOUD_TELEPORT_SECONDS : timer });
      continue;
    }
    const prey = field?.anchors || isBoss(e.type) ? undefined : nearestHarvester(harvesters, e.pos);
    if (prey && Math.hypot(e.pos.x - prey.pos.x, e.pos.y - prey.pos.y) < Math.hypot(e.pos.x - anchor.x, e.pos.y - anchor.y)) {
      const hx = e.pos.x - prey.pos.x;
      const hy = e.pos.y - prey.pos.y;
      const hd = Math.hypot(hx, hy) || 1;
      const hReach = Math.hypot((hx / hd) * stretch.x, (hy / hd) * stretch.y);
      const hNext = hd - ENEMY_SPEED[e.type] * difficulty.speedMultiplier * (slowTtl > 0 ? slowFactor : 1) * dt * hReach;
      if (hNext <= HARVESTER_RADIUS) {
        explosions.push({ pos: { ...prey.pos }, ttl: EXPLOSION_SECONDS });
        if (prey.lives <= 1) {
          lostPopups.push({ pos: { ...prey.pos }, amount: 0, label: 'Harvester lost', ttl: POPUP_SECONDS * 2 });
          harvesters = harvesters.filter((h) => h.slot !== prey.slot);
        } else {
          harvesters = harvesters.map((h) => (h.slot === prey.slot ? { ...h, lives: h.lives - 1 } : h));
        }
        continue;
      }
      const hk = hNext / hd;
      enemies.push({ ...e, pos: { x: prey.pos.x + hx * hk, y: prey.pos.y + hy * hk } });
      continue;
    }
    const rx = e.pos.x - anchor.x;
    const ry = e.pos.y - anchor.y;
    const dist = Math.hypot(rx, ry);
    // Enemies spawning farther out on a stretched field move faster, so the trip takes the same time.
    const reach = Math.hypot((rx / dist) * stretch.x, (ry / dist) * stretch.y);
    const travel = ENEMY_SPEED[e.type] * difficulty.speedMultiplier * (slowTtl > 0 ? slowFactor : 1) * dt * reach;
    const next = dist - travel;
    if (next <= world.base.wallRadius) {
      const damage = damageTaken(e.type, wallLevel + bulkBonus(buffs), e.damage);
      const blocked = taunt > 0 && damage < LETHAL_DAMAGE && (field?.tauntBlock ?? 0) > 0 && rand() < field!.tauntBlock!;
      const absorbed = blocked ? { damage: 0, buffs } : absorbDamage(buffs, taunt > 0 && damage < LETHAL_DAMAGE ? Math.max(1, Math.ceil(damage / 2)) : damage);
      buffs = absorbed.buffs;
      baseHealth -= absorbed.damage;
      landed.push(e);
      const k = world.base.wallRadius / dist;
      const hitPos = { x: anchor.x + rx * k, y: anchor.y + ry * k };
      explosions.push({ pos: hitPos, ttl: EXPLOSION_SECONDS });
      missed.push({ pos: hitPos, drift: { x: rx / dist, y: ry / dist }, text: e.word.answers[0] ?? '', ttl: MISSED_ANSWER_SECONDS });
      continue;
    }
    const k = next / dist;
    const moved = { ...e, pos: { x: anchor.x + rx * k, y: anchor.y + ry * k } };
    if (moved.cloud?.some((w) => w.flash)) moved.cloud = moved.cloud.map((w) => (w.flash ? { ...w, flash: Math.max(0, w.flash - dt) } : w));
    enemies.push(moved);
  }

  const beams = state.beams.map((b) => ({ ...b, ttl: b.ttl - dt })).filter((b) => b.ttl > 0);
  const popups = [...state.popups.map((p) => ({ ...p, ttl: p.ttl - dt })).filter((p) => p.ttl > 0), ...lostPopups];
  let harvested = 0;
  const mined = new Map<number, number>();
  harvesters = harvesters.map((h) => {
    const stepped = stepHarvester(h, dt, world, state.fields ?? []);
    if (stepped.mined > 0 && h.fieldId !== undefined) mined.set(h.fieldId, (mined.get(h.fieldId) ?? 0) + stepped.mined);
    if (stepped.delivered > 0) {
      harvested += stepped.delivered;
      popups.push({ pos: { x: 0, y: -world.base.wallRadius - 10 }, amount: stepped.delivered, ttl: POPUP_SECONDS });
    }
    return stepped.harvester;
  });
  // Harvester turrets shoot the nearest enemy in range; the game pays half the gold and exp for their kills.
  const turretKills: Enemy[] = [];
  harvesters = harvesters.map((h) => {
    if (!h.turret || h.status === 'idle') return h;
    const cooldown = h.turret.cooldown - dt;
    if (cooldown > 0) return { ...h, turret: { ...h.turret, cooldown } };
    let target: Enemy | undefined;
    let best = h.turret.radius;
    for (const e of enemies) {
      const d = Math.hypot(e.pos.x - h.pos.x, e.pos.y - h.pos.y);
      if (d <= best && !isShielded(e)) {
        target = e;
        best = d;
      }
    }
    if (!target) return { ...h, turret: { ...h.turret, cooldown: 0 } };
    const dealt = h.turret.damage;
    const index = enemies.indexOf(target);
    beams.push({ target: { ...target.pos }, ttl: BEAM_SECONDS, from: { ...h.pos } });
    popups.push(damagePopup(target.pos, dealt, false));
    if (target.lives <= dealt) {
      enemies.splice(index, 1);
      turretKills.push(target);
      explosions.push({ pos: { ...target.pos }, ttl: EXPLOSION_SECONDS });
    } else {
      enemies[index] = { ...target, lives: target.lives - dealt };
    }
    return { ...h, turret: { ...h.turret, cooldown: h.turret.interval } };
  });
  let { nextId, spawnTimer, bossSpawned, bossShotTimer } = state;
  const elapsed = (state.elapsed ?? 0) + dt;
  let bossCount = state.bossCount ?? (state.bossSpawned ? 1 : 0);
  // The spawn clock only runs while there is room, so a freed-up slot never triggers an instant spawn.
  if (!noSpawn && enemies.length < difficulty.maxEnemies) spawnTimer -= dt;

  // The boss only arrives once every regular enemy has been slain.
  const quota = enemyQuota(difficulty.level, level.words.length, difficulty.crowd);
  const killed = masteredWordIds.length;
  const allSlain = level.words.length > 0 && killed >= quota;
  // The wordcloud boss joins the regular enemies a few seconds in; other first bosses wait until every regular enemy is slain.
  // Later bosses (difficulty 20) follow as soon as the previous one has fallen.
  const nextBoss = difficulty.boss ? difficulty.bosses[bossCount] : undefined;
  const bossDue = bossCount > 0 ? !enemies.some((e) => isBoss(e.type)) : nextBoss === 'wordcloud' ? elapsed >= CLOUD_ARRIVAL_SECONDS : allSlain && enemies.length === 0;
  if (!frozen && nextBoss && bossDue) {
    const word = level.words[Math.floor(rand() * level.words.length)]!;
    const angle = rand() * Math.PI * 2;
    const pos = nextBoss === 'wordcloud'
      ? cloudSpot(ORIGIN, spawnRadius, stretch, rand)
      : { x: Math.cos(angle) * spawnRadius * stretch.x, y: Math.sin(angle) * spawnRadius * stretch.y };
    const lives = bossLivesFor(difficulty.level, nextBoss);
    const boss: Enemy = { id: nextId++, type: nextBoss, word, pos, lives, maxLives: lives };
    if (boss.type === 'wordcloud') {
      boss.cloud = makeCloud(level.words, rand);
      boss.shielded = true;
      boss.teleportTimer = CLOUD_TELEPORT_SECONDS;
    }
    enemies.push(boss);
    bossCount++;
    bossSpawned = true;
  }

  // Carriers release small hatchlings while they march.
  for (let i = 0; i < enemies.length; i++) {
    const carrier = enemies[i]!;
    if (carrier.type !== 'carrier' || frozen) continue;
    const timer = (carrier.spawnTimer ?? CARRIER_INTERVAL) - dt;
    if (timer > 0) {
      enemies[i] = { ...carrier, spawnTimer: timer };
      continue;
    }
    enemies[i] = { ...carrier, spawnTimer: CARRIER_INTERVAL };
    if (enemies.length >= difficulty.maxEnemies + CARRIER_EXTRA_SLOTS) continue;
    const taken = new Set(enemies.map((e) => e.word.id));
    const free = level.words.filter((w) => !taken.has(w.id));
    const word = free[Math.floor(rand() * free.length)];
    if (!word) continue;
    const pos = { x: carrier.pos.x + (rand() - 0.5) * 40, y: carrier.pos.y + (rand() - 0.5) * 40 };
    enemies.push({ id: nextId++, type: 'hatchling', word, pos, lives: 1, maxLives: 1, ...(carrier.target ? { target: carrier.target } : {}) });
  }

  // Bosses fire projectiles at the base; each carries a word that destroys it when typed.
  const boss = enemies.find((e) => isBoss(e.type));
  if (!boss) bossShotTimer = BOSS_SHOT_INTERVAL;
  else if (!frozen) {
    bossShotTimer -= dt;
    if (bossShotTimer <= 0) {
      const taken = new Set(enemies.map((e) => e.word.id));
      const free = level.words.filter((w) => !taken.has(w.id));
      const word = free[Math.floor(rand() * free.length)];
      if (word) {
        const minions = enemies.filter((e) => !isBoss(e.type) && !isSummoned(e.type)).length;
        if (boss.type === 'raid' && minions < RAID_MAX_MINIONS && rand() < RAID_MINION_CHANCE) {
          // The raid boss also deploys regular enemies from its position.
          const available = ENEMY_TYPES.filter((t) => t.from <= difficulty.level);
          const type = available[Math.floor(rand() * available.length)]!.type;
          const lives = Math.min(ENEMY_LIVES[type], maxSpawnLives(difficulty.level));
          enemies.push({ id: nextId++, type, word, pos: { ...boss.pos }, lives, maxLives: lives, ...(boss.target ? { target: boss.target } : {}) });
        } else {
          enemies.push({ id: nextId++, type: 'missile', word, pos: { ...boss.pos }, lives: 1, maxLives: 1, ...(boss.target ? { target: boss.target } : {}) });
        }
      }
      bossShotTimer = shotInterval(boss);
    }
  }

  // While a boss is alive, regular enemies keep coming; otherwise only the level's quota is sent.
  const bossAlive = enemies.some((e) => isBoss(e.type));
  // A wordcloud level also sends regular enemies before the boss arrives, although its quota is 0.
  const unbounded = bossAlive || (difficulty.boss && difficulty.bosses[0] === 'wordcloud' && bossCount < difficulty.bosses.length);
  const stillToSpawn = unbounded ? Infinity : quota - killed - enemies.filter((e) => !isBoss(e.type) && !isSummoned(e.type)).length;
  if (!noSpawn && spawnTimer <= 0 && stillToSpawn > 0 && enemies.length < difficulty.maxEnemies) {
    const taken = new Set(enemies.map((e) => e.word.id));
    const slainCount = (id: string) => masteredWordIds.filter((m) => m === id).length;
    const free = level.words.filter((w) => !taken.has(w.id));
    // Favour the words slain least so far, so repeats are spread evenly.
    const fewest = Math.min(...free.map((w) => slainCount(w.id)));
    const candidates = free.filter((w) => slainCount(w.id) === fewest);
    if (candidates.length > 0) {
      const word = candidates[Math.floor(rand() * candidates.length)]!;
      const available = ENEMY_TYPES.filter((t) => t.from <= difficulty.level);
      const type = available[Math.floor(rand() * available.length)]!.type;
      const angle = rand() * Math.PI * 2;
      const pos = { x: Math.cos(angle) * spawnRadius * stretch.x, y: Math.sin(angle) * spawnRadius * stretch.y };
      const lives = Math.min(ENEMY_LIVES[type], maxSpawnLives(difficulty.level));
      enemies.push({ id: nextId++, type, word, pos, lives, maxLives: lives });
      // Jitter keeps arrivals from falling into a regular rhythm.
      spawnTimer = difficulty.spawnInterval * (0.7 + rand() * 0.6);
    } else {
      spawnTimer = 0;
    }
  }

  const next: BattleState = { ...state, elapsed, enemies, beams, explosions, blasts, missed, popups, baseHealth, spawnTimer, nextId, bossSpawned, bossCount, bossShotTimer, freeze, afterFreeze, slowTtl, slowFactor, warpTtl, taunt, landed, harvested, buffs: tickBuffs(buffs, dt) };
  if (harvesters.length > 0) next.harvesters = harvesters;
  else delete next.harvesters;
  if (turretKills.length > 0) next.turretKills = turretKills;
  else delete next.turretKills;
  if (state.fields) next.fields = state.fields.map((f) => ({ ...f, units: f.units - (mined.get(f.id) ?? 0) })).filter((f) => f.units > 1e-6);
  return next;
}

export interface FireResult {
  state: BattleState;
  hit: Enemy | null;
  /** True when the hit took the enemy's last life. */
  killed: boolean;
  /** Enemies damaged by this shot, including the direct target. */
  hits: { enemy: Enemy; killed: boolean }[];
}

/** Fires at a matching enemy and optionally splashes the same damage onto nearby enemies. */
export function fire(
  state: BattleState,
  typed: string,
  goldFor: (baseGold: number) => number = (g) => g,
  damage = 1,
  origin: Point = ORIGIN,
  words: Word[] = [],
  rng: () => number = Math.random,
  splashRadius = 0,
  crit = false,
  execute = 0,
  splashBonus = 0,
): FireResult {
  const direct = fireDirect(state, typed, goldFor, damage, origin, words, rng, crit, execute);
  const hits = direct.hit ? [{ enemy: direct.hit, killed: direct.killed }] : [];
  if (!direct.hit || splashRadius <= 0) return { ...direct, hits };
  const blast: Blast = { pos: direct.hit.pos, radius: splashRadius, ttl: BLAST_SECONDS };
  const withBlast = { ...direct.state, blasts: [...(direct.state.blasts ?? []), blast] };

  const nearby = state.enemies.filter((e) => e.id !== direct.hit!.id && !isShielded(e) && Math.hypot(e.pos.x - direct.hit!.pos.x, e.pos.y - direct.hit!.pos.y) <= splashRadius);
  if (nearby.length === 0) return { ...direct, state: withBlast, hits };
  const taken = new Set(state.enemies.map((e) => e.word.id));
  const popups: BattleState['popups'] = [];
  const splashHits: { enemy: Enemy; killed: boolean }[] = [];
  const enemies = direct.state.enemies.map((enemy) => {
    if (!nearby.some((e) => e.id === enemy.id)) return enemy;
    const splash = damage + splashBonus;
    const killed = enemy.lives <= splash;
    splashHits.push({ enemy, killed });
    popups.push(damagePopup(enemy.pos, splash, crit));
    if (killed) {
      popups.push({ pos: enemy.pos, amount: goldFor(ENEMY_GOLD[enemy.type]), exp: ENEMY_EXP[enemy.type], ttl: POPUP_SECONDS }, answerPopup(enemy));
      return null;
    }
    let word = enemy.word;
    if (isBoss(enemy.type)) {
      const free = words.filter((w) => !taken.has(w.id));
      if (free.length > 0) word = free[Math.floor(rng() * free.length)]!;
    }
    return { ...enemy, word, lives: enemy.lives - splash };
  }).filter((enemy): enemy is Enemy => enemy !== null);
  return {
    ...direct,
    hits: [...hits, ...splashHits],
    state: { ...withBlast, enemies, popups: [...direct.state.popups, ...popups] },
  };
}

/** The berserker's whirlwind: hits up to `count` random enemies that can be hurt for `damage` each. */
export function swing(state: BattleState, count: number, damage: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  return hurt(state, shuffled(state.enemies.filter((e) => !isShielded(e)), rng).slice(0, count), damage, goldFor, origin, words, rng);
}

/** Berserker Cleave: 1 damage to the enemy nearest t, other than xceptId. */
export function cleave(state: BattleState, at: Point, exceptId: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  const near = state.enemies.filter((e) => e.id !== exceptId && !isShielded(e)).sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y))[0];
  return near ? hurt(state, [near], 1, goldFor, origin, words, rng) : { state, hits: [] };
}

/** Berserker Bloodbath: kills every regular enemy with 1 or 2 lives left. */
export function bloodbath(state: BattleState, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  return hurt(state, state.enemies.filter((e) => e.lives <= 2 && !isBoss(e.type) && !isShielded(e)), 2, goldFor, origin, words, rng);
}

/** Deals damage to each of 	argets, with beams, popups and gold for kills. */
function hurt(state: BattleState, targets: Enemy[], damage: number, goldFor: (baseGold: number) => number, origin: Point, words: Word[], rng: () => number): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  if (targets.length === 0) return { state, hits: [] };
  const taken = new Set(state.enemies.map((e) => e.word.id));
  const popups: BattleState['popups'] = [];
  const beams: Beam[] = [];
  const hits: { enemy: Enemy; killed: boolean }[] = [];
  const enemies = state.enemies.map((enemy) => {
    if (!targets.some((t) => t.id === enemy.id)) return enemy;
    const killed = enemy.lives <= damage;
    hits.push({ enemy, killed });
    popups.push(damagePopup(enemy.pos, damage, false));
    beams.push({ target: enemy.pos, ttl: BEAM_SECONDS, ...(origin === ORIGIN ? {} : { from: origin }) });
    if (killed) {
      popups.push({ pos: enemy.pos, amount: goldFor(ENEMY_GOLD[enemy.type]), exp: ENEMY_EXP[enemy.type], ttl: POPUP_SECONDS }, answerPopup(enemy));
      return null;
    }
    let word = enemy.word;
    if (isBoss(enemy.type)) {
      const free = words.filter((w) => !taken.has(w.id));
      if (free.length > 0) word = free[Math.floor(rng() * free.length)]!;
    }
    return { ...enemy, word, lives: enemy.lives - damage };
  }).filter((enemy): enemy is Enemy => enemy !== null);
  return { state: { ...state, enemies, popups: [...state.popups, ...popups], beams: [...state.beams, ...beams] }, hits };
}

/** Tank Retaliation: the count enemies nearest t take damage. */
export function strike(state: BattleState, count: number, damage: number, at: Point, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  const near = state.enemies.filter((e) => !isShielded(e)).sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y)).slice(0, count);
  return hurt(state, near, damage, goldFor, origin, words, rng);
}

/** Sends a chained artifact hit to the nearest enemy other than the original target. */
export function chainStrike(state: BattleState, at: Point, exceptId: number, damage: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  const near = state.enemies
    .filter((e) => e.id !== exceptId && !isShielded(e))
    .sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y))
    .slice(0, 1);
  return hurt(state, near, damage, goldFor, origin, words, rng);
}

/** Tank Shield bash: every enemy within adius of its base is stunned for seconds. */
export function bash(state: BattleState, seconds: number, radius: number, anchors: Record<string, Point> = {}): BattleState {
  return {
    ...state,
    enemies: state.enemies.map((e) => {
      const anchor = (e.target && anchors[e.target]) || ORIGIN;
      return !isShielded(e) && Math.hypot(e.pos.x - anchor.x, e.pos.y - anchor.y) <= radius ? { ...e, stasis: Math.max(seconds, e.stasis ?? 0) } : e;
    }),
  };
}

/** Tank Earthquake: 1 damage to every regular enemy, then all enemies are pushed back distance. */
export function quake(state: BattleState, distance: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random, anchors: Record<string, Point> = {}, spawnRadius = SPAWN_RADIUS): { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] } {
  const hurted = hurt(state, state.enemies.filter((e) => !isBoss(e.type) && !isShielded(e)), 1, goldFor, origin, words, rng);
  return { state: rewind(hurted.state, distance, anchors, spawnRadius), hits: hurted.hits };
}

type Hits = { state: BattleState; hits: { enemy: Enemy; killed: boolean }[] };
const within = (state: BattleState, at: Point, radius: number, except = -1): Enemy[] => state.enemies.filter((e) => e.id !== except && !isShielded(e) && Math.hypot(e.pos.x - at.x, e.pos.y - at.y) <= radius);

/** Mage Fireball and Overload: damage to every enemy within adius of t, apart from xceptId. */
export function scorch(state: BattleState, at: Point, radius: number, damage: number, exceptId = -1, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): Hits {
  const hurted = hurt(state, within(state, at, radius, exceptId), damage, goldFor, origin, words, rng);
  return { ...hurted, state: { ...hurted.state, blasts: [...(hurted.state.blasts ?? []), { pos: at, radius, ttl: BLAST_SECONDS }] } };
}

/** Mage Frost nova: every enemy moves at slow less speed for seconds. */
export function nova(state: BattleState, seconds: number, slow: number): BattleState {
  return { ...state, slowTtl: Math.max(state.slowTtl ?? 0, seconds), slowFactor: 1 - slow };
}

/** Mage Arcane missiles: count bolts of 1 damage at the weakest enemies. */
export function missiles(state: BattleState, count: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): Hits {
  const weakest = state.enemies.filter((e) => !isShielded(e)).sort((a, b) => a.lives - b.lives).slice(0, count);
  return hurt(state, weakest, 1, goldFor, origin, words, rng);
}

/** Mage Meteor: lands on the toughest enemy and hits everything within adius of it. */
export function meteor(state: BattleState, damage: number, radius: number, goldFor: (baseGold: number) => number = (g) => g, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random): Hits {
  const target = state.enemies.filter((e) => !isShielded(e)).sort((a, b) => b.lives - a.lives)[0];
  if (!target) return { state, hits: [] };
  const hurted = hurt(state, within(state, target.pos, radius), damage, goldFor, origin, words, rng);
  return { ...hurted, state: { ...hurted.state, blasts: [...(hurted.state.blasts ?? []), { pos: target.pos, radius, ttl: BLAST_SECONDS }] } };
}

/** Chronomancer Rewind: pushes every enemy distance back towards where it spawned. */
export function rewind(state: BattleState, distance: number, anchors: Record<string, Point> = {}, spawnRadius = SPAWN_RADIUS): BattleState {
  const enemies = state.enemies.map((e) => {
    if (e.type === 'wordcloud' && e.shielded) return e;
    const anchor = (e.target && anchors[e.target]) || ORIGIN;
    const rx = e.pos.x - anchor.x;
    const ry = e.pos.y - anchor.y;
    const dist = Math.hypot(rx, ry);
    if (dist <= 0 || dist >= spawnRadius) return e;
    const k = Math.min(dist + distance, spawnRadius) / dist;
    return { ...e, pos: { x: anchor.x + rx * k, y: anchor.y + ry * k } };
  });
  return { ...state, enemies };
}

/** Chronomancer Stasis: holds the boss, or else the sturdiest enemy, in place for seconds. */
export function stasis(state: BattleState, seconds: number, anchors: Record<string, Point> = {}): BattleState {
  const away = (e: Enemy) => { const a = (e.target && anchors[e.target]) || ORIGIN; return Math.hypot(e.pos.x - a.x, e.pos.y - a.y); };
  const pool = state.enemies.filter((e) => !isShielded(e));
  const bosses = pool.filter((e) => isBoss(e.type));
  const pick = [...(bosses.length > 0 ? bosses : pool)].sort((a, b) => b.lives - a.lives || away(a) - away(b))[0];
  if (!pick) return state;
  return { ...state, enemies: state.enemies.map((e) => (e.id === pick.id ? { ...e, stasis: seconds } : e)) };
}

/** Fires the turret at nothing: the beam flies just past the nearest enemy and a "miss" floats up. */
export function fireMiss(state: BattleState, rng: () => number = Math.random, origin: Point = ORIGIN): BattleState {
  const nearest = [...state.enemies].sort((a, b) => Math.hypot(a.pos.x - origin.x, a.pos.y - origin.y) - Math.hypot(b.pos.x - origin.x, b.pos.y - origin.y))[0];
  const side = rng() < 0.5 ? -1 : 1;
  const angle = nearest ? Math.atan2(nearest.pos.y - origin.y, nearest.pos.x - origin.x) + side * (0.2 + rng() * 0.15) : rng() * Math.PI * 2;
  const reach = nearest ? Math.hypot(nearest.pos.x - origin.x, nearest.pos.y - origin.y) : 250;
  const target = { x: origin.x + Math.cos(angle) * reach, y: origin.y + Math.sin(angle) * reach };
  return {
    ...state,
    beams: [...state.beams, { target, ttl: BEAM_SECONDS, miss: true, ...(origin === ORIGIN ? {} : { from: origin }) }],
    popups: [...state.popups, { pos: target, amount: 0, label: 'miss', ttl: POPUP_SECONDS }],
    turretAngle: angle,
  };
}

/** Fires the turret at the enemy closest to the base whose word matches `typed`. */
/** `goldFor` turns an enemy's base gold into what the player actually earns; `damage` is the laser strength. */
function fireDirect(state: BattleState, typed: string, goldFor: (baseGold: number) => number = (g) => g, damage = 1, origin: Point = ORIGIN, words: Word[] = [], rng: () => number = Math.random, crit = false, execute = 0): Omit<FireResult, 'hits'> {
  const away = (p: Point) => Math.hypot(p.x - origin.x, p.y - origin.y);
  const matches = state.enemies.filter((e) => !isShielded(e) && isCorrect(e.word, typed)).sort((a, b) => away(a.pos) - away(b.pos));
  const hit = matches[0];
  if (!hit) return { state, hit: null, killed: false };
  // Berserker Execute: a hit on a weakened regular enemy kills it outright.
  if (execute > 0 && !isBoss(hit.type) && hit.lives / hit.maxLives <= execute) damage = Math.max(damage, hit.lives);
  const killed = hit.lives <= damage;
  const base = {
    ...state,
    popups: [...state.popups, damagePopup(hit.pos, damage, crit)],
    beams: [...state.beams, { target: hit.pos, ttl: BEAM_SECONDS, ...(origin === ORIGIN ? {} : { from: origin }) }],
    turretAngle: Math.atan2(hit.pos.y - origin.y, hit.pos.x - origin.x),
  };
  if (!killed) {
    // A boss that survives a hit gets a fresh word, so the player can't just repeat the same answer.
    let word = hit.word;
    if (isBoss(hit.type)) {
      const taken = new Set(state.enemies.map((e) => e.word.id));
      const free = words.filter((w) => !taken.has(w.id));
      if (free.length > 0) word = free[Math.floor(rng() * free.length)]!;
    }
    return {
      hit,
      killed,
      state: { ...base, enemies: state.enemies.map((e) => (e.id === hit.id ? { ...e, word, lives: e.lives - damage } : e)) },
    };
  }
  return {
    hit,
    killed,
    state: {
      ...base,
      enemies: state.enemies.filter((e) => e.id !== hit.id),
      popups: [...base.popups, { pos: hit.pos, amount: goldFor(ENEMY_GOLD[hit.type]), exp: ENEMY_EXP[hit.type], ttl: POPUP_SECONDS }, answerPopup(hit)],
    },
  };
}
