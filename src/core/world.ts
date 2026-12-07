export interface Point {
  x: number;
  y: number;
}

export type StructureType = 'particle-turret';

export interface Structure {
  id: string;
  type: StructureType;
  /** Position relative to the base centre, in world units. */
  offset: Point;
}

export interface Base {
  /** Wall circle radius, in world units. */
  wallRadius: number;
  structures: Structure[];
}

export const MAX_HOUSES = 10;
const HOUSE_RING_RADIUS = 82;
// Spreads the first houses around the ring instead of clustering them.
const HOUSE_ORDER = [0, 5, 2, 7, 1, 6, 3, 8, 4, 9];

/** Position of the nth house (0-based) relative to the base centre. */
export function housePosition(index: number): Point {
  const angle = -Math.PI / 2 + ((HOUSE_ORDER[index] ?? 0) / MAX_HOUSES) * Math.PI * 2;
  return { x: Math.cos(angle) * HOUSE_RING_RADIUS, y: Math.sin(angle) * HOUSE_RING_RADIUS };
}

export interface World {
  /** The world is a square of this many units, centred on the origin. */
  size: number;
  /** Seed for deterministic decoration such as dunes. */
  seed: number;
  base: Base;
}

export function createBase(): Base {
  return {
    wallRadius: 120,
    structures: [{ id: 'turret-1', type: 'particle-turret', offset: { x: 0, y: 0 } }],
  };
}

export function createWorld(seed = 1): World {
  return { size: 1000, seed, base: createBase() };
}
