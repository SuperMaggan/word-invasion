import { describe, expect, it } from 'vitest';
import { difficultySettings, enemyQuota } from './difficulty';
import { type BattleState, ANSWER_SECONDS, allBossesSlain, clickCloudWord, cloudHit, cloudSlot, createBattle, damageTaken, ENEMY_DAMAGE, ENEMY_EXP, ENEMY_GOLD, ENEMY_LIVES, fire, isShielded, isSummoned, makeCloud, MISSED_ANSWER_SECONDS, POPUP_SECONDS, rewind, stasis, cleave, bloodbath, bash, quake, strike, chainStrike, scorch, nova, missiles, meteor, STARTING_HEALTH, stepBattle } from './battle';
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
  it('spawns on a stretched ring when the screen is taller than wide', () => {
    // rand 0.25 puts the enemy straight below the base.
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0.25);
    const square = s.enemies[0]!.pos.y;
    s = stepBattle(createBattle(), 0.1, level, [], world, () => 0.25, 0, difficultySettings(1), { spawnStretch: { x: 1, y: 2 } });
    expect(s.enemies[0]!.pos.y).toBeCloseTo(square * 2);
    const slow = stepBattle(s, 1, level, [], world, () => 0.25, 0, difficultySettings(1), { spawnStretch: { x: 1, y: 2 } });
    const base = stepBattle(stepBattle(createBattle(), 0.1, level, [], world, () => 0.25), 1, level, [], world, () => 0.25);
    // Straight down, the stretched enemy covers twice the distance in the same time.
    expect(s.enemies[0]!.pos.y - slow.enemies[0]!.pos.y).toBeCloseTo(2 * (square - base.enemies[0]!.pos.y));
  });

  it('spawns the least-slain word first, one enemy per word', () => {
    let s = createBattle();
    s = stepBattle(s, 0.1, level, ['a'], world, () => 0);
    s = stepBattle(s, 10, level, ['a'], world, () => 0);
    expect(s.enemies.map((e) => e.word.id)).toEqual(['b']);
  });

  it('keeps sending enemies until the difficulty quota is slain, repeating words', () => {
    const d = difficultySettings(3);
    expect(enemyQuota(1, 10)).toBe(10);
    expect(enemyQuota(5, 10)).toBe(30);
    expect(enemyQuota(7, 10)).toBe(40);
    expect([4, 8, 9, 10].map((d) => enemyQuota(d, 10))).toEqual([0, 0, 0, 0]);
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
    expect(damageTaken('boss', 10)).toBeGreaterThan(100);
    expect(damageTaken('raid', 10)).toBeGreaterThan(100);
  });

  it('splashes damage to enemies within the configured radius', () => {
    const enemies = [
      { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 100, y: 0 }, lives: 3, maxLives: 3 },
      { id: 2, type: 'scarab' as const, word: level.words[1]!, pos: { x: 140, y: 0 }, lives: 2, maxLives: 2 },
    ];
    const state = { ...createBattle(), enemies };
    const result = fire(state, 'hus', undefined, 1, undefined, [], Math.random, 50);
    expect(result.hits?.map(({ enemy, killed }) => [enemy.id, killed])).toEqual([[1, false], [2, false]]);
    expect(result.state.enemies.map((enemy) => enemy.lives)).toEqual([2, 1]);
  });

  it('chains damage to the nearest enemy other than the original target', () => {
    const enemies = [
      { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 100, y: 0 }, lives: 1, maxLives: 1 },
      { id: 2, type: 'scarab' as const, word: level.words[1]!, pos: { x: 110, y: 0 }, lives: 2, maxLives: 2 },
      { id: 3, type: 'scarab' as const, word: level.words[0]!, pos: { x: 150, y: 0 }, lives: 2, maxLives: 2 },
    ];
    const chained = chainStrike({ ...createBattle(), enemies }, enemies[0]!.pos, 1, 2);
    expect(chained.hits.map(({ enemy, killed }) => [enemy.id, killed])).toEqual([[2, true]]);
    expect(chained.state.enemies.map((enemy) => enemy.id)).toEqual([1, 3]);
  });

  it('boss levels send the boss first, and only the boss counts towards the level', () => {
    const boss = difficultySettings(4);
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, boss);
    expect(s.enemies[0]!.type).toBe('boss');
    const b = s.enemies[0]!;
    expect(b.lives).toBe(boss.bossLives);
    expect(b.lives).toBeGreaterThan(ENEMY_LIVES.crawler);
    s = stepBattle({ ...s, enemies: [] }, 0.1, level, [], world, () => 0, 0, boss);
    expect(s.enemies).toHaveLength(0);
    expect(difficultySettings(3).boss).toBe(false);
    expect([4, 8, 9, 10].every((d) => difficultySettings(d).boss)).toBe(true);
    expect(difficultySettings(20).bosses).toEqual(['wordcloud', 'boss', 'overlord', 'raid']);
    expect(difficultySettings(12).bossType).toBe('wordcloud');
    expect(difficultySettings(17).bossType).toBe('overlord');
    expect(difficultySettings(5).boss).toBe(false);
    // difficulty 9 has the overlord, 10 the raid boss
    const o = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, difficultySettings(9));
    expect(o.enemies[0]!.type).toBe('overlord');
    const last = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, difficultySettings(10));
    expect(last.enemies[0]!.type).toBe('raid');
  });

  it('damages the base when an enemy reaches the wall', () => {
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0);
    s = stepBattle(s, 1000, level, ['a', 'b'], world, () => 0);
    expect(s.enemies).toHaveLength(0);
    expect(s.baseHealth).toBe(STARTING_HEALTH - ENEMY_DAMAGE.scarab);
    expect(s.explosions).toHaveLength(1);
    expect(Math.hypot(s.explosions[0]!.pos.x, s.explosions[0]!.pos.y)).toBeCloseTo(world.base.wallRadius);
  });

  it('shows the correct answer drifting away from where an enemy hit the wall', () => {
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0);
    const answer = s.enemies[0]!.word.answers[0];
    s = stepBattle(s, 1000, level, ['a', 'b'], world, () => 0);
    expect(s.missed).toHaveLength(1);
    const m = s.missed[0]!;
    expect(m.text).toBe(answer);
    expect(m.drift.x * m.pos.x + m.drift.y * m.pos.y).toBeGreaterThan(0);
    expect(stepBattle(s, MISSED_ANSWER_SECONDS + 0.1, level, ['a', 'b'], world, () => 0).missed).toHaveLength(0);
  });

  it('only spawns one-life enemies on difficulty 1 and 2 and at most two lives on 3', () => {
    for (const d of [1, 2]) {
      const s = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, difficultySettings(d));
      expect(s.enemies.map((e) => [e.lives, e.maxLives])).toEqual([[1, 1]]);
    }
    // rand 0 picks a scarab (2 lives), 0.3 a crawler (3 lives)
    const three = stepBattle(createBattle(), 0.1, level, [], world, () => 0.3, 0, difficultySettings(3));
    expect(three.enemies[0]).toMatchObject({ type: 'crawler', lives: 2, maxLives: 2 });
    const four = stepBattle(createBattle(), 0.1, level, [], world, () => 0.3, 0, difficultySettings(5));
    expect(four.enemies[0]).toMatchObject({ type: 'crawler', lives: ENEMY_LIVES.crawler });
  });

  it('destroys the matching enemy and aims the turret at it', () => {
    const s = stepBattle(createBattle(), 0.1, level, [], world, () => 0, 0, difficultySettings(3));
    const word = s.enemies[0]!.word;
    expect(fire(s, 'nope').hit).toBeNull();
    const answer = ` ${word.answers[0]!.toUpperCase()} `;
    const first = fire(s, answer);
    expect(first.killed).toBe(false);
    expect(first.state.enemies[0]!.lives).toBe(ENEMY_LIVES.scarab - 1);
    expect(first.state.popups).toMatchObject([{ damage: 1, amount: 0 }]);
    const r = fire(first.state, answer);
    expect(r.killed).toBe(true);
    expect(r.hit?.word.id).toBe(word.id);
    expect(r.state.enemies).toHaveLength(0);
    expect(r.state.beams).toHaveLength(2);
    expect(r.state.popups).toEqual([
      { pos: first.state.popups[0]!.pos, amount: 0, damage: 1, ttl: POPUP_SECONDS },
      { pos: r.hit!.pos, amount: 0, damage: 1, ttl: POPUP_SECONDS },
      { pos: r.hit!.pos, amount: ENEMY_GOLD[r.hit!.type], exp: ENEMY_EXP[r.hit!.type], ttl: POPUP_SECONDS },
      { pos: r.hit!.pos, amount: 0, answer: word.answers[0], ttl: ANSWER_SECONDS },
    ]);
    const doubled = fire(first.state, answer, (g) => g * 2);
    expect(doubled.state.popups.find((p) => p.amount > 0)!.amount).toBe(ENEMY_GOLD[doubled.hit!.type] * 2);
    const later = stepBattle(r.state, ANSWER_SECONDS + 0.1, level, ['a', 'b'], world);
    expect(later.popups).toHaveLength(0);
  });

  it('a frozen battle halts enemies and spawning', () => {
    let s = stepBattle(createBattle(), 0.1, level, [], world, () => 0);
    s = stepBattle(s, 10, level, [], world, () => 0);
    const frozen = { ...s, freeze: 5 };
    const after = stepBattle(frozen, 2, level, [], world, () => 0);
    expect(after.enemies.map((e) => e.pos)).toEqual(frozen.enemies.map((e) => e.pos));
    expect(after.freeze).toBeCloseTo(3);
  });

  it('chronomancer tools: rewind, stasis, cleave, bloodbath, bash, quake, strike, scorch, nova, missiles, meteor, slow field and time warp', () => {
    const crawler = { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 300, y: 0 }, lives: 3, maxLives: 3 };
    const boss = { id: 2, type: 'boss' as const, word: level.words[1]!, pos: { x: 0, y: 200 }, lives: 5, maxLives: 5 };
    const base = { ...createBattle(), enemies: [crawler, boss], bossSpawned: true, spawnTimer: 0 };
    expect(rewind(base, 100).enemies[0]!.pos.x).toBeCloseTo(400);
    expect(rewind(base, 1000).enemies[0]!.pos.x).toBeCloseTo(470);
    expect(stasis(base, 8).enemies.map((e) => e.stasis)).toEqual([undefined, 8]);
    const held = stepBattle(stasis(base, 8), 1, level, ['a'], world, () => 0);
    expect(held.enemies.find((e) => e.id === 2)!.pos).toEqual(boss.pos);
    expect(held.enemies.find((e) => e.id === 2)!.stasis).toBeCloseTo(7);
    const ending = { ...base, freeze: 0.1, afterFreeze: { slow: 0.5, warp: 3 } };
    const after = stepBattle(ending, 0.2, level, ['a'], world, () => 0);
    expect(after).toMatchObject({ slowFactor: 0.5, slowTtl: 5, warpTtl: 3, afterFreeze: undefined });
    const warped = stepBattle({ ...base, warpTtl: 3 }, 0.1, level, [], world, () => 0);
    expect(warped.enemies).toHaveLength(2);
    const slowed = stepBattle({ ...base, enemies: [crawler], slowTtl: 5, slowFactor: 0.5 }, 1, level, ['a'], world, () => 0);
    const normal = stepBattle({ ...base, enemies: [crawler] }, 1, level, ['a'], world, () => 0);
    expect(300 - slowed.enemies[0]!.pos.x).toBeCloseTo((300 - normal.enemies[0]!.pos.x) / 2);
  });

  it('bosses fire projectiles carrying a word', () => {
    const d = difficultySettings(4);
    const boss = { id: 1, type: 'boss' as const, word: level.words[0]!, pos: { x: 400, y: 0 }, lives: 5, maxLives: 5 };
    const s = stepBattle({ ...createBattle(), enemies: [boss], bossSpawned: true, bossShotTimer: 0.05 }, 0.1, level, ['a'], world, () => 0, 0, d);
    expect(s.enemies.filter((e) => e.type === 'missile')).toHaveLength(1);
  });

  it('regular enemies keep spawning while a boss is alive', () => {
    const d = difficultySettings(4);
    const boss = { id: 1, type: 'boss' as const, word: level.words[0]!, pos: { x: 400, y: 0 }, lives: 5, maxLives: 5 };
    const s = stepBattle({ ...createBattle(), enemies: [boss], bossSpawned: true, spawnTimer: 0 }, 0.1, level, [], world, () => 0, 0, d);
    expect(s.enemies.filter((e) => e.type !== 'boss' && e.type !== 'missile')).toHaveLength(1);
  });

  it('carriers release hatchlings that never count towards the quota', () => {
    const d = difficultySettings(7);
    const carrier = { id: 1, type: 'carrier' as const, word: level.words[0]!, pos: { x: 400, y: 0 }, lives: 4, maxLives: 4, spawnTimer: 0.05 };
    const s = stepBattle({ ...createBattle(), enemies: [carrier], spawnTimer: 99 }, 0.1, level, [], world, () => 0, 0, d);
    expect(s.enemies.map((e) => e.type)).toEqual(['carrier', 'hatchling']);
    expect(s.enemies[1]!.word.id).toBe('b');
    expect(isSummoned('hatchling')).toBe(true);
    expect(ENEMY_GOLD.hatchling).toBe(0);
  });

  it('runners and carriers only appear from difficulties 6 and 7', () => {
    const types = (d: number) => {
      const seen = new Set<string>();
      for (let i = 0; i < 200; i++) {
        const s = stepBattle(createBattle(), 0.1, level, [], world, () => i / 200, 0, difficultySettings(d));
        for (const e of s.enemies) seen.add(e.type);
      }
      return seen;
    };
    expect(types(5).has('runner')).toBe(false);
    expect(types(6).has('runner')).toBe(true);
    expect(types(6).has('carrier')).toBe(false);
    expect(types(7).has('carrier')).toBe(true);
  });

  it('the wordcloud boss is shielded until every correct word is clicked', () => {
    const words = ['hus', 'vatten', 'bord', 'stol', 'katt', 'hund'].map((a, i) => ({ id: `w${i}`, prompt: a, answers: [a] }));
    const cloud = makeCloud(words, Math.random);
    expect(cloud).toHaveLength(8);
    expect(cloud.filter((w) => w.correct)).toHaveLength(4);
    expect(new Set(cloud.map((w) => w.text)).size).toBe(8);
    for (const w of cloud.filter((c) => !c.correct)) expect(words.some((x) => x.answers[0] === w.text)).toBe(false);

    const boss = { id: 1, type: 'wordcloud' as const, word: level.words[0]!, pos: { x: 300, y: 0 }, lives: 34, maxLives: 34, cloud, shielded: true };
    let state: BattleState = { ...createBattle(), enemies: [boss] };
    expect(fire(state, 'hus', undefined, 1).hit).toBeNull();

    const wrong = cloud.findIndex((w) => !w.correct);
    const bad = clickCloudWord(state, 1, wrong);
    expect(bad.result).toBe('bad');
    expect(bad.state.enemies[0]!.cloud![wrong]!.flash).toBeGreaterThan(0);

    const hit = cloudHit(state, { x: 300 + cloudSlot(2).x, y: cloudSlot(2).y });
    expect(hit).toEqual({ enemyId: 1, index: 2 });

    cloud.forEach((w, i) => {
      if (!w.correct) return;
      const r = clickCloudWord(state, 1, i);
      expect(r.result).toBe('ok');
      state = r.state;
    });
    expect(isShielded(state.enemies[0]!)).toBe(false);
    expect(fire(state, 'hus', undefined, 1).hit?.id).toBe(1);
  });

  it('a shielded wordcloud boss stays put and teleports every 10 seconds, then advances once unshielded', () => {
    const boss = { id: 1, type: 'wordcloud' as const, word: level.words[0]!, pos: { x: 100, y: 50 }, lives: 20, maxLives: 20, cloud: [], shielded: true };
    const start: BattleState = { ...createBattle(), enemies: [boss], bossSpawned: true, spawnTimer: 99 };
    const settings = difficultySettings(12);
    let state = stepBattle(start, 9, level, [], world, () => 0.5, 0, settings);
    expect(state.enemies.find((e) => e.type === 'wordcloud')!.pos).toEqual({ x: 100, y: 50 });
    state = stepBattle(state, 1.5, level, [], world, () => 0.5, 0, settings);
    expect(state.enemies.find((e) => e.type === 'wordcloud')!.pos).not.toEqual({ x: 100, y: 50 });
    const open = { ...state, enemies: state.enemies.map((e) => ({ ...e, shielded: false })) };
    const before = Math.hypot(open.enemies[0]!.pos.x, open.enemies[0]!.pos.y);
    const after = stepBattle(open, 1, level, [], world, () => 0.5, 0, settings).enemies.find((e) => e.type === 'wordcloud')!;
    expect(Math.hypot(after.pos.x, after.pos.y)).toBeLessThan(before);
  });

  it('difficulty 20 sends one of each boss in turn and only ends once all are slain', () => {
    const settings = difficultySettings(20);
    expect([...settings.bosses].sort()).toEqual(['boss', 'overlord', 'raid', 'wordcloud']);
    let state: BattleState = createBattle();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      state = stepBattle({ ...state, spawnTimer: 99 }, 7, level, [], world, () => 0.5, 0, settings);
      const boss = state.enemies.find((e) => ['boss', 'overlord', 'raid', 'wordcloud'].includes(e.type))!;
      seen.push(boss.type);
      expect(allBossesSlain(state, settings)).toBe(false);
      state = { ...state, enemies: state.enemies.filter((e) => e.id !== boss.id) };
    }
    expect(new Set(seen).size).toBe(4);
    expect(allBossesSlain(state, settings)).toBe(true);
  });

  it('the raid boss also deploys regular enemies', () => {
    const d = difficultySettings(10);
    const raid = { id: 1, type: 'raid' as const, word: level.words[0]!, pos: { x: 400, y: 0 }, lives: 250, maxLives: 250 };
    const s = stepBattle({ ...createBattle(), enemies: [raid], bossSpawned: true, bossShotTimer: 0.05 }, 0.1, level, ['a'], world, () => 0, 0, d);
    expect(s.enemies.filter((e) => e.type !== 'raid' && e.type !== 'missile')).toHaveLength(1);
    const m = stepBattle({ ...createBattle(), enemies: [raid], bossSpawned: true, bossShotTimer: 0.05 }, 0.1, level, ['a'], world, () => 0.9, 0, d);
    expect(m.enemies.filter((e) => e.type === 'missile')).toHaveLength(1);
  });

  it('a boss gets a new word after every hit it survives', () => {
    const boss = { id: 1, type: 'boss' as const, word: level.words[0]!, pos: { x: 400, y: 0 }, lives: 5, maxLives: 5 };
    const r = fire({ ...createBattle(), enemies: [boss] }, level.words[0]!.answers[0]!, undefined, 1, undefined, level.words, () => 0);
    expect(r.killed).toBe(false);
    expect(r.hit!.word.id).toBe(level.words[0]!.id);
    expect(r.state.enemies[0]!.word.id).not.toBe(level.words[0]!.id);
  });

  it('laser damage removes several lives at once', () => {
    const s = { ...createBattle(), enemies: [{ id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 100, y: 0 }, lives: 3, maxLives: 3 }] };
    const hit = fire(s, 'hus', undefined, 2);
    expect(hit.killed).toBe(false);
    expect(hit.state.enemies[0]!.lives).toBe(1);
    expect(fire(s, 'hus', undefined, 3).killed).toBe(true);
  });  it('bloodbath kills weak regular enemies and cleave hits the nearest other one', () => {
    const base = createBattle();
    const mk = (id: number, x: number, lives: number) => ({ id, type: 'walker', pos: { x, y: 0 }, lives, maxLives: 3, word: { id: `w${id}`, text: 'a', translation: 'a' } }) as unknown as BattleState['enemies'][number];
    const state = { ...base, enemies: [mk(1, 0, 1), mk(2, 10, 2), mk(3, 50, 3)] };
    const bath = bloodbath(state);
    expect(bath.state.enemies.map((e) => e.id)).toEqual([3]);
    const cleft = cleave(state, { x: 0, y: 0 }, 1);
    expect(cleft.hits[0]!.enemy.id).toBe(2);
    expect(cleft.state.enemies.find((e) => e.id === 2)!.lives).toBe(1);
  });
  it('tank bash stuns nearby enemies, strike hits the nearest and quake damages all', () => {
    const mk = (id: number, x: number, lives: number) => ({ id, type: 'walker', pos: { x, y: 0 }, lives, maxLives: 3, word: { id: `w${id}`, text: 'a', translation: 'a' } }) as unknown as BattleState['enemies'][number];
    const state = { ...createBattle(), enemies: [mk(1, 100, 2), mk(2, 900, 3)] };
    const bashed = bash(state, 3, 300);
    expect(bashed.enemies.map((e) => e.stasis)).toEqual([3, undefined]);
    expect(strike(state, 1, 1, { x: 0, y: 0 }).hits.map((h) => h.enemy.id)).toEqual([1]);
    expect(quake(state, 50).state.enemies.map((e) => e.lives)).toEqual([1, 2]);
  });  it('mage spells: scorch by radius, nova slows, missiles pick the weakest, meteor hits around the toughest', () => {
    const mk = (id: number, x: number, lives: number) => ({ id, type: 'walker', pos: { x, y: 0 }, lives, maxLives: 5, word: { id: `w${id}`, text: 'a', translation: 'a' } }) as unknown as BattleState['enemies'][number];
    const state = { ...createBattle(), enemies: [mk(1, 100, 1), mk(2, 120, 4), mk(3, 900, 2)] };
    expect(scorch(state, { x: 0, y: 0 }, 400, 1).hits.map((h) => h.enemy.id)).toEqual([1, 2]);
    expect(nova(state, 4, 0.5)).toMatchObject({ slowTtl: 4, slowFactor: 0.5 });
    expect(missiles(state, 2).hits.map((h) => h.enemy.id).sort()).toEqual([1, 3]);
    const hit = meteor(state, 3, 100);
    expect(hit.hits.map((h) => h.enemy.id).sort()).toEqual([1, 2]);
    expect(hit.state.enemies.map((e) => e.id)).toEqual([2, 3]);
  });});
