import { describe, expect, it } from 'vitest';
import { difficultySettings, enemyQuota } from './difficulty';
import { createBattle, damageTaken, ENEMY_DAMAGE, ENEMY_GOLD, ENEMY_LIVES, fire, POPUP_SECONDS, STARTING_HEALTH, stepBattle } from './battle';
import type { Level } from './types';
import { createWorld } from './world';

const level: Level = {
  id: 'l',
  name: 'L',
  worldId: 'w',
  week: 1,
  promptLanguage: 'en',
  answerLanguage: 'sv',
  words: [
    { id: 'a', prompt: 'house', answers: ['hus'] },
    { id: 'b', prompt: 'water', answers: ['vatten'] },
  ],
};
const world = createWorld();

describe('battle', () => {
  it('spawns the least-slain word first, one enemy per word', () => {
    let s = createBattle();
    s = stepBattle(s, 0.1, level, ['a'], world, () => 0);
    s = stepBattle(s, 10, level, ['a'], world, () => 0);
    expect(s.enemies.map((e) => e.word.id)).toEqual(['b']);
  });

  it('keeps sending enemies until the difficulty quota is slain, repeating words', () => {
    const d = difficultySettings(4);
    expect(enemyQuota(1, 10)).toBe(10);
    expect(enemyQuota(4, 10)).toBe(25);
    expect(enemyQuota(10, 10)).toBe(55);
    // both words slain once, quota (5) not reached: words come back
    const again = stepBattle(createBattle(), 0.1, level, ['a', 'b'], world, () => 0, 0, d);
    expect(again.enemies).toHaveLength(1);
    // quota reached: nothing more spawns
    const done = stepBattle(createBattle(), 0.1, level, ['a', 'b', 'a', 'b', 'a'], world, () => 0, 0, d);
    expect(done.enemies).toHaveLength(0);
  });

  it('wall reduces damage by 1 per level but never below 1', () => {
    expect(damageTaken('crawler', 0)).toBe(2);
    expect(damageTaken('crawler', 1)).toBe(1);
    expect(damageTaken('crawler', 10)).toBe(1);
    expect(damageTaken('drone', 5)).toBe(1);
  });

  it('spawns the boss only after every regular enemy is slain', () => {
    const boss = difficultySettings(5);
    const slain = ['a', 'b', 'a', 'b', 'a', 'b'];
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, boss);
    expect(s.enemies.some((e) => e.type === 'boss')).toBe(false);
    // quota slain but an enemy is still alive: no boss yet
    const alive = stepBattle(s, 0.1, level, slain, world, () => 0, 0, boss);
    expect(alive.enemies.some((e) => e.type === 'boss')).toBe(false);
    s = { ...s, enemies: [] };
    s = stepBattle(s, 0.1, level, slain, world, () => 0, 0, boss);
    const b = s.enemies.find((e) => e.type === 'boss')!;
    expect(b.lives).toBe(boss.bossLives);
    expect(b.lives).toBeGreaterThan(ENEMY_LIVES.crawler);
    expect(stepBattle({ ...s, enemies: [] }, 0.1, level, slain, world, () => 0, 0, boss).enemies).toHaveLength(0);
    expect(difficultySettings(4).boss).toBe(false);
    expect(difficultySettings(10).boss).toBe(true);
    // difficulty 10 has its own, unique boss
    const slain10 = Array.from({ length: 11 }, (_, i) => (i % 2 ? 'b' : 'a'));
    const last = stepBattle({ ...createBattle(), enemies: [] }, 0.1, level, slain10, world, () => 0, 0, difficultySettings(10));
    expect(last.enemies.some((e) => e.type === 'overlord')).toBe(true);
  });

  it('damages the base when an enemy reaches the wall', () => {
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0);
    s = stepBattle(s, 1000, level, ['a', 'b'], world, () => 0);
    expect(s.enemies).toHaveLength(0);
    expect(s.baseHealth).toBe(STARTING_HEALTH - ENEMY_DAMAGE.scarab);
    expect(s.explosions).toHaveLength(1);
    expect(Math.hypot(s.explosions[0]!.pos.x, s.explosions[0]!.pos.y)).toBeCloseTo(world.base.wallRadius);
  });

  it('destroys the matching enemy and aims the turret at it', () => {
    const s = stepBattle(createBattle(), 0.1, level, [], world, () => 0);
    const word = s.enemies[0]!.word;
    expect(fire(s, 'nope').hit).toBeNull();
    const answer = ` ${word.answers[0]!.toUpperCase()} `;
    const first = fire(s, answer);
    expect(first.killed).toBe(false);
    expect(first.state.enemies[0]!.lives).toBe(ENEMY_LIVES.scarab - 1);
    expect(first.state.popups).toHaveLength(0);
    const r = fire(first.state, answer);
    expect(r.killed).toBe(true);
    expect(r.hit?.word.id).toBe(word.id);
    expect(r.state.enemies).toHaveLength(0);
    expect(r.state.beams).toHaveLength(2);
    expect(r.state.popups).toEqual([{ pos: r.hit!.pos, amount: ENEMY_GOLD[r.hit!.type], ttl: POPUP_SECONDS }]);
    const doubled = fire(first.state, answer, (g) => g * 2);
    expect(doubled.state.popups[0]!.amount).toBe(ENEMY_GOLD[doubled.hit!.type] * 2);
    const later = stepBattle(r.state, POPUP_SECONDS + 0.1, level, ['a', 'b'], world);
    expect(later.popups).toHaveLength(0);
  });
});
