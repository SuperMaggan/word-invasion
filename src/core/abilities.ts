import { applySpell, isSpell, spellCooldown, spellsFor, type HealerBuffLevels } from './buffs';
import { isCorrect } from './game';
import type { BattleState, Pickup, PickupKind } from './battle';
import type { Level, Word } from './types';
import type { Point } from './world';

export const SHIELD_TAUNT_SECONDS = 8;
const CLOCK_SPEED = 80;
const CLOCK_SECONDS = 13;
const SHIELD_SECONDS = 9;
const PICKUP_DELAY: readonly [number, number] = [18, 30];

export interface PickupSpec {
  owner: string;
  kind: PickupKind;
  /** Healer levels, which set a spell's cooldown. */
  levels?: HealerBuffLevels;
}

/** The pickups a class gets: chronomancers see clocks, tanks see shields, healers one word per spell to cast on themselves (in co-op they cast on each other instead). */
export function pickupKindsFor(playerClass: string | null | undefined, coop = false, healerLevels?: HealerBuffLevels): PickupKind[] {
  if (playerClass === 'chronomancer') return ['clock'];
  if (playerClass === 'tank') return ['shield'];
  return playerClass === 'healer' && !coop ? spellsFor(healerLevels) : [];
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
    const first = isSpell(spec.kind) ? spellCooldown(spec.kind, spec.levels) : between(PICKUP_DELAY, rand);
    const timer = (pickupTimers[key] ?? first) - dt;
    pickupTimers[key] = Math.max(0, timer);
    if (timer > 0 || pickups.some((p) => p.owner === spec.owner && p.kind === spec.kind)) continue;
    const taken = new Set([...state.enemies.map((e) => e.word.id), ...pickups.map((p) => p.word.id)]);
    const free = level.words.filter((w) => !taken.has(w.id));
    const word = free[Math.floor(rand() * free.length)];
    if (!word) continue;
    pickupTimers[key] = isSpell(spec.kind) ? spellCooldown(spec.kind, spec.levels) : between(PICKUP_DELAY, rand);
    if (spec.kind === 'clock') {
      const y = -260 + rand() * 520;
      pickups.push({ id: nextId++, kind: 'clock', owner: spec.owner, word, pos: { x: -500, y }, vel: { x: CLOCK_SPEED, y: 0 }, ttl: CLOCK_SECONDS });
    } else {
      // Only above the base: below it the typed word and the screen edge hide the pickup.
      const angle = Math.PI + 0.3 + rand() * (Math.PI - 0.6);
      const at = anchors[spec.owner] ?? { x: 0, y: 0 };
      pickups.push({ id: nextId++, kind: spec.kind, owner: spec.owner, word, pos: { x: at.x + Math.cos(angle) * 210, y: at.y + Math.sin(angle) * 210 }, vel: { x: 0, y: 0 }, ttl: SHIELD_SECONDS });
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
/** What a healer's own heal restores and the levels of the buffs they cast on themselves. */
export interface SelfHeal {
  amount: number;
  levels?: HealerBuffLevels;
}

export function activatePickup(state: BattleState, pickup: Pickup, freezeSeconds: number, selfHeal?: SelfHeal): BattleState {
  if (pickup.kind === 'clock') return { ...state, freeze: freezeSeconds };
  if (isSpell(pickup.kind)) {
    const pickupTimers = { ...state.pickupTimers, [`${pickup.owner}:${pickup.kind}`]: spellCooldown(pickup.kind, selfHeal?.levels) };
    if (pickup.kind === 'heal') return { ...state, pickupTimers, baseHealth: Math.min(state.maxHealth, state.baseHealth + (selfHeal?.amount ?? 0)) };
    const buffs = applySpell(state.buffs, pickup.kind, selfHeal?.levels);
    return { ...state, pickupTimers, ...(buffs ? { buffs } : {}) };
  }
  return { ...state, taunt: SHIELD_TAUNT_SECONDS, tauntBy: pickup.owner };
}

export type { Word };

/** One ability shown on the HUD: `remaining` is the seconds until its word appears, 0 while it is available. */
export interface AbilityStatus {
  kind: PickupKind;
  remaining: number;
}

/** The abilities `owner` has in this battle: available while their word is on the field, otherwise counting down. */
export function abilityStatuses(state: BattleState, owner: string, kinds: readonly PickupKind[]): AbilityStatus[] {
  return kinds.map((kind) => {
    const onField = state.pickups.some((p) => p.owner === owner && p.kind === kind);
    return { kind, remaining: onField ? 0 : Math.max(0, state.pickupTimers[`${owner}:${kind}`] ?? 0) };
  });
}
