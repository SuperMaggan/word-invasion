import type { BattleState } from '../core/battle';
import { battleKey, type Match, type MatchMode } from '../core/multiplayer';

export const MAX_PLAYERS = 4;
export const DEFAULT_PORT = 8787;

export interface RoomPlayer {
  id: string;
  name: string;
}

export interface PlayerView extends RoomPlayer {
  kills: number;
  missilesSent: number;
  health: number;
  maxHealth: number;
  /** The word shown at the bottom of this player's base (versus); the answer is never sent. */
  attack: { prompt: string; ttl: number } | null;
}

export interface MatchSnapshot {
  mode: MatchMode;
  /** The battle the receiving player takes part in; answers are stripped. */
  battle: BattleState;
  players: PlayerView[];
  over: { winner: string | null } | null;
}

export type ClientMessage =
  | { t: 'join'; room: string; name: string; mode: MatchMode }
  | { t: 'config'; levelId: string; difficulty: number }
  | { t: 'start' }
  | { t: 'answer'; text: string }
  | { t: 'leave' };

export type ServerMessage =
  | {
      t: 'lobby';
      room: string;
      mode: MatchMode;
      you: string;
      host: string;
      players: RoomPlayer[];
      levelId: string | null;
      difficulty: number;
    }
  | { t: 'state'; snapshot: MatchSnapshot }
  | { t: 'feedback'; outcome: 'miss' | 'hit' | 'kill' | 'missile' }
  | { t: 'error'; message: string };

export function snapshotFor(match: Match, playerId: string): MatchSnapshot {
  const strip = (battle: BattleState): BattleState => ({
    ...battle,
    enemies: battle.enemies.map((e) => ({ ...e, word: { ...e.word, answers: [] } })),
  });
  return {
    mode: match.mode,
    battle: strip(match.battles[battleKey(match, playerId)]!),
    over: match.over,
    players: match.players.map((p) => {
      const battle = match.battles[battleKey(match, p.id)]!;
      const attack = match.attacks[p.id];
      return {
        id: p.id,
        name: p.name,
        kills: p.kills,
        missilesSent: p.missilesSent,
        health: Math.max(0, battle.baseHealth),
        maxHealth: battle.maxHealth,
        attack: attack ? { prompt: attack.word.prompt, ttl: attack.ttl } : null,
      };
    }),
  };
}
