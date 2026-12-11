import { describe, expect, it } from 'vitest';
import { createBattle, stepBattle, type BattleState } from './battle';
import { difficultySettings } from './difficulty';
import { fieldRadius, freeSlot, generateSpiceFields, harvesterStats, harvestSpot, NO_HARVESTERS, sendHarvester, spawnSpiceField, spiceFieldCount, stepHarvester, type HarvesterLevels, type Harvester, type SpiceField } from './harvester';
import type { Level } from './types';
import { createWorld } from './world';

const world = createWorld(1);
const one: HarvesterLevels = { ...NO_HARVESTERS, count: 1 };
const fieldAt = (units = 100): SpiceField => ({ id: 0, pos: { x: 300, y: 0 }, units, maxUnits: units });
const fields = [fieldAt()];

describe('harvester', () => {
  it('starts slow with 1 life and 10 spice capacity, and upgrades add to it', () => {
    expect(harvesterStats(one)).toMatchObject({ capacity: 10, lives: 1, value: 1, speed: 30, heal: 0 });
    expect(harvesterStats({ ...NO_HARVESTERS, count: 3, gold: 4, life: 5, capacity: 10, heal: 2 })).toMatchObject({ capacity: 30, lives: 6, value: 5, heal: 2 });
  });

  it('drives to the field, fills up, returns and unloads for gold', () => {
    let h = sendHarvester(one, world, 0, fields);
    let gold = 0;
    let taken = 0;
    for (let i = 0; i < 4000 && gold === 0; i++) {
      const step = stepHarvester(h, 0.1, world, fields);
      h = step.harvester;
      gold += step.delivered;
      taken += step.mined;
    }
    expect(gold).toBe(10);
    expect(taken).toBeCloseTo(10);
    expect(h.status).toBe('outbound');
    expect(h.spice).toBe(0);
  });

  it('heals per 5 spice per level when it unloads, up to its maximum', () => {
    const levels = { ...one, life: 3, heal: 1 };
    const hurt = { ...sendHarvester(levels, world, 0, fields), status: 'returning' as const, pos: { x: 121, y: 0 }, spice: 10, lives: 1 };
    expect(stepHarvester(hurt, 1, world, fields).harvester.lives).toBe(3);
    expect(stepHarvester({ ...hurt, lives: 3 }, 1, world, fields).harvester.lives).toBe(4);
    expect(stepHarvester({ ...hurt, lives: 4 }, 1, world, fields).harvester.lives).toBe(4);
  });

  it('gives each harvester its own lane and the lowest free slot', () => {
    expect(harvestSpot(fields[0]!.pos, 0)).not.toEqual(harvestSpot(fields[0]!.pos, 1));
    const out = [sendHarvester(one, world, 0, fields), sendHarvester(one, world, 2, fields)];
    expect(freeSlot(out, 3)).toBe(1);
    expect(freeSlot(out, 1)).toBeNull();
  });

  it('spice fields have limited units: bigger when fuller, and a field that runs dry sends the harvester home to wait', () => {
    expect(fieldRadius(200)).toBeGreaterThan(fieldRadius(20));
    expect(fieldRadius(0)).toBe(0);
    const small = [fieldAt(4)];
    let h: Harvester = { ...sendHarvester(one, world, 0, small), status: 'harvesting', pos: harvestSpot(small[0]!.pos, 0) };
    const step = stepHarvester(h, 10, world, small);
    expect(step.mined).toBeCloseTo(4);
    expect(step.harvester.status).toBe('returning');
    h = { ...step.harvester, pos: { x: 121, y: 0 } };
    expect(stepHarvester(h, 1, world, []).harvester.status).toBe('idle');
    expect(sendHarvester(one, world, 0, []).status).toBe('idle');
  });

  it('generates more fields on higher difficulties', () => {
    expect(spiceFieldCount(1, () => 0.99)).toBeLessThan(spiceFieldCount(20, () => 0.99));
    const generated = generateSpiceFields(world, 3, 4, () => 0.5);
    expect(generated).toHaveLength(3);
    expect(generated.every((f) => f.units === 35)).toBe(true);
    expect(generateSpiceFields(world, 1, 10, () => 0.5)[0]!.units).toBe(65);
    expect(new Set(generated.map((f) => f.id)).size).toBe(3);
    expect(generateSpiceFields(world, 1, 4, () => 0)[0]!.units).toBe(21);
    expect(generateSpiceFields(world, 1, 4, () => 0.999)[0]!.units).toBe(49);
  });

  it('spawns a new field with a fresh id', () => {
    const existing = generateSpiceFields(world, 2, 4, () => 0.5);
    const added = spawnSpiceField(existing, 4);
    expect(existing.some((f) => f.id === added.id)).toBe(false);
    expect(added.units).toBeGreaterThanOrEqual(21);
    expect(added.units).toBeLessThanOrEqual(49);
  });

  it('shrinks the field in battle as it is harvested and removes it when empty', () => {
    const level: Level = { id: 'l', worldId: 'w', name: 'L', words: [{ id: 'a', prompt: 'a', answers: ['a'], correct: 'a' }] } as unknown as Level;
    const f = fieldAt(3);
    let state: BattleState = { ...createBattle(5), spawnTimer: 999, fields: [f], harvesters: [{ ...sendHarvester(one, world, 0, [f]), status: 'harvesting' as const, pos: harvestSpot(f.pos, 0) }] };
    state = stepBattle(state, 1, level, [], world, () => 0.5, 0, difficultySettings(1));
    expect(state.fields![0]!.units).toBeLessThan(3);
    for (let i = 0; i < 5; i++) state = stepBattle(state, 1, level, [], world, () => 0.5, 0, difficultySettings(1));
    expect(state.fields).toHaveLength(0);
  });

  it('a turret shoots the nearest regular enemy in range', () => {
    const level: Level = { id: 'l', worldId: 'w', name: 'L', words: [{ id: 'a', prompt: 'a', answers: ['a'], correct: 'a' }] } as unknown as Level;
    const armed = { ...one, turretDamage: 2 };
    expect(harvesterStats(one).turret).toBeUndefined();
    expect(harvesterStats({ ...armed, turretSpeed: 4, turretRadius: 2 }).turret).toEqual({ damage: 2, radius: 130, interval: 3.2 });
    const spot = harvestSpot(fields[0]!.pos, 0);
    const harvester: Harvester = { ...sendHarvester(armed, world, 0, fields), status: 'harvesting', pos: spot };
    const enemy = { id: 1, type: 'scarab' as const, word: level.words[0]!, pos: { x: spot.x + 60, y: spot.y }, lives: 3, maxLives: 3 };
    let state: BattleState = { ...createBattle(5), spawnTimer: 999, fields, harvesters: [{ ...harvester, turret: { ...harvester.turret!, cooldown: 0 } }], enemies: [{ ...enemy, pos: { x: spot.x + 60, y: spot.y } }] };
    state = stepBattle(state, 0.01, level, [], world, () => 0.5, 0, difficultySettings(1));
    expect(state.enemies[0]!.lives).toBeLessThan(3);
    expect(state.beams.some((b) => b.from)).toBe(true);
  });

  it('is destroyed by an enemy that is closer to it than to the base', () => {
    const field = harvestSpot(fields[0]!.pos, 0);
    const level: Level = { id: 'l', worldId: 'w', name: 'L', words: [{ id: 'a', prompt: 'a', answers: ['a'], correct: 'a' }] } as unknown as Level;
    const battle: BattleState = {
      ...createBattle(5),
      spawnTimer: 999,
      fields,
      harvesters: [{ ...sendHarvester(one, world, 0, fields), status: 'harvesting' as const, pos: field }],
      enemies: [{ id: 1, type: 'scarab' as const, word: level.words[0]!, pos: { x: field.x * 1.2, y: field.y * 1.2 }, lives: 1, maxLives: 1 }],
    };
    let state = battle;
    for (let i = 0; i < 200 && state.harvesters; i++) state = stepBattle(state, 0.1, level, [], world, () => 0.5, 0, difficultySettings(1));
    expect(state.harvesters).toBeUndefined();
    expect(state.baseHealth).toBe(5);
    expect(state.enemies).toHaveLength(0);
  });
});
