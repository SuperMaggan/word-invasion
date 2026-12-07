import { createMatch, stepMatch, submitAnswer, type Match, type MatchMode } from '../src/core/multiplayer';
import { MAX_DIFFICULTY } from '../src/core/difficulty';
import type { Level } from '../src/core/types';
import { createWorld } from '../src/core/world';
import { MAX_PLAYERS, snapshotFor, type ClientMessage, type ServerMessage } from '../src/net/protocol';

export interface Connection {
  send(message: ServerMessage): void;
}

interface Member {
  id: string;
  name: string;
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
}

const world = createWorld();

/** Transport-agnostic room logic: the WebSocket layer only forwards messages and ticks. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly byConn = new Map<Connection, { room: Room; id: string }>();
  private nextId = 1;

  constructor(
    private readonly levels: Level[],
    private readonly rand: () => number = Math.random,
  ) {}

  handle(conn: Connection, msg: ClientMessage): void {
    switch (msg.t) {
      case 'join':
        return this.join(conn, msg);
      case 'leave':
        return this.disconnect(conn);
      case 'config':
        return this.configure(conn, msg.levelId, msg.difficulty);
      case 'start':
        return this.start(conn);
      case 'answer':
        return this.answer(conn, msg.text);
    }
  }

  disconnect(conn: Connection): void {
    const entry = this.byConn.get(conn);
    if (!entry) return;
    this.byConn.delete(conn);
    const { room, id } = entry;
    room.members = room.members.filter((m) => m.id !== id);
    if (room.members.length === 0) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.host === id) room.host = room.members[0]!.id;
    if (room.match) {
      // A leaving player forfeits: their base is dropped from a versus match, or the team carries on.
      const match = room.match;
      if (match.mode === 'versus' && match.battles[id]) {
        room.match = { ...match, battles: { ...match.battles, [id]: { ...match.battles[id]!, baseHealth: 0 } } };
      }
    } else {
      this.broadcastLobby(room);
    }
  }

  /** Advances every running match by `dt` seconds and pushes the new state to its players. */
  tick(dt: number): void {
    for (const room of this.rooms.values()) {
      if (!room.match) continue;
      room.match = stepMatch(room.match, dt, world, this.rand);
      this.broadcastState(room);
      if (room.match.over) {
        room.match = null;
        this.broadcastLobby(room);
      }
    }
  }

  private join(conn: Connection, msg: Extract<ClientMessage, { t: 'join' }>): void {
    this.disconnect(conn);
    const code = msg.room.trim().toLowerCase().slice(0, 20);
    const name = msg.name.trim().slice(0, 20) || 'Player';
    if (!code) return conn.send({ t: 'error', message: 'Enter a room name.' });
    let room = this.rooms.get(code);
    if (!room) {
      const first = this.levels[0];
      room = { code, mode: msg.mode === 'versus' ? 'versus' : 'coop', host: '', members: [], levelId: first?.id ?? null, difficulty: 1, match: null };
      this.rooms.set(code, room);
    }
    if (room.match) return conn.send({ t: 'error', message: 'That match is already running.' });
    if (room.members.length >= MAX_PLAYERS) return conn.send({ t: 'error', message: 'The room is full.' });
    const id = `p${this.nextId++}`;
    room.members.push({ id, name, conn });
    if (!room.host) room.host = id;
    this.byConn.set(conn, { room, id });
    this.broadcastLobby(room);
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
    if (room.mode === 'versus' && room.members.length < 2) {
      return conn.send({ t: 'error', message: 'Versus needs at least two players.' });
    }
    room.match = createMatch(room.mode, level, room.difficulty, room.members.map((m) => ({ id: m.id, name: m.name })), this.rand);
    this.broadcastState(room);
  }

  private answer(conn: Connection, text: string): void {
    const entry = this.byConn.get(conn);
    if (!entry?.room.match) return;
    const result = submitAnswer(entry.room.match, entry.id, String(text).slice(0, 100), this.rand);
    entry.room.match = result.match;
    conn.send({ t: 'feedback', outcome: result.outcome });
  }

  private broadcastLobby(room: Room): void {
    const players = room.members.map((m) => ({ id: m.id, name: m.name }));
    for (const m of room.members) {
      m.conn.send({ t: 'lobby', room: room.code, mode: room.mode, you: m.id, host: room.host, players, levelId: room.levelId, difficulty: room.difficulty });
    }
  }

  private broadcastState(room: Room): void {
    if (!room.match) return;
    for (const m of room.members) m.conn.send({ t: 'state', snapshot: snapshotFor(room.match, m.id) });
  }
}
