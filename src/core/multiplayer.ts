import { ENEMY_EXP } from './experience';
import { allBossesSlain, clickCloudWord, createBattle, damageTaken, ENEMY_GOLD, fire, isBoss, isDefeated, isSummoned, LETHAL_DAMAGE, stepBattle, swing, cleave, bloodbath, strike, quake, type BattleState, type Enemy } from './battle';
import { coopSettings, difficultySettings, enemyQuota, type DifficultySettings } from './difficulty';
import { activatePickup, bankTime, castMage, mageFollowups, lastBreath, pickupKindsFor, stepPickups, takePickup, type PickupSpec } from './abilities';
import { absorbDamage, applyGuard, applyHaste, applySpell, bulkBonus, empowerBonus, spellCooldown, spellsFor, tickBuffs, type PlayerBuffs, type Spell } from './buffs';
import { isCorrect } from './game';
import type { Level, Word } from './types';
import { focusBonus, surgeBonus, bulwarkChance, fortifyCharges, FORTIFY_SECONDS, quakeDistance, RALLY_SECONDS, retaliateChance, cleaveChance, critGearOf, drainHeal, freezeSeconds, healAmount, mageAreaRadius, planShot, rampageShots, swingDamage, type Fury, type Loadout } from './upgrades';
import type { Point, World } from './world';

export type MatchMode = 'coop' | 'versus';

/** Lives every base starts with in a match, before the player's Lives upgrade. */
export const MATCH_LIVES = 5;
/** How long an attack word stays on a base before it disappears unclaimed. */
export const ATTACK_WORD_SECONDS = 10;
export const HEAL_WORD_SECONDS = 12;
const ATTACK_DELAY: readonly [number, number] = [6, 12];
const SPELLS: readonly Spell[] = ['heal', 'empower', 'bulk', 'barrier', 'divine'];
const SPAWN_RADIUS = 470;
/** Side of the square the match view shows, in world units; bases sit on a ring inside it. */
export const MATCH_VIEW = 1600;
const BASE_RING_RADIUS = 300;
/** Co-op enemies spawn further out, since the bases are no longer at the centre. */
const COOP_SPAWN_RADIUS = 660;

/** Where each player's base sits, in player order; a lone base stays in the middle. */
export function baseSlots(count: number): Point[] {
  if (count <= 1) return [{ x: 0, y: 0 }];
  const start = count === 2 ? 0 : -Math.PI / 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (i / count) * Math.PI * 2;
    return { x: Math.round(Math.cos(angle) * BASE_RING_RADIUS), y: Math.round(Math.sin(angle) * BASE_RING_RADIUS) };
  });
}

function anchorsOf(match: Match): Record<string, Point> {
  const slots = baseSlots(match.players.length);
  return Object.fromEntries(match.players.map((p, i) => [p.id, slots[i]!]));
}

export const NO_LOADOUT: Loadout = { wall: 0, lives: 0, houses: 0, laser: 0, missile: 0, playerClass: null, classPower: 0 };

/** Damage after the player's buffs, and the buffs that remain. */
export function damageAfterBuffs(player: MatchPlayer, damage: number): { damage: number; buffs: PlayerBuffs | undefined } {
  return absorbDamage(player.buffs, damage);
}
export interface MatchPlayer {
  id: string;
  name: string;
  avatar?: string;
  title?: string;
  kills: number;
  missilesSent: number;
  loadout: Loadout;
  health: number;
  maxHealth: number;
  buffs?: PlayerBuffs;
  /** Fraction of a health point Drain has banked so far. */
  drainCarry?: number;
  /** Berserker streak and Rampage charges. */
  fury?: Fury;
  /** Tank: whether Unbreakable has been used. */
  breathSpent?: boolean;
}

/** A word shown at the bottom of a base; whoever types it launches a missile at that base. */
export interface AttackWord {
  word: Word;
  ttl: number;
}

export interface Match {
  mode: MatchMode;
  level: Level;
  difficulty: DifficultySettings;
  players: MatchPlayer[];
  /** Versus: one battle per player id. Co-op: a single shared battle under `TEAM`. */
  battles: Record<string, BattleState>;
  /** Versus only: the attack word currently offered on each player's base. */
  attacks: Record<string, AttackWord | null>;
  attackTimers: Record<string, number>;
  /** Co-op: the words under each player that a healer can type to cast a spell on them, keyed by spellKey. */
  heals: Record<string, AttackWord | null>;
  healTimers: Record<string, number>;
  /** Co-op: word ids of every enemy slain so far, repeats included. */
  slain: string[];
  /** Co-op kills awaiting server-side artifact rolls. */
  artifactKills?: ArtifactKillEvent[];
  /** Set once the match is decided: the winning player's id, or 'team' for a co-op victory. */
  over: { winner: string | null } | null;
}

export interface ArtifactKillEvent {
  playerId: string;
  enemyType: Enemy['type'];
  pos: Point;
}

export const TEAM = 'team';

export function battleKey(match: Match, playerId: string): string {
  return match.mode === 'coop' ? TEAM : playerId;
}

export interface PlayerInit {
  id: string;
  name: string;
  avatar?: string;
  title?: string;
  loadout?: Loadout;
}

export function createMatch(mode: MatchMode, level: Level, difficultyLevel: number, players: PlayerInit[], rand: () => number = Math.random): Match {
  const base = difficultySettings(difficultyLevel);
  // Versus is endless: no boss, and the first base to fall decides it.
  const difficulty = mode === 'versus' ? { ...base, boss: false } : coopSettings(base, players.length);
  const matchPlayers: MatchPlayer[] = players.map((p) => {
    const loadout = p.loadout ?? NO_LOADOUT;
    const maxHealth = MATCH_LIVES + loadout.lives + (loadout.tank?.skin ?? 0);
    return { id: p.id, name: p.name, ...(p.avatar ? { avatar: p.avatar } : {}), ...(p.title ? { title: p.title } : {}), kills: 0, missilesSent: 0, loadout, health: maxHealth, maxHealth };
  });
  const battles: Record<string, BattleState> = {};
  const attacks: Record<string, AttackWord | null> = {};
  const attackTimers: Record<string, number> = {};
  const heals: Record<string, AttackWord | null> = {};
  const healTimers: Record<string, number> = {};
  if (mode === 'coop') {
    battles[TEAM] = createBattle(matchPlayers.reduce((sum, p) => sum + p.maxHealth, 0));
  } else {
    for (const p of matchPlayers) {
      battles[p.id] = createBattle(p.maxHealth);
      attacks[p.id] = null;
      attackTimers[p.id] = between(ATTACK_DELAY, rand);
    }
  }
  return { mode, level, difficulty, players: matchPlayers, battles, attacks, attackTimers, heals, healTimers, slain: [], over: null };
}

function between(range: readonly [number, number], rand: () => number): number {
  return range[0] + rand() * (range[1] - range[0]);
}

function randomWord(level: Level, rand: () => number, avoid: ReadonlySet<string> = new Set()): Word | null {
  const free = level.words.filter((w) => !avoid.has(w.id));
  const pool = free.length > 0 ? free : level.words;
  return pool[Math.floor(rand() * pool.length)] ?? null;
}

function player(match: Match, id: string): MatchPlayer | undefined {
  return match.players.find((p) => p.id === id);
}

export function isEliminated(match: Match, playerId: string): boolean {
  if (match.mode === 'coop') {
    const p = player(match, playerId);
    return !p || p.health <= 0;
  }
  const battle = match.battles[playerId];
  return !battle || isDefeated(battle);
}

/** A leaving player forfeits: their base falls in versus, or they drop out of the co-op team. */
export function forfeit(match: Match, playerId: string): Match {
  if (match.mode === 'versus') {
    const battle = match.battles[playerId];
    if (!battle) return match;
    return { ...match, battles: { ...match.battles, [playerId]: { ...battle, baseHealth: 0 } } };
  }
  return { ...match, players: match.players.map((p) => (p.id === playerId ? { ...p, health: 0 } : p)) };
}

function pickupSpecs(players: readonly MatchPlayer[], coop: boolean): PickupSpec[] {
  const specs: PickupSpec[] = [];
  for (const p of players) {
    if (p.health > 0) for (const kind of pickupKindsFor(p.loadout.playerClass, coop, p.loadout.healerBuffs, p.loadout.doubleSwing, p.loadout.chrono, p.loadout.berserk, p.loadout.tank, p.loadout.mage)) specs.push({ owner: p.id, kind, ...(p.loadout.healerBuffs ? { levels: p.loadout.healerBuffs } : {}) });
  }
  return specs;
}

/** An enemy flying at a base hits the first living base its straight path crosses instead. */
function firstBaseOnPath(from: Point, targetId: string, living: readonly MatchPlayer[], anchors: Record<string, Point>, radius: number): string {
  const goal = anchors[targetId];
  if (!goal) return targetId;
  const dx = goal.x - from.x;
  const dy = goal.y - from.y;
  const len2 = dx * dx + dy * dy;
  let best = targetId;
  let bestT = 1;
  for (const p of living) {
    const a = anchors[p.id];
    if (p.id === targetId || !a || len2 === 0) continue;
    const t = ((a.x - from.x) * dx + (a.y - from.y) * dy) / len2;
    if (t <= 0 || t >= bestT) continue;
    if (Math.hypot(from.x + dx * t - a.x, from.y + dy * t - a.y) < radius) {
      best = p.id;
      bestT = t;
    }
  }
  return best;
}

/** Co-op: applies wall hits to the players the landed enemies were aiming at, then re-aims the survivors. */
function stepCoop(match: Match, before: BattleState, stepped: BattleState, dt: number, rand: () => number, wallRadius: number): { battle: BattleState; players: MatchPlayer[]; hurt: Record<string, number> } {
  const players = match.players.map((p) => ({ ...p }));
  const hurt: Record<string, number> = {};
  const alive = () => players.filter((p) => p.health > 0);
  for (const e of stepped.landed) {
    const target = players.find((p) => p.id === e.target && p.health > 0) ?? alive()[0];
    if (!target) continue;
    const bulk = bulkBonus(target.buffs);
    let damage = damageTaken(e.type, target.loadout.wall + bulk, e.damage);
    if (before.taunt > 0 && before.tauntBy === target.id && damage < LETHAL_DAMAGE) damage = Math.max(1, Math.ceil(damage / 2));
    const tauntBlocked = before.taunt > 0 && before.tauntBy === target.id && damage < LETHAL_DAMAGE && rand() < bulwarkChance(target.loadout.tank?.bulwark ?? 0);
    const left = tauntBlocked ? { damage: 0, buffs: undefined } : damageAfterBuffs(target, damage);
    if (left.buffs) target.buffs = left.buffs;
    target.health = Math.max(0, target.health - left.damage);
    const breath = lastBreath(target.health, target.loadout.tank?.unbreakable ?? 0, target.breathSpent ?? false, [e]);
    if (breath !== null) {
      target.health = Math.min(target.maxHealth, breath);
      target.breathSpent = true;
    }
    hurt[target.id] = (hurt[target.id] ?? 0) + 1;
    if (target.fury) target.fury = { ...target.fury, streak: 0 };
  }
  let battle = stepPickups(stepped, dt, match.level, pickupSpecs(players, true), rand, anchorsOf(match));
  const living = alive();
  const tank = battle.taunt > 0 ? living.find((p) => p.id === battle.tauntBy) : undefined;
  const anchors = anchorsOf(match);
  const enemies: Enemy[] = battle.enemies.map((e) => {
    let target = tank?.id ?? (e.target && living.some((p) => p.id === e.target) ? e.target : living[e.id % Math.max(1, living.length)]?.id);
    if (!target) return e;
    target = firstBaseOnPath(e.pos, target, living, anchors, wallRadius);
    return target === e.target ? e : { ...e, target };
  });
  battle = { ...battle, enemies, baseHealth: players.reduce((s, p) => s + p.health, 0) };
  return { battle, players, hurt };
}

/** Tank Retaliation: each hit a tank took may strike back at the 2 nearest enemies. Kills count for the tank, but earn no gold. */
function retaliate(match: Match, hurt: Record<string, number>, rand: () => number): Match {
  let next = match;
  for (const [id, count] of Object.entries(hurt)) {
    const chance = retaliateChance(player(next, id)?.loadout.tank?.retaliate ?? 0);
    if (chance <= 0) continue;
    for (let i = 0; i < count; i++) {
      if (rand() >= chance) continue;
      const key = battleKey(next, id);
      const struck = strike(next.battles[key]!, 2, 1, anchorsOf(next)[id] ?? { x: 0, y: 0 }, undefined, anchorsOf(next)[id], next.level.words, rand);
      next = settleHits(next, id, struck.state, struck.hits).match;
    }
  }
  return next;
}

/** Versus: while a tank's shield is active every other base's enemies are redirected into the tank's battle. */
function redirectToTank(battles: Record<string, BattleState>, players: readonly MatchPlayer[], rand: () => number): Record<string, BattleState> {
  const tank = players.find((p) => battles[p.id]!.taunt > 0 && !isDefeated(battles[p.id]!));
  if (!tank) return battles;
  const tankBattle = battles[tank.id]!;
  let nextId = tankBattle.nextId;
  const incoming: Enemy[] = [];
  const result = { ...battles };
  for (const p of players) {
    if (p.id === tank.id || isDefeated(battles[p.id]!) || battles[p.id]!.enemies.length === 0) continue;
    for (const e of battles[p.id]!.enemies) {
      const angle = rand() * Math.PI * 2;
      incoming.push({ ...e, id: nextId++, pos: { x: Math.cos(angle) * SPAWN_RADIUS, y: Math.sin(angle) * SPAWN_RADIUS } });
    }
    result[p.id] = { ...battles[p.id]!, enemies: [] };
  }
  if (incoming.length === 0) return battles;
  result[tank.id] = { ...tankBattle, enemies: [...tankBattle.enemies, ...incoming], nextId };
  return result;
}

/** Key of the word that casts `spell` on `targetId` in `Match.heals`. */
export const spellKey = (targetId: string, spell: Spell): string => `${targetId}:${spell}`;

function stepHeals(match: Match, battle: BattleState, players: readonly MatchPlayer[], dt: number, rand: () => number): Pick<Match, 'heals' | 'healTimers'> {
  const heals = { ...match.heals };
  const healTimers = { ...match.healTimers };
  const onScreen = new Set([...battle.enemies.map((e) => e.word.id), ...battle.pickups.map((p) => p.word.id), ...Object.values(heals).flatMap((h) => (h ? [h.word.id] : []))]);
  for (const target of players) {
    const healers = players.filter((p) => p.id !== target.id && p.health > 0 && p.loadout.playerClass === 'healer');
    for (const spell of SPELLS) {
      const key = spellKey(target.id, spell);
      const casters = healers.filter((h) => spellsFor(h.loadout.healerBuffs).includes(spell));
      const castable = target.health > 0 && casters.length > 0 && (spell !== 'heal' || target.health < target.maxHealth);
      const current = heals[key];
      // Spells start on cooldown and keep cooling down while no word is up.
      const cooldown = casters.length > 0 ? Math.min(...casters.map((h) => spellCooldown(spell, h.loadout.healerBuffs))) : 0;
      if (!castable) {
        heals[key] = null;
        if (casters.length > 0) healTimers[key] = Math.max(0, (healTimers[key] ?? cooldown) - dt);
        continue;
      }
      if (current) {
        const ttl = current.ttl - dt;
        heals[key] = ttl > 0 ? { ...current, ttl } : null;
        if (ttl <= 0) healTimers[key] = cooldown;
        continue;
      }
      const timer = (healTimers[key] ?? cooldown) - dt;
      healTimers[key] = Math.max(0, timer);
      if (timer <= 0) {
        const word = randomWord(match.level, rand, onScreen);
        if (word) {
          heals[key] = { word, ttl: HEAL_WORD_SECONDS };
          onScreen.add(word.id);
        }
      }
    }
  }
  return { heals, healTimers };
}
/** Advances the whole match by `dt` seconds. */
export function stepMatch(match: Match, dt: number, world: World, rand: () => number = Math.random): Match {
  if (match.over) return match;

  if (match.mode === 'coop') {
    const before = match.battles[TEAM]!;
    // Per-player walls are applied in stepCoop, so the shared battle has none.
    const stepped = stepBattle(before, dt, match.level, match.slain, world, rand, 0, match.difficulty, { anchors: anchorsOf(match), spawnRadius: COOP_SPAWN_RADIUS });
    const { battle, players, hurt } = stepCoop(match, before, stepped, dt, rand, world.base.wallRadius);
    let next: Match = { ...match, players: players.map(({ buffs, ...p }) => { const ticked = tickBuffs(buffs, dt); return ticked ? { ...p, buffs: ticked } : p; }), battles: { [TEAM]: battle } };
    next = { ...next, ...stepHeals(next, battle, players, dt, rand) };
    next = retaliate(next, hurt, rand);
    const quota = enemyQuota(match.difficulty.level, match.level.words.length, match.difficulty.crowd);
    if (isDefeated(battle)) next = { ...next, over: { winner: null } };
    else if (!match.difficulty.boss && match.slain.length >= quota) next = { ...next, over: { winner: TEAM } };
    return next;
  }

  let battles: Record<string, BattleState> = {};
  const spent = new Set<string>();
  const hurt: Record<string, number> = {};
  for (const p of match.players) {
    const battle = match.battles[p.id]!;
    if (isDefeated(battle)) {
      battles[p.id] = battle;
      continue;
    }
    // Versus battles are endless, so no slain list is passed and the quota never runs out.
    const block = p.loadout.tank?.bulwark ?? 0;
    const stepped = stepBattle(battle, dt, match.level, [], world, rand, p.loadout.wall, match.difficulty, block > 0 ? { tauntBlock: bulwarkChance(block) } : undefined);
    const breath = lastBreath(stepped.baseHealth, p.loadout.tank?.unbreakable ?? 0, p.breathSpent ?? false, stepped.landed);
    if (breath !== null) spent.add(p.id);
    if (stepped.landed.length > 0) hurt[p.id] = stepped.landed.length;
    battles[p.id] = stepPickups(breath !== null ? { ...stepped, baseHealth: Math.min(p.maxHealth, breath) } : stepped, dt, match.level, pickupSpecs([p], false), rand);
  }
  battles = redirectToTank(battles, match.players, rand);
  const players = match.players.map((p) => ({ ...p, ...(spent.has(p.id) ? { breathSpent: true } : {}), health: Math.max(0, battles[p.id]!.baseHealth), ...(p.fury && battles[p.id]!.landed.length > 0 ? { fury: { ...p.fury, streak: 0 } } : {}) }));
  let next: Match = { ...match, battles, players };

  const attacks = { ...match.attacks };
  const attackTimers = { ...match.attackTimers };
  for (const p of match.players) {
    if (isDefeated(battles[p.id]!)) {
      attacks[p.id] = null;
      continue;
    }
    const current = attacks[p.id];
    if (current) {
      const ttl = current.ttl - dt;
      attacks[p.id] = ttl > 0 ? { ...current, ttl } : null;
      if (ttl <= 0) attackTimers[p.id] = between(ATTACK_DELAY, rand);
    } else {
      const timer = (attackTimers[p.id] ?? 0) - dt;
      attackTimers[p.id] = timer;
      if (timer <= 0) {
        const onScreen = new Set(battles[p.id]!.enemies.map((e) => e.word.id));
        const word = randomWord(match.level, rand, onScreen);
        if (word) attacks[p.id] = { word, ttl: ATTACK_WORD_SECONDS };
      }
    }
  }
  next = { ...next, attacks, attackTimers };
  next = retaliate(next, hurt, rand);

  const alive = match.players.filter((p) => !isDefeated(battles[p.id]!));
  if (alive.length <= 1) next = { ...next, over: { winner: alive[0]?.id ?? null } };
  return next;
}

export type Outcome = 'miss' | 'hit' | 'kill' | 'missile' | 'freeze' | 'taunt' | 'heal' | 'swing' | 'spell' | 'guard' | 'rampage' | 'chrono' | 'share' | 'cloud' | 'cloudbad';

export interface SubmitResult {
  match: Match;
  /** What the answer did, for feedback to the typist. */
  outcome: Outcome;
  /** Base gold of an enemy this answer destroyed; the client applies its own multipliers. */
  gold: number;
  /** Experience of the enemies this answer destroyed; shared in full in co-op. */
  exp?: number;
}

/** A player clicks a word on a wordcloud boss. A wrong word costs that player 1 health. */
export function submitClick(match: Match, playerId: string, enemyId: number, index: number): SubmitResult {
  const miss: SubmitResult = { match, outcome: 'miss', gold: 0 };
  if (match.over || match.mode !== 'coop' || !Number.isInteger(enemyId) || !Number.isInteger(index) || isEliminated(match, playerId)) return miss;
  const key = battleKey(match, playerId);
  const clicked = clickCloudWord(match.battles[key]!, enemyId, index);
  if (!clicked.result) return miss;
  let battle = clicked.state;
  let players = match.players;
  if (clicked.result === 'bad') {
    players = players.map((p) => (p.id === playerId ? { ...p, health: Math.max(0, p.health - 1) } : p));
    battle = { ...battle, baseHealth: players.reduce((s, p) => s + p.health, 0) };
  }
  return { match: { ...match, players, battles: { ...match.battles, [key]: battle } }, outcome: clicked.result === 'ok' ? 'cloud' : 'cloudbad', gold: 0 };
}

/** Co-op gold is pooled, boosted by 10% per player (1.2 for two, 1.3 for three...), and split evenly. */
export function coopGoldShare(gold: number, players: number): number {
  if (players <= 1) return gold;
  return (gold * (1 + players / 10)) / players;
}

/** Books a player's hits: kills count for them, coop kills are slain, a berserker's Drain heals them, and a coop boss kill can win the match. */
function settleHits(match: Match, playerId: string, state: BattleState, hits: { enemy: Enemy; killed: boolean }[]): { match: Match; gold: number; exp: number } {
  const key = battleKey(match, playerId);
  let next: Match = { ...match, battles: { ...match.battles, [key]: state } };
  const kills = hits.filter((h) => h.killed);
  const killed = kills.filter(({ enemy }) => !isSummoned(enemy.type));
  const gold = killed.reduce((sum, { enemy }) => sum + ENEMY_GOLD[enemy.type], 0);
  const exp = killed.reduce((sum, { enemy }) => sum + ENEMY_EXP[enemy.type], 0);
  if (match.mode === 'coop' && killed.length > 0) {
    next = {
      ...next,
      artifactKills: [
        ...(match.artifactKills ?? []),
        ...killed.map(({ enemy }) => ({ playerId, enemyType: enemy.type, pos: enemy.pos })),
      ],
    };
  }
  if (kills.length === 0) return { match: next, gold, exp };
  next = {
    ...next,
    players: next.players.map((p) => (p.id === playerId ? { ...p, kills: p.kills + killed.length, ...(p.loadout.playerClass === 'berserker' || p.loadout.playerClass === 'mage' ? { fury: { rampage: 0, ...p.fury, streak: (p.fury?.streak ?? 0) + kills.length } } : {}) } : p)),
    slain: match.mode === 'coop' ? [...match.slain, ...killed.map(({ enemy }) => enemy.word.id)] : match.slain,
  };
  const me = player(next, playerId)!;
  if (me.loadout.playerClass === 'chronomancer') next = { ...next, battles: { ...next.battles, [key]: bankTime(next.battles[key]!, kills.length, me.loadout.chrono?.bank ?? 0) } };
  const level = me.loadout.playerClass === 'berserker' ? me.loadout.drain ?? 0 : 0;
  if (level > 0) {
    let carry = me.drainCarry ?? 0;
    let healed = 0;
    for (const { enemy } of kills) {
      const drained = drainHeal(carry, enemy.maxLives, level);
      carry = drained.carry;
      healed += drained.heal;
    }
    const players = next.players.map((p) => (p.id === playerId ? { ...p, drainCarry: carry, health: p.health > 0 ? Math.min(p.maxHealth, p.health + healed) : p.health } : p));
    const battle = next.battles[key]!;
    const baseHealth = match.mode === 'coop' ? players.reduce((s, p) => s + p.health, 0) : Math.min(me.maxHealth, battle.baseHealth + healed);
    next = { ...next, players, battles: { ...next.battles, [key]: { ...battle, baseHealth } } };
  }
  if (match.mode === 'coop' && killed.some(({ enemy }) => isBoss(enemy.type)) && allBossesSlain(state, match.difficulty)) next = { ...next, over: { winner: TEAM } };
  return { match: next, gold, exp };
}
/**
 * A player submits a typed answer. It is tried in turn against the enemies attacking their own base,
 * their class pickup (clock or shield), the heal words under hurt teammates (healers, co-op), and
 * finally, in versus, the attack words shown on opponents' bases.
 */
export function submitAnswer(match: Match, playerId: string, typed: string, rand: () => number = Math.random): SubmitResult {
  const result = answer(match, playerId, typed, rand);
  const me = player(match, playerId);
  // A wrong word ends a berserker's kill streak.
  if (result.outcome !== 'miss' || !typed || !me?.fury?.streak) return result;
  return { ...result, match: patchPlayer(result.match, playerId, { fury: { ...me.fury, streak: 0 } }) };
}

function patchPlayer(match: Match, playerId: string, patch: Partial<MatchPlayer>): Match {
  return { ...match, players: match.players.map((p) => (p.id === playerId ? { ...p, ...patch } : p)) };
}

/** Last stand: gives the player mount health back, in the shared pool for co-op. */
function healPlayer(match: Match, playerId: string, amount: number): Match {
  const players = match.players.map((p) => (p.id === playerId && p.health > 0 ? { ...p, health: Math.min(p.maxHealth, p.health + amount) } : p));
  const key = battleKey(match, playerId);
  const battle = match.battles[key]!;
  const me = players.find((p) => p.id === playerId)!;
  const baseHealth = match.mode === 'coop' ? players.reduce((s, p) => s + p.health, 0) : Math.min(me.maxHealth, battle.baseHealth + amount);
  return { ...match, players, battles: { ...match.battles, [key]: { ...battle, baseHealth } } };
}

function answer(match: Match, playerId: string, typed: string, rand: () => number): SubmitResult {
  const miss: SubmitResult = { match, outcome: 'miss', gold: 0 };
  const me = player(match, playerId);
  if (match.over || !me || isEliminated(match, playerId)) return miss;

  const key = battleKey(match, playerId);
  const origin = match.mode === 'coop' ? anchorsOf(match)[playerId] : undefined;
  const splashRadius = me.loadout.playerClass === 'mage' ? mageAreaRadius(me.loadout.classPower) : 0;
  const surged = surgeBonus(me.loadout.mage?.surge ?? 0, me.fury?.streak ?? 0);
  const baseDamage = 1 + me.loadout.laser + empowerBonus(me.buffs ?? match.battles[key]!.buffs) + surged;
  const berserker = me.loadout.playerClass === 'berserker';
  const berserk = berserker ? me.loadout.berserk : undefined;
  const gear = critGearOf(me.loadout.artifacts);
  const plan = planShot(berserk, me.fury ?? { streak: 0, rampage: 0 }, me.health, baseDamage, berserker ? me.loadout.classPower : 0, berserker ? me.loadout.critDamage ?? 0 : 0, rand, gear);
  const result = fire(match.battles[key]!, typed, undefined, plan.damage, origin, match.level.words, rand, splashRadius, plan.crit, plan.execute, focusBonus(me.loadout.mage?.focus ?? 0));
  if (result.hit) {
    let state = result.state;
    const hits = [...(result.hits ?? [])];
    if (berserk && rand() < cleaveChance(berserk.cleave)) {
      const cleft = cleave(state, result.hit.pos, result.hit.id, undefined, origin, match.level.words, rand);
      state = cleft.state;
      hits.push(...cleft.hits);
    }
    if (me.loadout.mage) {
      const follow = mageFollowups(state, hits, me.loadout.mage, me.loadout.classPower, undefined, origin, match.level.words, rand);
      state = follow.state;
      hits.push(...follow.hits);
    }
    let from = match;
    if (berserker) from = patchPlayer(from, playerId, { fury: plan.fury });
    else if (surged > 0) from = patchPlayer(from, playerId, { fury: { streak: 0, rampage: 0 } });
    let settled = settleHits(from, playerId, state, hits);
    if (plan.heal > 0) settled = { ...settled, match: healPlayer(settled.match, playerId, plan.heal) };
    return { match: settled.match, outcome: hits.some((hit) => hit.killed) ? 'kill' : 'hit', gold: settled.gold, exp: settled.exp };
  }

  const taken = takePickup(match.battles[key]!, playerId, typed);
  if (taken) {
    const battle = activatePickup(taken.state, taken.pickup, freezeSeconds(me.loadout.classPower), { amount: healAmount(me.loadout.classPower), levels: me.loadout.healerBuffs }, { levels: me.loadout.chrono, tank: me.loadout.tank, tauntLevel: me.loadout.classPower, anchors: anchorsOf(match), ...(match.mode === 'coop' ? { spawnRadius: COOP_SPAWN_RADIUS } : {}) });
    if (taken.pickup.kind === 'haste' && match.mode === 'coop') {
      const players = match.players.map((p) => (p.id === playerId ? { ...p, buffs: applyHaste(p.buffs, me.loadout.chrono?.haste ?? 0) } : p));
      return { match: { ...match, players, battles: { ...match.battles, [key]: battle } }, outcome: 'chrono', gold: 0 };
    }
    const cast = me.loadout.mage ? castMage(battle, taken.pickup.kind, me.loadout.mage, undefined, origin, match.level.words, rand) : null;
    if (cast) {
      const settled = settleHits(match, playerId, cast.state, cast.hits);
      return { match: settled.match, outcome: 'spell', gold: settled.gold, exp: settled.exp };
    }
    if (taken.pickup.kind === 'fortify' && match.mode === 'coop') {
      const guard = fortifyCharges(me.loadout.tank?.fortify ?? 0);
      const players = match.players.map((p) => (p.id === playerId ? { ...p, buffs: applyGuard(p.buffs, guard, FORTIFY_SECONDS) } : p));
      return { match: { ...match, players, battles: { ...match.battles, [key]: taken.state } }, outcome: 'guard', gold: 0 };
    }
    if (taken.pickup.kind === 'shield' && match.mode === 'coop' && (me.loadout.tank?.rally ?? 0) > 0) {
      const players = match.players.map((p) => (p.id !== playerId && p.health > 0 ? { ...p, buffs: applyGuard(p.buffs, me.loadout.tank!.rally, RALLY_SECONDS) } : p));
      return { match: { ...match, players, battles: { ...match.battles, [key]: battle } }, outcome: 'taunt', gold: 0 };
    }
    if (taken.pickup.kind === 'quake') {
      const shaken = quake(battle, quakeDistance(me.loadout.tank?.quake ?? 0), undefined, origin, match.level.words, rand, anchorsOf(match), match.mode === 'coop' ? COOP_SPAWN_RADIUS : undefined);
      const settled = settleHits(match, playerId, shaken.state, shaken.hits);
      return { match: settled.match, outcome: 'swing', gold: settled.gold, exp: settled.exp };
    }
    if (taken.pickup.kind === 'whirlwind') {
      const swung = swing(battle, 2, swingDamage(baseDamage, me.loadout.doubleSwing ?? 0), undefined, origin, match.level.words, rand);
      const settled = settleHits(match, playerId, swung.state, swung.hits);
      return { match: settled.match, outcome: 'swing', gold: settled.gold, exp: settled.exp };
    }
    if (taken.pickup.kind === 'rampage') {
      return { match: patchPlayer({ ...match, battles: { ...match.battles, [key]: battle } }, playerId, { fury: { streak: me.fury?.streak ?? 0, rampage: rampageShots(me.loadout.berserk?.rampage ?? 0) } }), outcome: 'rampage', gold: 0 };
    }
    if (taken.pickup.kind === 'bloodbath') {
      const bathed = bloodbath(battle, undefined, origin, match.level.words, rand);
      const settled = settleHits(match, playerId, bathed.state, bathed.hits);
      return { match: settled.match, outcome: 'swing', gold: settled.gold, exp: settled.exp };
    }
    return { match: { ...match, battles: { ...match.battles, [key]: battle } }, outcome: taken.pickup.kind === 'rewind' || taken.pickup.kind === 'haste' || taken.pickup.kind === 'stasis' ? 'chrono' : taken.pickup.kind === 'clock' ? 'freeze' : taken.pickup.kind === 'shield' ? 'taunt' : taken.pickup.kind === 'fortify' || taken.pickup.kind === 'bash' ? 'guard' : 'heal', gold: 0 };
  }

  if (match.mode === 'coop') {
    if (me.loadout.playerClass !== 'healer') return miss;
    const mine = spellsFor(me.loadout.healerBuffs);
    const cast = match.players.flatMap((p) => (p.id !== playerId && p.health > 0 ? mine.map((spell) => ({ target: p, spell })) : [])).find(({ target, spell }) => {
      const word = match.heals[spellKey(target.id, spell)];
      return word && isCorrect(word.word, typed);
    });
    if (!cast) return miss;
    const { target, spell } = cast;
    return {
      outcome: 'heal',
      gold: 0,
      match: {
        ...match,
        players: match.players.map((p) => {
          if (p.id !== target.id) return p;
          const buffs = applySpell(p.buffs, spell, me.loadout.healerBuffs);
          const health = spell === 'heal' ? Math.min(p.maxHealth, p.health + healAmount(me.loadout.classPower)) : p.health;
          return { ...p, health, ...(buffs ? { buffs } : {}) };
        }),
        heals: { ...match.heals, [spellKey(target.id, spell)]: null },
        healTimers: { ...match.healTimers, [spellKey(target.id, spell)]: spellCooldown(spell, me.loadout.healerBuffs) },
      },
    };
  }

  for (const victim of match.players) {
    const attack = match.attacks[victim.id];
    if (me.loadout.missile < 1 || victim.id === playerId || !attack || isDefeated(match.battles[victim.id]!) || !isCorrect(attack.word, typed)) continue;
    const battle = match.battles[victim.id]!;
    const onScreen = new Set(battle.enemies.map((e) => e.word.id));
    const word = randomWord(match.level, rand, onScreen);
    if (!word) return miss;
    const angle = rand() * Math.PI * 2;
    const missile = {
      id: battle.nextId,
      type: 'missile' as const,
      word,
      pos: { x: Math.cos(angle) * SPAWN_RADIUS, y: Math.sin(angle) * SPAWN_RADIUS },
      lives: 1,
      maxLives: 1,
      damage: me.loadout.missile,
    };
    return {
      outcome: 'missile',
      gold: 0,
      match: {
        ...match,
        battles: { ...match.battles, [victim.id]: { ...battle, enemies: [...battle.enemies, missile], nextId: battle.nextId + 1 } },
        attacks: { ...match.attacks, [victim.id]: null },
        attackTimers: { ...match.attackTimers, [victim.id]: between(ATTACK_DELAY, rand) },
        players: match.players.map((p) => (p.id === playerId ? { ...p, missilesSent: p.missilesSent + 1 } : p)),
      },
    };
  }
  return miss;
}
