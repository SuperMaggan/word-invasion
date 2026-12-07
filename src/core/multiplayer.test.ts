import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch, submitAnswer, TEAM } from './multiplayer';
import type { Level } from './types';
import { createWorld } from './world';

const level: Level = {
  id: 'l',
  name: 'L',
  worldId: 'w',
  week: 1,
  promptLanguage: 'sv',
  answerLanguage: 'en',
  words: ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => ({ id: x, prompt: `p${x}`, answers: [`a${x}`] })),
};
const world = createWorld();
const players = [
  { id: 'A', name: 'Ann' },
  { id: 'B', name: 'Bob' },
];

/** A fresh match where B's base is offering an attack word and nobody has any enemies yet. */
function withAttack() {
  const m = createMatch('versus', level, 1, players, () => 0.5);
  return { ...m, attacks: { ...m.attacks, B: { word: level.words[0]!, ttl: 10 } } };
}

function run(match: ReturnType<typeof createMatch>, seconds: number) {
  let m = match;
  for (let i = 0; i < seconds * 10; i++) m = stepMatch(m, 0.1, world, () => 0.5);
  return m;
}

describe('versus', () => {
  it('offers an attack word on each base and launches a missile when an opponent answers it', () => {
    const m = run(createMatch('versus', level, 1, players, () => 0.5), 13);
    expect(m.attacks['B']).not.toBeNull();
    const result = submitAnswer(withAttack(), 'A', 'aa', () => 0.5);
    expect(result.outcome).toBe('missile');
    expect(result.match.battles['B']!.enemies.some((e) => e.type === 'missile')).toBe(true);
    expect(result.match.attacks['B']).toBeNull();
    expect(result.match.players[0]!.missilesSent).toBe(1);
  });

  it('cannot claim your own base attack word', () => {
    expect(submitAnswer(withAttack(), 'B', 'aa').outcome).toBe('miss');
  });

  it('lets the victim destroy the missile by typing its word, without counting as a kill', () => {
    const sent = submitAnswer(withAttack(), 'A', 'aa', () => 0.5).match;
    const missile = sent.battles['B']!.enemies.find((e) => e.type === 'missile')!;
    const result = submitAnswer(sent, 'B', missile.word.answers[0]!);
    expect(result.outcome).toBe('kill');
    expect(result.match.battles['B']!.enemies.some((e) => e.id === missile.id)).toBe(false);
    expect(result.match.players[1]!.kills).toBe(0);
  });

  it('ends when one base is left standing', () => {
    let m = createMatch('versus', level, 1, players, () => 0.5);
    m = { ...m, battles: { ...m.battles, B: { ...m.battles['B']!, baseHealth: 0 } } };
    m = stepMatch(m, 0.1, world);
    expect(m.over).toEqual({ winner: 'A' });
  });
});

describe('co-op', () => {
  it('shares one battle and counts kills per player', () => {
    let m = createMatch('coop', level, 1, players, () => 0.5);
    expect(Object.keys(m.battles)).toEqual([TEAM]);
    m = run(m, 5);
    const enemy = m.battles[TEAM]!.enemies[0]!;
    const result = submitAnswer(m, 'B', enemy.word.answers[0]!);
    expect(result.match.players.map((p) => p.kills)).toEqual([0, enemy.lives <= 1 ? 1 : 0]);
  });

  it('is won once the team has slain the quota', () => {
    let m = createMatch('coop', level, 1, players, () => 0.5);
    m = { ...m, slain: level.words.map((w) => w.id) };
    expect(stepMatch(m, 0.1, world).over).toEqual({ winner: TEAM });
  });
});
