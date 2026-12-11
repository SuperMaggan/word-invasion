import { describe, expect, it } from 'vitest';
import { createBattle, type BattleState } from './battle';
import { harvestSpot, NO_HARVESTERS, sendHarvester, type SpiceField } from './harvester';
import type { Level } from './types';
import { createWorld } from './world';
import { dispelWorm, stepWorm, WORM_WARNING_SECONDS } from './worm';

const world = createWorld(1);
const field: SpiceField = { id: 0, pos: { x: 300, y: 0 }, units: 100, maxUnits: 100 };
const level = { id: 'l', worldId: 'w', name: 'L', words: [{ id: 'a', prompt: 'sand', answers: ['zand'] }] } as unknown as Level;
const working = (): BattleState => ({ ...createBattle(5), fields: [field], harvesters: [{ ...sendHarvester({ ...NO_HARVESTERS, count: 1 }, world, 0, [field]), status: 'harvesting' as const, pos: harvestSpot(field.pos, 0) }] });

describe('dune worm', () => {
  it('warns first, then eats the harvester if the word is not typed in time', () => {
    let state = working();
    for (let i = 0; i < 400 && !state.worm; i++) state = stepWorm(state, 0.1, level, () => 0.5);
    expect(state.worm?.ttl).toBeGreaterThan(WORM_WARNING_SECONDS - 1);
    expect(state.harvesters).toHaveLength(1);
    for (let i = 0; i < 70 && !state.worm?.burst; i++) state = stepWorm(state, 0.1, level, () => 0.5);
    expect(state.worm?.burst).toBeDefined();
    expect(state.harvesters).toBeUndefined();
  });

  it('is driven off by typing its word', () => {
    let state = working();
    for (let i = 0; i < 400 && !state.worm; i++) state = stepWorm(state, 0.1, level, () => 0.5);
    expect(dispelWorm(state, 'nope')).toBeNull();
    const after = dispelWorm(state, 'zand')!;
    expect(after.worm).toBeUndefined();
    expect(stepWorm(after, 1, level).harvesters).toHaveLength(1);
  });

  it('leaves harvesters near the base alone', () => {
    let state: BattleState = { ...createBattle(5), harvesters: [sendHarvester({ ...NO_HARVESTERS, count: 1 }, world, 0, [field])] };
    for (let i = 0; i < 500; i++) state = stepWorm(state, 0.1, level, () => 0.5);
    expect(state.worm).toBeUndefined();
  });
});
