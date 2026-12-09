import type { BattleState } from '../core/battle';
import { battleKey, type Match, type MatchMode, type Outcome } from '../core/multiplayer';
import { enemyQuota } from '../core/difficulty';
import type { ClassId, Word } from '../core/types';
import type { DropRoll, Loadout } from '../core/upgrades';

export const MAX_PLAYERS = 4;
export const DEFAULT_PORT = 8787;
/** The one account with admin powers; shared so the client and server agree. */
export const ADMIN_NAME = 'Supermagnus';

export interface RoomPlayer {
  id: string;
  name: string;
  /** The icon on this player's banner, shown to everyone. */
  avatar?: string;
}

export interface PlayerView extends RoomPlayer {
  kills: number;
  missilesSent: number;
  health: number;
  maxHealth: number;
  playerClass: ClassId | null;
  /** What this player's base looks like on everyone's screen. */
  loadout: Loadout;
  /** The green heal word under this player; only sent to healers. */
  heal: { prompt: string; ttl: number } | null;
  /** The word shown at the bottom of this player's base (versus); the answer is never sent. */
  attack: { prompt: string; ttl: number } | null;
}

export interface MatchSnapshot {
  mode: MatchMode;
  /** The battle the receiving player takes part in; answers are stripped. */
  battle: BattleState;
  /** Versus: the other players' battles, drawn around their bases; they carry no answers. */
  rivals: { id: string; battle: BattleState }[];
  players: PlayerView[];
  /** Co-op: enemies slain and the total to slay (including a boss); null in versus. */
  enemyProgress: { killed: number; total: number } | null;
  over: { winner: string | null } | null;
}

export type ClientMessage =
  | { t: 'browse' }
  /** create hosts a new room; without it the room must already exist. */
  | { t: 'join'; room: string; name: string; password?: string; mode: MatchMode; create?: boolean; loadout?: Loadout; avatar?: string }
  | { t: 'config'; levelId: string; difficulty: number }
  | { t: 'start' }
  | { t: 'answer'; text: string }
  | { t: 'click'; enemy: number; index: number }
  | { t: 'leave' };

export interface RoomInfo {
  code: string;
  mode: MatchMode;
  host: string;
  players: number;
  maxPlayers: number;
  inProgress: boolean;
}

export type ServerMessage =
  | { t: 'rooms'; rooms: RoomInfo[] }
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
  | { t: 'feedback'; outcome: Outcome; gold: number }
  /** Sent to a logged-in player when a versus match changes their rating. */
  | { t: 'rating'; delta: number; rating: number }
  /** Sent just before a co-op match ends: the artifact drops the server rolled for this player. */
  | { t: 'drops'; rolls: DropRoll[] }
  | { t: 'closed' }
  | { t: 'error'; message: string };

export function snapshotFor(match: Match, playerId: string): MatchSnapshot {
  const viewer = match.players.find((p) => p.id === playerId);
  const isHealer = viewer?.loadout.playerClass === 'healer';
  // Answers are only revealed to players who own houses, which show them as clues.
  const hideAnswers = (viewer?.loadout.houses ?? 0) <= 0;
  const bare = <T extends { word: Word }>(x: T): T => (hideAnswers ? { ...x, word: { ...x.word, answers: [] } } : x);
  const battle = match.battles[battleKey(match, playerId)]!;
  return {
    mode: match.mode,
    battle: { ...battle, enemies: battle.enemies.map(bare), pickups: battle.pickups.filter((p) => p.owner === playerId).map(bare) },
    rivals:
      match.mode === 'versus'
        ? match.players.filter((p) => p.id !== playerId).map((p) => ({ id: p.id, battle: { ...match.battles[p.id]!, enemies: match.battles[p.id]!.enemies.map((e) => ({ ...e, word: { ...e.word, answers: [] } })), pickups: [] } }))
        : [],
    enemyProgress:
      match.mode === 'coop'
        ? { killed: match.difficulty.boss ? 0 : match.slain.length, total: enemyQuota(match.difficulty.level, match.level.words.length) + (match.difficulty.boss ? match.difficulty.bosses.length : 0) }
        : null,
    over: match.over,
    players: match.players.map((p) => {
      const attack = match.attacks[p.id];
      const heal = match.heals[p.id];
      return {
        id: p.id,
        name: p.name,
        ...(p.avatar ? { avatar: p.avatar } : {}),
        kills: p.kills,
        missilesSent: p.missilesSent,
        health: p.health,
        maxHealth: p.maxHealth,
        playerClass: p.loadout.playerClass,
        loadout: p.loadout,
        heal: isHealer && heal ? { prompt: heal.word.prompt, ttl: heal.ttl } : null,
        attack: attack ? { prompt: attack.word.prompt, ttl: attack.ttl } : null,
      };
    }),
  };
}
