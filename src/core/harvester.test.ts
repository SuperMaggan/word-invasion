import { describe, expect, it } from 'vitest';
import { createBattle, stepBattle, type BattleState } from './battle';
import { difficultySettings } from './difficulty';
import { freeSlot, harvesterStats, harvestSpot, NO_HARVESTERS, sendHarvester, stepHarvester, type HarvesterLevels } from './harvester';
import type { Level } from './types';
import { createWorld } from './world';

const world = createWorld(1);
const one: HarvesterLevels = { ...NO_HARVESTERS, count: 1 };

describe('harvester', () => {
  it('starts slow with 1 life and 10 spice capacity, and upgrades add to it', () => {
    expect(harvesterStats(one)).toMatchObject({ capacity: 10, lives: 1, value: 1, speed: 30, heal: 0 });
    expect(harvesterStats({ count: 3, gold: 4, life: 5, capacity: 10, heal: 2 })).toMatchObject({ capacity: 30, lives: 6, value: 5, heal: 2 });
  });

  it('drives to the field, fills up, returns and unloads for gold', () => {
    let h = sendHarvester(one, world);
    let gold = 0;
    for (let i = 0; i < 4000 && gold === 0; i++) {
      const step = stepHarvester(h, 0.1, world);
      h = step.harvester;
      gold += step.delivered;
    }
    expect(gold).toBe(10);
    expect(h.status).toBe('outbound');
    expect(h.spice).toBe(0);
  });

  it('heals per 5 spice per level when it unloads, up to its maximum', () => {
    const levels = { ...one, life: 3, heal: 1 };
    const hurt = { ...sendHarvester(levels, world), status: 'returning' as const, pos: { x: 121, y: 0 }, spice: 10, lives: 1 };
    expect(stepHarvester(hurt, 1, world).harvester.lives).toBe(3);
    expect(stepHarvester({ ...hurt, lives: 3 }, 1, world).harvester.lives).toBe(4);
    expect(stepHarvester({ ...hurt, lives: 4 }, 1, world).harvester.lives).toBe(4);
  });

  it('gives each harvester its own lane and the lowest free slot', () => {
    expect(harvestSpot(world, 0)).not.toEqual(harvestSpot(world, 1));
    const out = [sendHarvester(one, world, 0), sendHarvester(one, world, 2)];
    expect(freeSlot(out, 3)).toBe(1);
    expect(freeSlot(out, 1)).toBeNull();
  });

  it('is destroyed by an enemy that is closer to it than to the base', () => {
    const field = harvestSpot(world, 0);
    const level: Level = { id: 'l', worldId: 'w', name: 'L', words: [{ id: 'a', prompt: 'a', answers: ['a'], correct: 'a' }] } as unknown as Level;
    const battle: BattleState = {
      ...createBattle(5),
      spawnTimer: 999,
      harvesters: [{ ...sendHarvester(one, world), status: 'harvesting' as const, pos: field }],
      enemies: [{ id: 1, type: 'scarab' as const, word: level.words[0]!, pos: { x: field.x * 1.2, y: field.y * 1.2 }, lives: 1, maxLives: 1 }],
    };
    let state = battle;
    for (let i = 0; i < 200 && state.harvesters; i++) state = stepBattle(state, 0.1, level, [], world, () => 0.5, 0, difficultySettings(1));
    expect(state.harvesters).toBeUndefined();
    expect(state.baseHealth).toBe(5);
    expect(state.enemies).toHaveLength(0);
  });
});
