import { isCorrect } from './game';
import type { BattleState } from './battle';
import { POPUP_SECONDS, EXPLOSION_SECONDS } from './battle';
import type { Level, Word } from './types';
import type { Point } from './world';

/** Seconds the ground bubbles before the worm strikes. */
export const WORM_WARNING_SECONDS = 6;
/** Seconds the worm stays above ground after it has struck. */
export const WORM_BURST_SECONDS = 1.4;
const WORM_DELAY: readonly [number, number] = [20, 35];
/** A harvester this close to the base is safe from the worm. */
const SAFE_DISTANCE = 190;

export interface Worm {
  /** The harvester it is after. */
  slot: number;
  word: Word;
  pos: Point;
  /** Seconds left until it strikes. */
  ttl: number;
  /** Seconds left of the burst animation once it has struck. */
  burst?: number;
}

const between = (range: readonly [number, number], rand: () => number) => range[0] + rand() * (range[1] - range[0]);

/** The Dune worm only hunts harvesters that are out in the sand; it is not an enemy and needs no kill to finish a level. */
export function stepWorm(state: BattleState, dt: number, level: Level, rand: () => number = Math.random, warningBonus = 0): BattleState {
  const harvesters = state.harvesters ?? [];
  let { worm, wormTimer } = state;
  let result = state;
  if (worm) {
    if (worm.burst !== undefined) {
      const burst = worm.burst - dt;
      worm = burst > 0 ? { ...worm, burst } : undefined;
      if (!worm) wormTimer = between(WORM_DELAY, rand);
    } else {
      const prey = harvesters.find((h) => h.slot === worm!.slot);
      if (!prey || Math.hypot(prey.pos.x, prey.pos.y) < SAFE_DISTANCE) {
        worm = undefined;
        wormTimer = between(WORM_DELAY, rand);
      } else {
        const ttl = worm.ttl - dt;
        if (ttl > 0) {
          worm = { ...worm, ttl, pos: { ...prey.pos } };
        } else {
          worm = { ...worm, ttl: 0, pos: { ...prey.pos }, burst: WORM_BURST_SECONDS };
          result = {
            ...result,
            harvesters: harvesters.filter((h) => h.slot !== prey.slot),
            explosions: [...state.explosions, { pos: { ...prey.pos }, ttl: EXPLOSION_SECONDS }],
            popups: [...state.popups, { pos: { ...prey.pos }, amount: 0, label: 'Eaten by the worm!', ttl: POPUP_SECONDS * 2 }],
          };
        }
      }
    }
  } else if (harvesters.some((h) => Math.hypot(h.pos.x, h.pos.y) >= SAFE_DISTANCE)) {
    wormTimer = (wormTimer ?? between(WORM_DELAY, rand)) - dt;
    if (wormTimer <= 0) {
      const taken = new Set([...state.enemies.map((e) => e.word.id), ...state.pickups.map((p) => p.word.id)]);
      const free = level.words.filter((w) => !taken.has(w.id));
      const word = free[Math.floor(rand() * free.length)];
      const targets = harvesters.filter((h) => Math.hypot(h.pos.x, h.pos.y) >= SAFE_DISTANCE);
      const prey = targets[Math.floor(rand() * targets.length)]!;
      if (word) worm = { slot: prey.slot, word, pos: { ...prey.pos }, ttl: WORM_WARNING_SECONDS + Math.max(0, warningBonus) };
      else wormTimer = 1;
    }
  }
  const next: BattleState = { ...result };
  if (next.harvesters && next.harvesters.length === 0) delete next.harvesters;
  if (worm) next.worm = worm;
  else delete next.worm;
  if (wormTimer !== undefined) next.wormTimer = wormTimer;
  return next;
}

/** Typing the worm's word drives it off before it strikes. */
export function dispelWorm(state: BattleState, typed: string, rand: () => number = Math.random): BattleState | null {
  const worm = state.worm;
  if (!worm || worm.burst !== undefined || !isCorrect(worm.word, typed)) return null;
  const { worm: _gone, ...rest } = state;
  return { ...rest, wormTimer: between(WORM_DELAY, rand), popups: [...state.popups, { pos: { ...worm.pos }, amount: 0, label: 'Worm driven off', ttl: POPUP_SECONDS * 2 }] };
}
