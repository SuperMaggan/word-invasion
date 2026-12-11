import type { BattleState } from '../core/battle';
import { abilityStatuses, pickupKindsFor, type AbilityStatus } from '../core/abilities';
import { spellsFor, type PlayerBuffs, type Spell } from '../core/buffs';
import { battleKey, type Match, type MatchMode, type Outcome, spellKey } from '../core/multiplayer';
import { enemyQuota } from '../core/difficulty';
import type { ClassId, Word } from '../core/types';
import type { DropRoll, Loadout } from '../core/upgrades';
import type { Point } from '../core/world';

export const MAX_PLAYERS = 4;
export const DEFAULT_PORT = 8787;
/** The one account with admin powers; shared so the client and server agree. */
export const ADMIN_NAME = 'Supermagnus';

export interface RoomPlayer {
  id: string;
  name: string;
  /** The icon on this player's banner, shown to everyone. */
  avatar?: string;
  /** The achievement title the player has chosen to show before their name. */
  title?: string;
  /** The player's class, shown as an icon before the name. */
  playerClass?: ClassId | null;
}

export interface PlayerView extends RoomPlayer {
  kills: number;
  missilesSent: number;
  health: number;
  maxHealth: number;
  playerClass: ClassId | null;
  /** Temporary buffs from a healer. */
  buffs?: PlayerBuffs;
  /** What this player's base looks like on everyone's screen. */
  loadout: Loadout;
  /** The spell words under this player that the viewing healer can type; empty for everyone else. */
  spells: { spell: Spell; prompt: string; ttl: number }[];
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
  /** The receiving player's class abilities and their cooldowns. */
  abilities: AbilityStatus[];
  /** Co-op: enemies slain and the total to slay (including a boss); null in versus. */
  enemyProgress: { killed: number; total: number } | null;
  over: { winner: string | null } | null;
}

export type ClientMessage =
  | { t: 'browse' }
  /** create hosts a new room; without it the room must already exist. */
  | { t: 'join'; room: string; name: string; password?: string;   mode: MatchMode; create?: boolean; loadout?: Loadout; avatar?: string; title?: string }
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
  | { t: 'feedback'; outcome: Outcome; gold: number; exp?: number }
  /** A server-rolled artifact drop, sent only to its recipient(s) at the defeated enemy's position. */
  | { t: 'artifact-drop'; roll: DropRoll; pos: Point }
  /** Sent to a logged-in player when a versus match changes their rating. */
  | { t: 'rating'; delta: number; rating: number }
  | { t: 'closed' }
  | { t: 'error'; message: string };

/** The viewer's abilities; a co-op healer's spells count as available while any teammate has the word up, else the soonest cooldown among them. */
function abilitiesOf(match: Match, viewer: Match['players'][number]): AbilityStatus[] {
  const coop = match.mode === 'coop';
  const kinds = pickupKindsFor(viewer.loadout.playerClass, coop, viewer.loadout.healerBuffs, viewer.loadout.doubleSwing, viewer.loadout.chrono, viewer.loadout.berserk, viewer.loadout.tank, viewer.loadout.mage);
  if (!(coop && viewer.loadout.playerClass === 'healer')) return abilityStatuses(match.battles[battleKey(match, viewer.id)]!, viewer.id, kinds);
  const others = match.players.filter((p) => p.id !== viewer.id && p.health > 0);
  return spellsFor(viewer.loadout.healerBuffs).map((spell) => {
    const keys = others.map((p) => spellKey(p.id, spell));
    const up = keys.some((k) => match.heals[k]);
    const timers = keys.map((k) => match.healTimers[k] ?? 0);
    return { kind: spell, remaining: up || timers.length === 0 ? 0 : Math.max(0, Math.min(...timers)) };
  });
}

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
        ? { killed: match.difficulty.boss ? 0 : match.slain.length, total: enemyQuota(match.difficulty.level, match.level.words.length, match.difficulty.crowd) + (match.difficulty.boss ? match.difficulty.bosses.length : 0) }
        : null,
    over: match.over,
    abilities: viewer ? abilitiesOf(match, viewer) : [],
    players: match.players.map((p) => {
      const attack = match.attacks[p.id];
      return {
        id: p.id,
        name: p.name,
        ...(p.avatar ? { avatar: p.avatar } : {}),
        ...(p.title ? { title: p.title } : {}),
        kills: p.kills,
        missilesSent: p.missilesSent,
        health: p.health,
        maxHealth: p.maxHealth,
        playerClass: p.loadout.playerClass,
        ...((p.buffs ?? match.battles[p.id]?.buffs) ? { buffs: (p.buffs ?? match.battles[p.id]?.buffs)! } : {}),
        loadout: p.loadout,
        spells: isHealer ? spellsFor(viewer.loadout.healerBuffs).flatMap((spell) => { const w = match.heals[spellKey(p.id, spell)]; return w ? [{ spell, prompt: w.word.prompt, ttl: w.ttl }] : []; }) : [],
        attack: attack ? { prompt: attack.word.prompt, ttl: attack.ttl } : null,
      };
    }),
  };
}
