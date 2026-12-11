import { coopGoldShare, createMatch, forfeit, NO_LOADOUT, stepMatch, submitAnswer, submitClick, type Match, type MatchMode } from '../src/core/multiplayer';
import { MAX_DIFFICULTY } from '../src/core/difficulty';
import { isBoss } from '../src/core/battle';
import { ACHIEVEMENTS } from '../src/core/achievements';
import type { Level } from '../src/core/types';
import { ARTIFACTS, normalizeActiveArtifacts, rollCoopDropRolls, type Loadout } from '../src/core/upgrades';
import { createWorld } from '../src/core/world';
import { MAX_PLAYERS, snapshotFor, type ClientMessage, type RoomInfo, type ServerMessage } from '../src/net/protocol';

export interface Connection {
  send(message: ServerMessage): void;
}

interface Member {
  id: string;
  name: string;
  avatar?: string;
  title?: string;
  loadout: Loadout;
  /** Canonical account name when the player logged in; only these are rated. */
  account?: string;
  conn: Connection;
}

interface Room {
  code: string;
  mode: MatchMode;
  host: string;
  members: Member[];
  levelId: string | null;
  difficulty: number;
  match: Match | null;
  /** Logged-in players of the running match, by member id, so leavers still count. */
  rated: Map<string, string>;
}

const world = createWorld();

const CLASSES = ['healer', 'chronomancer', 'tank', 'mage', 'berserker'];

const level5 = (n: unknown): number => Math.max(0, Math.min(5, Math.round(Number(n)) || 0));
const level10 = (n: unknown): number => Math.max(0, Math.min(10, Math.round(Number(n)) || 0));
const level20 = (n: unknown): number => Math.max(0, Math.min(20, Math.round(Number(n)) || 0));

/** Loadouts come from the client, so every field is clamped to what an upgrade screen can produce. */
export function sanitizeLoadout(raw: Partial<Loadout> | undefined): Loadout {
  if (!raw) return NO_LOADOUT;
  const cls = CLASSES.includes(raw.playerClass as string) ? (raw.playerClass as Loadout['playerClass']) : null;
  const artifacts = normalizeActiveArtifacts((Array.isArray(raw.artifacts) ? raw.artifacts : []).filter((id, i, all) => ARTIFACTS.some((a) => a.id === id) && all.indexOf(id) === i));
  return { wall: level20(raw.wall), lives: level20(raw.lives), houses: level10(raw.houses), laser: level20(raw.laser), missile: level10(raw.missile), artifacts, playerClass: cls, classPower: cls ? level10(raw.classPower) : 0, ...(cls === 'berserker' ? { critDamage: level10(raw.critDamage), doubleSwing: level5(raw.doubleSwing), drain: level5(raw.drain) } : {}), ...(cls === 'berserker' ? { berserk: { rage: level5(raw.berserk?.rage), cleave: level5(raw.berserk?.cleave), execute: level5(raw.berserk?.execute), rampage: level5(raw.berserk?.rampage), lastStand: level5(raw.berserk?.lastStand), bloodbath: level5(raw.berserk?.bloodbath) } } : {}), ...(cls === 'mage' ? { mage: { focus: level5(raw.mage?.focus), chain: level5(raw.mage?.chain), fireball: level5(raw.mage?.fireball), nova: level5(raw.mage?.nova), surge: level5(raw.mage?.surge), missiles: level5(raw.mage?.missiles), meteor: level5(raw.mage?.meteor), overload: level5(raw.mage?.overload), echo: level5(raw.mage?.echo) } } : {}), ...(cls === 'tank' ? { tank: { skin: level5(raw.tank?.skin), retaliate: level5(raw.tank?.retaliate), fortify: level5(raw.tank?.fortify), bulwark: level5(raw.tank?.bulwark), bash: level5(raw.tank?.bash), rally: level5(raw.tank?.rally), unbreakable: level5(raw.tank?.unbreakable), quake: level5(raw.tank?.quake) } } : {}), ...(cls === 'chronomancer' ? { chrono: { slow: level5(raw.chrono?.slow), rewind: level5(raw.chrono?.rewind), bank: level5(raw.chrono?.bank), haste: level5(raw.chrono?.haste), stasis: level5(raw.chrono?.stasis), warp: level5(raw.chrono?.warp) } } : {}), ...(cls === 'healer' ? { healerBuffs: { empower: level5(raw.healerBuffs?.empower), bulk: level5(raw.healerBuffs?.bulk), shield: level5(raw.healerBuffs?.shield), divine: level5(raw.healerBuffs?.divine), swiftness: level5(raw.healerBuffs?.swiftness) } } : {}) };
}

/** Transport-agnostic room logic: the WebSocket layer only forwards messages and ticks. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly byConn = new Map<Connection, { room: Room; id: string }>();
  private readonly browsers = new Set<Connection>();
  private nextId = 1;

  constructor(
    private readonly levels: Level[],
    private readonly rand: () => number = Math.random,
    private readonly accounts?: { recordVersus(winner: string, losers: string[]): Map<string, { delta: number; rating: number }> },
  ) {}

  /** `account` is the canonical name of a join whose password the caller already verified. */
  handle(conn: Connection, msg: ClientMessage, account?: string): void {
    switch (msg.t) {
      case 'browse':
        this.browsers.add(conn);
        return conn.send({ t: 'rooms', rooms: this.roomList() });
      case 'join':
        return this.join(conn, msg, account);
      case 'leave':
        return this.disconnect(conn);
      case 'config':
        return this.configure(conn, msg.levelId, msg.difficulty);
      case 'start':
        return this.start(conn);
      case 'answer':
        return this.answer(conn, msg.text);
      case 'click':
        return this.click(conn, msg.enemy, msg.index);
    }
  }

  disconnect(conn: Connection): void {
    this.browsers.delete(conn);
    const entry = this.byConn.get(conn);
    if (!entry) return;
    this.byConn.delete(conn);
    const { room, id } = entry;
    if (room.host === id) {
      for (const m of room.members) {
        if (m.id === id) continue;
        this.byConn.delete(m.conn);
        m.conn.send({ t: 'closed' });
      }
      this.rooms.delete(room.code);
      this.notifyBrowsers();
      return;
    }
    room.members = room.members.filter((m) => m.id !== id);
    if (room.members.length === 0) {
      this.rooms.delete(room.code);
      this.notifyBrowsers();
      return;
    }
    if (room.match) {
      room.match = forfeit(room.match, id);
    } else {
      this.broadcastLobby(room);
    }
    this.notifyBrowsers();
  }

  /** Advances every running match by `dt` seconds and pushes the new state to its players. */
  tick(dt: number): void {
    for (const room of this.rooms.values()) {
      if (!room.match) continue;
      room.match = stepMatch(room.match, dt, world, this.rand);
      this.sendArtifactDrops(room);
      this.broadcastState(room);
      if (room.match.over) {
        this.rate(room, room.match.over.winner);
        room.match = null;
        this.broadcastLobby(room);
        this.notifyBrowsers();
      }
    }
  }

  private join(conn: Connection, msg: Extract<ClientMessage, { t: 'join' }>, account?: string): void {
    const wasBrowsing = this.browsers.has(conn);
    this.disconnect(conn);
    // A refused join leaves the player on the room list.
    if (wasBrowsing) this.browsers.add(conn);
    const code = msg.room.trim().toLowerCase().slice(0, 20);
    const name = msg.name.trim().slice(0, 20) || 'Player';
    if (!code) return conn.send({ t: 'error', message: 'Enter a room name.' });
    let room = this.rooms.get(code);
    if (msg.create && room) return conn.send({ t: 'error', message: 'A room with that name already exists.' });
    if (!msg.create && !room) return conn.send({ t: 'error', message: 'That room no longer exists.' });
    if (!room) {
      const first = this.levels[0];
      room = { code, mode: msg.mode === 'versus' ? 'versus' : 'coop', host: '', members: [], levelId: first?.id ?? null, difficulty: 1, match: null, rated: new Map() };
      this.rooms.set(code, room);
    }
    if (room.match) return conn.send({ t: 'error', message: 'That match is already running.' });
    if (room.members.length >= MAX_PLAYERS) return conn.send({ t: 'error', message: 'The room is full.' });
    const id = `p${this.nextId++}`;
    const avatar = typeof msg.avatar === 'string' ? [...msg.avatar].slice(0, 4).join('') : '';
    const title = ACHIEVEMENTS.find((a) => a.title === msg.title)?.title;
    // Only players who prove they own an account are rated, under that account's name.
    room.members.push({ id, name: account ?? name, ...(account ? { account } : {}), ...(avatar ? { avatar } : {}), ...(title ? { title } : {}), loadout: sanitizeLoadout(msg.loadout), conn });
    if (!room.host) room.host = id;
    this.byConn.set(conn, { room, id });
    this.browsers.delete(conn);
    this.broadcastLobby(room);
    this.notifyBrowsers();
  }

  private configure(conn: Connection, levelId: string, difficulty: number): void {
    const entry = this.byConn.get(conn);
    if (!entry || entry.room.host !== entry.id || entry.room.match) return;
    if (!this.levels.some((l) => l.id === levelId)) return conn.send({ t: 'error', message: 'Unknown level.' });
    entry.room.levelId = levelId;
    entry.room.difficulty = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(difficulty) || 1));
    this.broadcastLobby(entry.room);
  }

  private start(conn: Connection): void {
    const entry = this.byConn.get(conn);
    if (!entry || entry.room.host !== entry.id || entry.room.match) return;
    const { room } = entry;
    const level = this.levels.find((l) => l.id === room.levelId);
    if (!level) return conn.send({ t: 'error', message: 'Pick a level first.' });
    if (room.members.length < 2) return conn.send({ t: 'error', message: 'Wait for another player to join.' });
    room.match = createMatch(room.mode, level, room.difficulty, room.members.map((m) => ({ id: m.id, name: m.name, ...(m.avatar ? { avatar: m.avatar } : {}), ...(m.title ? { title: m.title } : {}), loadout: m.loadout })), this.rand);
    room.rated = new Map(room.members.flatMap((m) => (m.account ? [[m.id, m.account] as const] : [])));
    this.broadcastState(room);
    this.notifyBrowsers();
  }

  private answer(conn: Connection, text: string): void {
    const entry = this.byConn.get(conn);
    if (!entry?.room.match) return;
    const result = submitAnswer(entry.room.match, entry.id, String(text).slice(0, 100), this.rand);
    entry.room.match = result.match;
    this.sendArtifactDrops(entry.room);
    if (result.gold > 0 && entry.room.mode === 'coop') {
      const share = coopGoldShare(result.gold, entry.room.members.length);
      for (const m of entry.room.members) {
        m.conn.send({ t: 'feedback', outcome: m.conn === conn ? result.outcome : 'share', gold: share, exp: result.exp ?? 0 });
      }
      return;
    }
    conn.send({ t: 'feedback', outcome: result.outcome, gold: result.gold, exp: result.exp ?? 0 });
  }

  private click(conn: Connection, enemy: number, index: number): void {
    const entry = this.byConn.get(conn);
    if (!entry?.room.match) return;
    const result = submitClick(entry.room.match, entry.id, Number(enemy), Number(index));
    entry.room.match = result.match;
    if (result.outcome !== 'miss') conn.send({ t: 'feedback', outcome: result.outcome, gold: 0 });
  }

  /** Rolls each co-op drop at the kill and sends it only to the player(s) who should receive it. */
  private sendArtifactDrops(room: Room): void {
    const match = room.match;
    if (!match) return;
    const kills = match.artifactKills ?? [];
    if (kills.length === 0) return;
    room.match = { ...match, artifactKills: [] };
    if (room.mode !== 'coop') return;
    for (const kill of kills) {
      const boss = isBoss(kill.enemyType);
      const rolls = rollCoopDropRolls(boss ? [kill.enemyType] : [], boss ? 0 : 1, this.rand);
      const recipients = boss ? room.members : room.members.filter((member) => member.id === kill.playerId);
      for (const recipient of recipients) {
        for (const roll of rolls) recipient.conn.send({ t: 'artifact-drop', roll, pos: kill.pos });
      }
    }
  }

  /** Updates the ratings of a finished versus match between logged-in players. */
  private rate(room: Room, winnerId: string | null): void {
    if (!this.accounts || room.mode !== 'versus' || !winnerId) return;
    const winner = room.rated.get(winnerId);
    if (!winner) return;
    const losers = [...room.rated].filter(([id]) => id !== winnerId).map(([, name]) => name);
    const changes = this.accounts.recordVersus(winner, losers);
    for (const m of room.members) {
      const change = m.account ? changes.get(m.account) : undefined;
      if (change) m.conn.send({ t: 'rating', ...change });
    }
  }

  private roomList(): RoomInfo[] {
    return [...this.rooms.values()].map((r) => ({
      code: r.code,
      mode: r.mode,
      host: r.members.find((m) => m.id === r.host)?.name ?? '',
      players: r.members.length,
      maxPlayers: MAX_PLAYERS,
      inProgress: r.match !== null,
    }));
  }

  private notifyBrowsers(): void {
    if (this.browsers.size === 0) return;
    const message: ServerMessage = { t: 'rooms', rooms: this.roomList() };
    for (const c of this.browsers) c.send(message);
  }

  private broadcastLobby(room: Room): void {
    const players = room.members.map((m) => ({ id: m.id, name: m.name, ...(m.avatar ? { avatar: m.avatar } : {}), ...(m.title ? { title: m.title } : {}), playerClass: m.loadout.playerClass, loadout: m.loadout }));
    for (const m of room.members) {
      m.conn.send({ t: 'lobby', room: room.code, mode: room.mode, you: m.id, host: room.host, players, levelId: room.levelId, difficulty: room.difficulty });
    }
  }

  private broadcastState(room: Room): void {
    if (!room.match) return;
    for (const m of room.members) m.conn.send({ t: 'state', snapshot: snapshotFor(room.match, m.id) });
  }
}
