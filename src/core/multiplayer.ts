import { createBattle, fire, isBoss, isDefeated, stepBattle, type BattleState } from './battle';
import { difficultySettings, enemyQuota, type DifficultySettings } from './difficulty';
import { isCorrect } from './game';
import type { Level, Word } from './types';
import type { World } from './world';

export type MatchMode = 'coop' | 'versus';

/** Lives every base has in a match; upgrades are not used so everyone starts equal. */
export const MATCH_LIVES = 5;
/** How long an attack word stays on a base before it disappears unclaimed. */
export const ATTACK_WORD_SECONDS = 10;
const ATTACK_DELAY: readonly [number, number] = [6, 12];

export interface MatchPlayer {
  id: string;
  name: string;
  kills: number;
  missilesSent: number;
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
  /** Co-op: word ids of every enemy slain so far, repeats included. */
  slain: string[];
  /** Set once the match is decided: the winning player's id, or 'team' for a co-op victory. */
  over: { winner: string | null } | null;
}

export const TEAM = 'team';

export function battleKey(match: Match, playerId: string): string {
  return match.mode === 'coop' ? TEAM : playerId;
}

export function createMatch(
  mode: MatchMode,
  level: Level,
  difficultyLevel: number,
  players: { id: string; name: string }[],
  rand: () => number = Math.random,
): Match {
  const base = difficultySettings(difficultyLevel);
  // Versus is endless: no boss, and the first base to fall decides it.
  const difficulty = mode === 'versus' ? { ...base, boss: false } : base;
  const battles: Record<string, BattleState> = {};
  const attacks: Record<string, AttackWord | null> = {};
  const attackTimers: Record<string, number> = {};
  if (mode === 'coop') {
    battles[TEAM] = createBattle(MATCH_LIVES);
  } else {
    for (const p of players) {
      battles[p.id] = createBattle(MATCH_LIVES);
      attacks[p.id] = null;
      attackTimers[p.id] = nextAttackDelay(rand);
    }
  }
  return {
    mode,
    level,
    difficulty,
    players: players.map((p) => ({ ...p, kills: 0, missilesSent: 0 })),
    battles,
    attacks,
    attackTimers,
    slain: [],
    over: null,
  };
}

function nextAttackDelay(rand: () => number): number {
  return ATTACK_DELAY[0] + rand() * (ATTACK_DELAY[1] - ATTACK_DELAY[0]);
}

function randomWord(level: Level, rand: () => number, avoid: ReadonlySet<string> = new Set()): Word | null {
  const free = level.words.filter((w) => !avoid.has(w.id));
  const pool = free.length > 0 ? free : level.words;
  return pool[Math.floor(rand() * pool.length)] ?? null;
}

export function isEliminated(match: Match, playerId: string): boolean {
  const battle = match.battles[battleKey(match, playerId)];
  return !battle || isDefeated(battle);
}

/** Advances the whole match by `dt` seconds. */
export function stepMatch(match: Match, dt: number, world: World, rand: () => number = Math.random): Match {
  if (match.over) return match;
  const battles: Record<string, BattleState> = {};
  for (const [key, battle] of Object.entries(match.battles)) {
    // Versus battles are endless, so no slain list is passed and the quota never runs out.
    const slain = match.mode === 'coop' ? match.slain : [];
    battles[key] = isDefeated(battle) ? battle : stepBattle(battle, dt, match.level, slain, world, rand, 0, match.difficulty);
  }
  let next: Match = { ...match, battles };

  if (match.mode === 'coop') {
    const quota = enemyQuota(match.difficulty.level, match.level.words.length);
    const teamBattle = battles[TEAM]!;
    if (isDefeated(teamBattle)) next = { ...next, over: { winner: null } };
    else if (!match.difficulty.boss && match.slain.length >= quota) next = { ...next, over: { winner: TEAM } };
    return next;
  }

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
      if (ttl <= 0) attackTimers[p.id] = nextAttackDelay(rand);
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

  const alive = match.players.filter((p) => !isDefeated(battles[p.id]!));
  if (alive.length <= 1) next = { ...next, over: { winner: alive[0]?.id ?? null } };
  return next;
}

export interface SubmitResult {
  match: Match;
  /** What the answer did, for feedback to the typist. */
  outcome: 'miss' | 'hit' | 'kill' | 'missile';
}

/**
 * A player submits a typed answer. It is first tried against the enemies attacking their own base;
 * in versus it can otherwise claim an attack word shown on an opponent's base, launching a missile there.
 */
export function submitAnswer(match: Match, playerId: string, typed: string, rand: () => number = Math.random): SubmitResult {
  const miss: SubmitResult = { match, outcome: 'miss' };
  if (match.over || isEliminated(match, playerId)) return miss;

  const key = battleKey(match, playerId);
  const result = fire(match.battles[key]!, typed);
  if (result.hit) {
    let next: Match = { ...match, battles: { ...match.battles, [key]: result.state } };
    if (result.killed && result.hit.type !== 'missile') {
      next = {
        ...next,
        players: next.players.map((p) => (p.id === playerId ? { ...p, kills: p.kills + 1 } : p)),
        slain: match.mode === 'coop' ? [...match.slain, result.hit.word.id] : match.slain,
      };
      if (match.mode === 'coop' && isBoss(result.hit.type)) next = { ...next, over: { winner: TEAM } };
    }
    return { match: next, outcome: result.killed ? 'kill' : 'hit' };
  }

  if (match.mode !== 'versus') return miss;
  for (const victim of match.players) {
    const attack = match.attacks[victim.id];
    if (victim.id === playerId || !attack || isDefeated(match.battles[victim.id]!) || !isCorrect(attack.word, typed)) continue;
    const battle = match.battles[victim.id]!;
    const onScreen = new Set(battle.enemies.map((e) => e.word.id));
    const word = randomWord(match.level, rand, onScreen);
    if (!word) return miss;
    const angle = rand() * Math.PI * 2;
    const radius = 470;
    const missile = {
      id: battle.nextId,
      type: 'missile' as const,
      word,
      pos: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
      lives: 1,
      maxLives: 1,
    };
    return {
      outcome: 'missile',
      match: {
        ...match,
        battles: { ...match.battles, [victim.id]: { ...battle, enemies: [...battle.enemies, missile], nextId: battle.nextId + 1 } },
        attacks: { ...match.attacks, [victim.id]: null },
        attackTimers: { ...match.attackTimers, [victim.id]: nextAttackDelay(rand) },
        players: match.players.map((p) => (p.id === playerId ? { ...p, missilesSent: p.missilesSent + 1 } : p)),
      },
    };
  }
  return miss;
}
