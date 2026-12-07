import { isCorrect } from './game';
import type { BattleState, Pickup, PickupKind } from './battle';
import type { Level, Word } from './types';
import type { Point } from './world';

export const SHIELD_TAUNT_SECONDS = 8;
const CLOCK_SPEED = 80;
const CLOCK_SECONDS = 13;
const SHIELD_SECONDS = 9;
const PICKUP_DELAY: readonly [number, number] = [18, 30];
const FIRST_PICKUP_DELAY: readonly [number, number] = [6, 12];

export interface PickupSpec {
  owner: string;
  kind: PickupKind;
}

/** The pickup a class gets: chronomancers see clocks, tanks see shields. */
export function pickupKindFor(playerClass: string | null | undefined): PickupKind | null {
  return playerClass === 'chronomancer' ? 'clock' : playerClass === 'tank' ? 'shield' : null;
}

function between(range: readonly [number, number], rand: () => number): number {
  return range[0] + rand() * (range[1] - range[0]);
}

/** Moves and expires pickups and spawns new ones for each owner after a random delay. */
export function stepPickups(state: BattleState, dt: number, level: Level, specs: readonly PickupSpec[], rand: () => number = Math.random, anchors: Record<string, Point> = {}): BattleState {
  const moved = state.pickups
    .map((p) => ({ ...p, pos: { x: p.pos.x + p.vel.x * dt, y: p.pos.y + p.vel.y * dt }, ttl: p.ttl - dt }))
    .filter((p) => p.ttl > 0);
  const pickupTimers = { ...state.pickupTimers };
  const pickups = [...moved];
  let nextId = state.nextId;
  for (const spec of specs) {
    const key = `${spec.owner}:${spec.kind}`;
    const timer = (pickupTimers[key] ?? between(FIRST_PICKUP_DELAY, rand)) - dt;
    pickupTimers[key] = timer;
    if (timer > 0 || pickups.some((p) => p.owner === spec.owner && p.kind === spec.kind)) continue;
    const taken = new Set([...state.enemies.map((e) => e.word.id), ...pickups.map((p) => p.word.id)]);
    const free = level.words.filter((w) => !taken.has(w.id));
    const word = free[Math.floor(rand() * free.length)];
    if (!word) continue;
    pickupTimers[key] = between(PICKUP_DELAY, rand);
    if (spec.kind === 'clock') {
      const y = -260 + rand() * 520;
      pickups.push({ id: nextId++, kind: 'clock', owner: spec.owner, word, pos: { x: -500, y }, vel: { x: CLOCK_SPEED, y: 0 }, ttl: CLOCK_SECONDS });
    } else {
      const angle = rand() * Math.PI * 2;
      const at = anchors[spec.owner] ?? { x: 0, y: 0 };
      pickups.push({ id: nextId++, kind: 'shield', owner: spec.owner, word, pos: { x: at.x + Math.cos(angle) * 210, y: at.y + Math.sin(angle) * 210 }, vel: { x: 0, y: 0 }, ttl: SHIELD_SECONDS });
    }
  }
  return { ...state, pickups, pickupTimers, nextId };
}

/** Removes and returns the owner's pickup whose word matches `typed`. */
export function takePickup(state: BattleState, owner: string, typed: string): { state: BattleState; pickup: Pickup } | null {
  const pickup = state.pickups.find((p) => p.owner === owner && isCorrect(p.word, typed));
  if (!pickup) return null;
  return { state: { ...state, pickups: state.pickups.filter((p) => p.id !== pickup.id) }, pickup };
}

/** Applies a claimed pickup: a clock freezes every enemy, a shield makes `owner` the target. */
export function activatePickup(state: BattleState, pickup: Pickup, freezeSeconds: number): BattleState {
  if (pickup.kind === 'clock') return { ...state, freeze: freezeSeconds };
  return { ...state, taunt: SHIELD_TAUNT_SECONDS, tauntBy: pickup.owner };
}

export type { Word };
