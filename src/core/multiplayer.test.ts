import { describe, expect, it } from 'vitest';
import { spellCooldown } from './buffs';
import { damageTaken } from './battle';
import { baseSlots, coopGoldShare, createMatch, damageAfterBuffs, spellKey, stepMatch, submitAnswer, TEAM, type Match } from './multiplayer';
import type { Loadout } from './upgrades';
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
function withAttack(missile = 3) {
  const m = createMatch('versus', level, 1, [{ id: 'A', name: 'Ann', loadout: loadout({ missile }) }, { id: 'B', name: 'Bob' }], () => 0.5);
  return { ...m, attacks: { ...m.attacks, B: { word: level.words[0]!, ttl: 10 } } };
}

function run(match: ReturnType<typeof createMatch>, seconds: number) {
  let m = match;
  for (let i = 0; i < seconds * 10; i++) m = stepMatch(m, 0.1, world, () => 0.5);
  return m;
}

describe('coopGoldShare', () => {
  it('pools gold with a 10% bonus per player and splits it evenly', () => {
    expect(coopGoldShare(10, 1)).toBe(10);
    expect(coopGoldShare(10, 2)).toBeCloseTo(6);
    expect(coopGoldShare(10, 4) * 4).toBeCloseTo(14);
  });
});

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

  it('needs a missile deck to fire, and the missile deals its level in damage', () => {
    expect(submitAnswer(withAttack(0), 'A', 'aa', () => 0.5).outcome).toBe('miss');
    const missile = submitAnswer(withAttack(3), 'A', 'aa', () => 0.5).match.battles['B']!.enemies.find((e) => e.type === 'missile')!;
    expect(missile.damage).toBe(3);
    expect(damageTaken('missile', 0, missile.damage)).toBe(3);
    expect(damageTaken('missile', 2, missile.damage)).toBe(1);
  });

  it('Mage shots damage nearby enemies and credit their kills', () => {
    const magePlayers = [
      { id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'mage', classPower: 2 }) },
      { id: 'B', name: 'Bob' },
    ];
    const match = createMatch('versus', level, 1, magePlayers, () => 0.5);
    const enemies = [
      { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 100, y: 0 }, lives: 1, maxLives: 1 },
      { id: 2, type: 'scarab' as const, word: level.words[1]!, pos: { x: 150, y: 0 }, lives: 1, maxLives: 1 },
      { id: 3, type: 'drone' as const, word: level.words[2]!, pos: { x: 201, y: 0 }, lives: 1, maxLives: 1 },
    ];
    const withEnemies = { ...match, battles: { ...match.battles, A: { ...match.battles.A!, enemies } } };
    const result = submitAnswer(withEnemies, 'A', 'aa');
    expect(result.outcome).toBe('kill');
    expect(result.gold).toBe(3);
    expect(result.match.battles.A!.enemies.map((enemy) => enemy.id)).toEqual([3]);
    expect(result.match.players[0]!.kills).toBe(2);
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

  it('records co-op kill ownership and position for server-side artifact rolls', () => {
    const m = createMatch('coop', level, 1, players, () => 0.5);
    const enemy = { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 25, y: -40 }, lives: 1, maxLives: 1 };
    const battle = { ...m.battles[TEAM]!, enemies: [enemy] };
    const result = submitAnswer({ ...m, battles: { ...m.battles, [TEAM]: battle } }, 'B', 'aa');
    expect(result.match.artifactKills).toEqual([{ playerId: 'B', enemyType: 'crawler', pos: enemy.pos }]);
  });

  it('is won once the team has slain the quota', () => {
    let m = createMatch('coop', level, 1, players, () => 0.5);
    const quota = Math.round(level.words.length * 1.2 ** (players.length - 1));
    m = { ...m, slain: Array.from({ length: quota }, (_, i) => level.words[i % level.words.length]!.id) };
    expect(stepMatch(m, 0.1, world).over).toEqual({ winner: TEAM });
    expect(m.difficulty.crowd).toBeCloseTo(1.2 ** (players.length - 1));
  });
});

const loadout = (over: Partial<Loadout>): Loadout => ({ wall: 0, lives: 0, houses: 0, laser: 0, missile: 0, playerClass: null, classPower: 0, ...over });

describe('classes', () => {
  it('a healer heals a hurt teammate by 1 plus the heal level', () => {
    const duo = [
      { id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'healer', classPower: 2 }) },
      { id: 'B', name: 'Bob' },
    ];
    const m0 = createMatch('coop', level, 1, duo, () => 0.5);
    const hurt: Match = {
      ...m0,
      players: m0.players.map((p) => (p.id === 'B' ? { ...p, health: 2 } : p)),
      heals: { ...m0.heals, [spellKey('B', 'heal')]: { word: level.words[1]!, ttl: 10 } },
    };
    expect(submitAnswer(hurt, 'B', 'ab').outcome).toBe('miss');
    const r = submitAnswer(hurt, 'A', 'ab');
    expect(r.outcome).toBe('heal');
    expect(r.match.players.find((p) => p.id === 'B')!.health).toBe(5);
  });

  it('each buff has its own word, and typing it casts only that buff', () => {
    const duo = [
      { id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'healer', classPower: 1, healerBuffs: { empower: 2, bulk: 1, shield: 3, divine: 0 } }) },
      { id: 'B', name: 'Bob' },
    ];
    const m0 = createMatch('coop', level, 1, duo, () => 0.5);
    const withWords: Match = {
      ...m0,
      heals: { ...m0.heals, [spellKey('B', 'empower')]: { word: level.words[1]!, ttl: 10 }, [spellKey('B', 'barrier')]: { word: level.words[2]!, ttl: 10 }, [spellKey('B', 'divine')]: { word: level.words[0]!, ttl: 10 } },
    };
    const empowered = submitAnswer(withWords, 'A', 'ab');
    expect(empowered.match.players.find((p) => p.id === 'B')!.buffs).toMatchObject({ empower: 2, empowerTtl: 15, shield: 0 });
    const shielded = submitAnswer(empowered.match, 'A', 'ac').match.players.find((p) => p.id === 'B')!;
    expect(shielded.buffs).toMatchObject({ empower: 2, shield: 6, shieldTtl: 30 });
    // Divine protection is not unlocked, so its word cannot be cast.
    expect(submitAnswer(withWords, 'A', level.words[0]!.answers[0]!).outcome).toBe('miss');
    const bob = { ...shielded, buffs: shielded.buffs! };
    expect(damageAfterBuffs(bob, 4).damage).toBe(0);
    expect(damageAfterBuffs(bob, 8).damage).toBe(2);
    expect(damageAfterBuffs({ ...bob, buffs: { ...bob.buffs, immuneTtl: 5 } }, 99).damage).toBe(0);
  });

  it('outside co-op a healer gets one word per spell and casts each on themselves', () => {
    const duo = [
      { id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'healer', classPower: 1, healerBuffs: { empower: 1, bulk: 0, shield: 2, divine: 0 } }) },
      { id: 'B', name: 'Bob' },
    ];
    const m0 = createMatch('versus', level, 1, duo, () => 0.5);
    const pickup = (id: number, kind: 'heal' | 'barrier', word: number) => ({ id, kind, owner: 'A', word: level.words[word]!, pos: { x: 0, y: 100 }, vel: { x: 0, y: 0 }, ttl: 9 });
    const battle = { ...m0.battles.A!, baseHealth: 2, pickups: [pickup(9, 'heal', 2), pickup(10, 'barrier', 1)] };
    const healed = submitAnswer({ ...m0, battles: { ...m0.battles, A: battle } }, 'A', 'ac');
    expect(healed.outcome).toBe('heal');
    expect(healed.match.battles.A!.baseHealth).toBe(4);
    expect(healed.match.battles.A!.buffs).toBeUndefined();
    const shielded = submitAnswer(healed.match, 'A', 'ab');
    expect(shielded.match.battles.A!.buffs).toMatchObject({ shield: 4 });
    expect(shielded.match.battles.A!.pickupTimers['A:barrier']).toBe(35);
    expect(healed.match.battles.A!.pickupTimers['A:heal']).toBe(10);
  });

  it('Heal swiftness shortens only the heal cooldown', () => {
    expect(spellCooldown('heal', { empower: 0, bulk: 0, shield: 0, divine: 0, swiftness: 4 })).toBe(6);
    expect(spellCooldown('divine', { empower: 0, bulk: 0, shield: 0, divine: 1, swiftness: 4 })).toBe(60);
  });
  it('a chronomancer freezes the battle by typing the clock word', () => {
    const m0 = createMatch('versus', level, 1, [{ id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'chronomancer', classPower: 1 }) }, { id: 'B', name: 'Bob' }], () => 0.5);
    const battle = { ...m0.battles.A!, pickups: [{ id: 9, kind: 'clock' as const, owner: 'A', word: level.words[2]!, pos: { x: 0, y: 100 }, vel: { x: 0, y: 0 }, ttl: 9 }] };
    const r = submitAnswer({ ...m0, battles: { ...m0.battles, A: battle } }, 'A', 'ac');
    expect(r.outcome).toBe('freeze');
    expect(r.match.battles.A!.freeze).toBe(6);
  });

  it('a co-op enemy only hurts the player it targets, reduced by their wall', () => {
    const duo = [
      { id: 'A', name: 'Ann', loadout: loadout({ wall: 1 }) },
      { id: 'B', name: 'Bob' },
    ];
    const m0 = createMatch('coop', level, 1, duo, () => 0.5);
    const slotA = baseSlots(2)[0]!;
    const enemy = { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: slotA.x + 100, y: slotA.y }, lives: 3, maxLives: 3, target: 'A' };
    const m = stepMatch({ ...m0, battles: { [TEAM]: { ...m0.battles[TEAM]!, enemies: [enemy] } } }, 0.1, world, () => 0.5);
    expect(m.players.find((p) => p.id === 'A')!.health).toBe(4);
    expect(m.players.find((p) => p.id === 'B')!.health).toBe(5);
  });

  it('co-op enemies walk towards the base they target, wherever it stands', () => {
    const m0 = createMatch('coop', level, 1, players, () => 0.5);
    const [slotA, slotB] = baseSlots(2);
    const enemy = { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 0, y: -500 }, lives: 3, maxLives: 3, target: 'B' };
    const m = stepMatch({ ...m0, battles: { [TEAM]: { ...m0.battles[TEAM]!, enemies: [enemy] } } }, 1, world, () => 0.5);
    const moved = m.battles[TEAM]!.enemies.find((e) => e.id === 1)!;
    const gap = (s: { x: number; y: number }) => Math.hypot(moved.pos.x - s.x, moved.pos.y - s.y);
    expect(gap(slotB!)).toBeLessThan(Math.hypot(enemy.pos.x - slotB!.x, enemy.pos.y - slotB!.y));
    expect(gap(slotA!)).toBeGreaterThan(gap(slotB!));
  });

  it('a tank shield pulls every opponent enemy into the tank battle in versus', () => {
    const duo = [{ id: 'A', name: 'Ann', loadout: loadout({ playerClass: 'tank' }) }, { id: 'B', name: 'Bob' }];
    const m0 = createMatch('versus', level, 1, duo, () => 0.5);
    const enemy = { id: 1, type: 'crawler' as const, word: level.words[0]!, pos: { x: 300, y: 0 }, lives: 3, maxLives: 3 };
    const m = stepMatch(
      { ...m0, battles: { A: { ...m0.battles.A!, taunt: 5, tauntBy: 'A' }, B: { ...m0.battles.B!, enemies: [enemy] } } },
      0.1,
      world,
      () => 0.5,
    );
    expect(m.battles.B!.enemies).toHaveLength(0);
    expect(m.battles.A!.enemies.map((e) => e.word.id)).toContain('a');
  });
});