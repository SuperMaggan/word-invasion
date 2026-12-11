import type { Point, World } from './world';

/** How close an enemy must get to wreck a harvester. */
export const HARVESTER_RADIUS = 16;
/** Seconds a harvester spends filling up on the spice field, whatever its capacity. */
export const HARVEST_SECONDS = 6;
const SPICE_FIELD_DISTANCE = 300;
export const SPICE_FIELD_RADIUS = 46;

export type HarvesterStatus = 'idle' | 'outbound' | 'harvesting' | 'returning';

export interface Harvester {
  /** Which of the player's harvesters this is (0-based); it also sets its lane on the field. */
  slot: number;
  status: HarvesterStatus;
  /** The spice field it is working; absent while idle at the base. */
  fieldId?: number;
  pos: Point;
  /** Spice on board. */
  spice: number;
  capacity: number;
  lives: number;
  maxLives: number;
  /** World units per second. */
  speed: number;
  /** Gold paid per unit of spice. */
  value: number;
  /** Lives restored for every 5 spice unloaded. */
  heal: number;
  /** The mounted gun, if the turret upgrade is owned. */
  turret?: HarvesterTurret;
}

export interface HarvesterLevels {
  count: number;
  gold: number;
  life: number;
  capacity: number;
  heal: number;
  turretDamage: number;
  turretSpeed: number;
  turretRadius: number;
  capacityBonus?: number;
  goldBonus?: number;
}

export const NO_HARVESTERS: HarvesterLevels = { count: 0, gold: 0, life: 0, capacity: 0, heal: 0, turretDamage: 0, turretSpeed: 0, turretRadius: 0 };

/** A harvester's gun: it shoots the nearest enemy in `radius` every `interval` seconds. */
export interface HarvesterTurret {
  damage: number;
  radius: number;
  interval: number;
  /** Seconds until the next shot. */
  cooldown: number;
}

export interface HarvesterStats {
  capacity: number;
  lives: number;
  speed: number;
  value: number;
  heal: number;
  turret?: Omit<HarvesterTurret, 'cooldown'>;
}

/** Base harvester: 1 life, 10 spice, 1 gold per unit and slow. Each upgrade level adds 2 spice, 1 life, 1 gold per unit or 1 life healed per 5 spice. The turret (damage level 1+) fires every 5 s at 100 range, improved by 0.45 s and 15 range per level. */
export function harvesterStats(levels: HarvesterLevels): HarvesterStats {
  const stats: HarvesterStats = {
    capacity: Math.round((10 + 2 * levels.capacity) * (1 + (levels.capacityBonus ?? 0))),
    lives: 1 + levels.life,
    speed: 30,
    value: 1 + levels.gold + (levels.goldBonus ?? 0),
    heal: levels.heal,
  };
  if (levels.turretDamage > 0) stats.turret = { damage: levels.turretDamage, radius: 100 + 15 * levels.turretRadius, interval: 5 - 0.45 * levels.turretSpeed };
  return stats;
}

/** Where the first spice field lies; fixed for a world. Used to give the other fields their spread. */
export function spiceFieldAngle(world: World): number {
  return ((world.seed * 2.399963) % (Math.PI * 2)) - Math.PI;
}

/** A patch of spice with a limited number of units; it shrinks as it is harvested and disappears when empty. */
export interface SpiceField {
  id: number;
  pos: Point;
  units: number;
  maxUnits: number;
}

export const MIN_FIELD_RADIUS = 12;
export const MAX_FIELD_RADIUS = 60;
/** The more spice a field holds, the bigger it looks. */
export function fieldRadius(units: number): number {
  if (units <= 0) return 0;
  return Math.min(MAX_FIELD_RADIUS, MIN_FIELD_RADIUS + 3.2 * Math.sqrt(units));
}

/** Number of fields on a level: 1 on the easiest, rising with difficulty, with a random extra. */
export function spiceFieldCount(difficultyLevel: number, rand: () => number = Math.random): number {
  const max = Math.min(6, 2 + Math.floor(difficultyLevel / 4));
  return 1 + Math.floor(rand() * max);
}

/** Scatters `count` fields around the base, evenly spread in angle with some jitter. Each holds 15 units plus 5 per difficulty level, varied by up to 40%. */
export function generateSpiceFields(world: World, count: number, difficultyLevel: number, rand: () => number = Math.random): SpiceField[] {
  const start = spiceFieldAngle(world);
  return Array.from({ length: count }, (_, id) => {
    const angle = start + (id / count) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const distance = SPICE_FIELD_DISTANCE * (0.8 + rand() * 0.4);
    const units = fieldUnits(difficultyLevel, rand);
    return { id, pos: { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance }, units, maxUnits: units };
  });
}

export const NEW_FIELD_SECONDS = 40;

function fieldUnits(difficultyLevel: number, rand: () => number): number {
  return Math.max(1, Math.round((15 + 5 * difficultyLevel) * (0.6 + rand() * 0.8)));
}

/** A fresh field at a random spot, placed as far as possible from the existing ones. */
export function spawnSpiceField(fields: readonly SpiceField[], difficultyLevel: number, rand: () => number = Math.random): SpiceField {
  let best: Point = { x: SPICE_FIELD_DISTANCE, y: 0 };
  let bestGap = -1;
  for (let i = 0; i < 8; i++) {
    const angle = rand() * Math.PI * 2;
    const distance = SPICE_FIELD_DISTANCE * (0.8 + rand() * 0.4);
    const pos = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
    const gap = Math.min(Infinity, ...fields.map((f) => Math.hypot(f.pos.x - pos.x, f.pos.y - pos.y)));
    if (gap > bestGap) {
      best = pos;
      bestGap = gap;
    }
  }
  const units = fieldUnits(difficultyLevel, rand);
  return { id: Math.max(-1, ...fields.map((f) => f.id)) + 1, pos: best, units, maxUnits: units };
}

const LANES = [0, 1, -1];
const LANE_WIDTH = 26;

/** Where the harvester in `slot` parks on a field; the harvesters work side by side. */
export function harvestSpot(field: Point, slot: number): Point {
  const d = Math.hypot(field.x, field.y);
  const lane = (LANES[slot] ?? 0) * LANE_WIDTH;
  return { x: field.x - (field.y / d) * lane, y: field.y + (field.x / d) * lane };
}

/** The non-empty field closest to the base, if any. */
export function nearestField(fields: readonly SpiceField[]): SpiceField | undefined {
  let best: SpiceField | undefined;
  for (const f of fields) if (f.units > 0 && (!best || Math.hypot(f.pos.x, f.pos.y) < Math.hypot(best.pos.x, best.pos.y))) best = f;
  return best;
}

function atWall(toward: Point, world: World): Point {
  const d = Math.hypot(toward.x, toward.y) || 1;
  return { x: (toward.x / d) * world.base.wallRadius, y: (toward.y / d) * world.base.wallRadius };
}

/** A fresh harvester leaving the base wall for a spice field; it waits at the base when no field has spice left. */
export function sendHarvester(levels: HarvesterLevels, world: World, slot: number, fields: readonly SpiceField[]): Harvester {
  const stats = harvesterStats(levels);
  const field = nearestField(fields);
  const base = { slot, spice: 0, capacity: stats.capacity, lives: stats.lives, maxLives: stats.lives, speed: stats.speed, value: stats.value, heal: stats.heal, ...(stats.turret ? { turret: { ...stats.turret, cooldown: stats.turret.interval } } : {}) };
  if (!field) return { ...base, status: 'idle', pos: atWall({ x: 1, y: 0 }, world) };
  return { ...base, status: 'outbound', fieldId: field.id, pos: atWall(harvestSpot(field.pos, slot), world) };
}

/** The lowest slot not taken by a harvester in `out`, or null when all `count` are out. */
export function freeSlot(out: readonly Harvester[], count: number): number | null {
  for (let s = 0; s < count; s++) if (!out.some((h) => h.slot === s)) return s;
  return null;
}

function moveToward(from: Point, to: Point, distance: number): { pos: Point; arrived: boolean } {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if (d <= distance) return { pos: { ...to }, arrived: true };
  return { pos: { x: from.x + ((to.x - from.x) / d) * distance, y: from.y + ((to.y - from.y) / d) * distance }, arrived: false };
}

/** Advances the harvester; `delivered` is the gold it unloaded at the base and `mined` the spice it took from its field this step. */
export function stepHarvester(h: Harvester, dt: number, world: World, fields: readonly SpiceField[]): { harvester: Harvester; delivered: number; mined: number } {
  const field = fields.find((f) => f.id === h.fieldId && f.units > 0);
  if (h.status === 'idle') {
    const next = nearestField(fields);
    return { harvester: next ? { ...h, status: 'outbound', fieldId: next.id } : h, delivered: 0, mined: 0 };
  }
  if (h.status === 'harvesting') {
    if (!field) return { harvester: { ...h, status: 'returning' }, delivered: 0, mined: 0 };
    const mined = Math.min((h.capacity / HARVEST_SECONDS) * dt, h.capacity - h.spice, field.units);
    const spice = h.spice + mined;
    const done = spice >= h.capacity - 1e-9 || field.units - mined <= 1e-9;
    return { harvester: { ...h, spice, status: done ? 'returning' : 'harvesting' }, delivered: 0, mined };
  }
  if (h.status === 'outbound') {
    if (!field) return { harvester: { ...h, status: 'returning' }, delivered: 0, mined: 0 };
    const moved = moveToward(h.pos, harvestSpot(field.pos, h.slot), h.speed * dt);
    return { harvester: { ...h, pos: moved.pos, status: moved.arrived ? 'harvesting' : 'outbound' }, delivered: 0, mined: 0 };
  }
  const d = Math.hypot(h.pos.x, h.pos.y);
  const wall = world.base.wallRadius;
  if (d - h.speed * dt <= wall) {
    const start = { x: (h.pos.x / d) * wall, y: (h.pos.y / d) * wall };
    const whole = Math.floor(h.spice + 1e-6);
    const lives = Math.min(h.maxLives, h.lives + h.heal * Math.floor(whole / 5));
    const next = nearestField(fields);
    const { fieldId: _old, ...rest } = h;
    const unloaded = { ...rest, pos: start, lives, spice: 0 };
    return { harvester: next ? { ...unloaded, status: 'outbound', fieldId: next.id } : { ...unloaded, status: 'idle' }, delivered: whole * h.value, mined: 0 };
  }
  const k = (d - h.speed * dt) / d;
  return { harvester: { ...h, pos: { x: h.pos.x * k, y: h.pos.y * k } }, delivered: 0, mined: 0 };
}
