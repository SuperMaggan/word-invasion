import type { Point, World } from './world';

/** How close an enemy must get to wreck a harvester. */
export const HARVESTER_RADIUS = 16;
/** Seconds a harvester spends filling up on the spice field, whatever its capacity. */
export const HARVEST_SECONDS = 6;
const SPICE_FIELD_DISTANCE = 300;
export const SPICE_FIELD_RADIUS = 46;

export type HarvesterStatus = 'outbound' | 'harvesting' | 'returning';

export interface Harvester {
  /** Which of the player's harvesters this is (0-based); it also sets its lane on the field. */
  slot: number;
  status: HarvesterStatus;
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
}

export interface HarvesterLevels {
  count: number;
  gold: number;
  life: number;
  capacity: number;
  heal: number;
}

export const NO_HARVESTERS: HarvesterLevels = { count: 0, gold: 0, life: 0, capacity: 0, heal: 0 };

export interface HarvesterStats {
  capacity: number;
  lives: number;
  speed: number;
  value: number;
  heal: number;
}

/** Base harvester: 1 life, 10 spice, 1 gold per unit and slow. Each upgrade level adds 2 spice, 1 life, 1 gold per unit or 1 life healed per 5 spice. */
export function harvesterStats(levels: HarvesterLevels): HarvesterStats {
  return { capacity: 10 + 2 * levels.capacity, lives: 1 + levels.life, speed: 30, value: 1 + levels.gold, heal: levels.heal };
}

/** Where the spice field lies; fixed for a world. */
export function spiceField(world: World): Point {
  const angle = ((world.seed * 2.399963) % (Math.PI * 2)) - Math.PI;
  return { x: Math.cos(angle) * SPICE_FIELD_DISTANCE, y: Math.sin(angle) * SPICE_FIELD_DISTANCE };
}

const LANES = [0, 1, -1];
const LANE_WIDTH = 26;

/** Where the harvester in `slot` parks on the field; the harvesters work side by side. */
export function harvestSpot(world: World, slot: number): Point {
  const field = spiceField(world);
  const d = Math.hypot(field.x, field.y);
  const lane = (LANES[slot] ?? 0) * LANE_WIDTH;
  return { x: field.x - (field.y / d) * lane, y: field.y + (field.x / d) * lane };
}

/** A fresh harvester leaving the base wall for its spot on the spice field. */
export function sendHarvester(levels: HarvesterLevels, world: World, slot = 0): Harvester {
  const stats = harvesterStats(levels);
  const spot = harvestSpot(world, slot);
  const d = Math.hypot(spot.x, spot.y);
  const start = { x: (spot.x / d) * world.base.wallRadius, y: (spot.y / d) * world.base.wallRadius };
  return { slot, status: 'outbound', pos: start, spice: 0, capacity: stats.capacity, lives: stats.lives, maxLives: stats.lives, speed: stats.speed, value: stats.value, heal: stats.heal };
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

/** Advances the harvester; `delivered` is the gold it unloaded at the base this step. */
export function stepHarvester(h: Harvester, dt: number, world: World): { harvester: Harvester; delivered: number } {
  if (h.status === 'harvesting') {
    const spice = Math.min(h.capacity, h.spice + (h.capacity / HARVEST_SECONDS) * dt);
    return { harvester: { ...h, spice, status: spice >= h.capacity ? 'returning' : 'harvesting' }, delivered: 0 };
  }
  if (h.status === 'outbound') {
    const moved = moveToward(h.pos, harvestSpot(world, h.slot), h.speed * dt);
    return { harvester: { ...h, pos: moved.pos, status: moved.arrived ? 'harvesting' : 'outbound' }, delivered: 0 };
  }
  const d = Math.hypot(h.pos.x, h.pos.y);
  const wall = world.base.wallRadius;
  if (d - h.speed * dt <= wall) {
    const start = { x: (h.pos.x / d) * wall, y: (h.pos.y / d) * wall };
    const lives = Math.min(h.maxLives, h.lives + h.heal * Math.floor(h.spice / 5));
    return { harvester: { ...h, pos: start, lives, spice: 0, status: 'outbound' }, delivered: Math.floor(h.spice) * h.value };
  }
  const k = (d - h.speed * dt) / d;
  return { harvester: { ...h, pos: { x: h.pos.x * k, y: h.pos.y * k } }, delivered: 0 };
}
