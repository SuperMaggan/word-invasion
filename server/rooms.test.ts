import { describe, expect, it } from 'vitest';
import type { Level } from '../src/core/types';
import type { ServerMessage } from '../src/net/protocol';
import { RoomManager, sanitizeLoadout } from './rooms';
import { ACHIEVEMENTS } from '../src/core/achievements';

const level: Level = {
  id: 'l1',
  name: 'L1',
  worldId: 'w',
  week: 1,
  promptLanguage: 'sv',
  answerLanguage: 'en',
  words: [{ id: 'a', prompt: 'hej', answers: ['hello'] }],
};

function client() {
  const received: ServerMessage[] = [];
  return { received, conn: { send: (m: ServerMessage) => void received.push(m) } };
}

describe('RoomManager', () => {
  it('accepts base loadout upgrades through level 20 while keeping other limits', () => {
    expect(sanitizeLoadout({ wall: 25, lives: 19, houses: 11, laser: 20, missile: 20 })).toMatchObject({
      wall: 20,
      lives: 19,
      houses: 10,
      laser: 20,
      missile: 10,
    });
  });

  it('limits multiplayer loadouts to one active mythic and three artifacts', () => {
    expect(sanitizeLoadout({ artifacts: ['phoenix-heart', 'hourglass-dominion', 'lucky-coin', 'spice-ledger'] }).artifacts).toEqual([
      'phoenix-heart',
      'lucky-coin',
      'spice-ledger',
    ]);
  });

  it('lets players join a room by name and makes the first the host', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'Den', name: 'Ann', mode: 'versus' });
    rooms.handle(b.conn, { t: 'join', room: 'den', name: 'Bob', mode: 'coop' });
    const lobby = b.received.at(-1)!;
    expect(lobby).toMatchObject({ t: 'lobby', mode: 'versus' });
    expect(lobby.t === 'lobby' && lobby.players.map((p) => p.name)).toEqual(['Ann', 'Bob']);
    expect(lobby.t === 'lobby' && lobby.host).not.toBe(lobby.t === 'lobby' ? lobby.you : '');
  });

  it('shares every player\'s avatar with everyone in the match', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop', avatar: '🦊' });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop', avatar: '🐙' });
    rooms.handle(a.conn, { t: 'config', levelId: level.id, difficulty: 1 });
    rooms.handle(a.conn, { t: 'start' });
    for (const c of [a, b]) {
      const state = c.received.filter((m) => m.t === 'state').at(-1);
      expect(state && state.t === 'state' && state.snapshot.players.map((p) => p.avatar)).toEqual(['🦊', '🐙']);
    }
  });

  it('shares known achievement titles and ignores invented ones', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop', title: ACHIEVEMENTS[0]!.title });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop', title: 'Grand Emperor' });
    const lobby = a.received.filter((m) => m.t === 'lobby').at(-1);
    expect(lobby && lobby.t === 'lobby' && lobby.players.map((p) => p.title)).toEqual([ACHIEVEMENTS[0]!.title, undefined]);
  });

  it('closes the room and notifies the others when the host leaves', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop' });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop' });
    rooms.disconnect(a.conn);
    expect(b.received.at(-1)).toEqual({ t: 'closed' });
    rooms.handle(b.conn, { t: 'browse' });
    expect(b.received.at(-1)).toMatchObject({ t: 'rooms', rooms: [] });
  });

  it('lists rooms to browsing players and only lets them join existing rooms', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(b.conn, { t: 'browse' });
    expect(b.received.at(-1)).toEqual({ t: 'rooms', rooms: [] });
    rooms.handle(b.conn, { t: 'join', room: 'nope', name: 'Bob', mode: 'coop' });
    expect(b.received.at(-1)).toMatchObject({ t: 'error' });
    rooms.handle(a.conn, { t: 'join', create: true, room: 'Den', name: 'Ann', mode: 'versus' });
    expect(b.received.at(-1)).toMatchObject({ t: 'rooms', rooms: [{ code: 'den', mode: 'versus', host: 'Ann', players: 1, inProgress: false }] });
    rooms.handle(b.conn, { t: 'join', create: true, room: 'den', name: 'Bob', mode: 'coop' });
    expect(b.received.at(-1)).toMatchObject({ t: 'error' });
    rooms.handle(b.conn, { t: 'join', room: 'den', name: 'Bob', mode: 'coop' });
    expect(b.received.at(-1)).toMatchObject({ t: 'lobby', players: [{ name: 'Ann' }, { name: 'Bob' }] });
  });

  it('refuses to start alone and only lets the host start', () => {
    const rooms = new RoomManager([level]);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'versus' });
    rooms.handle(a.conn, { t: 'start' });
    expect(a.received.at(-1)).toMatchObject({ t: 'error' });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'versus' });
    rooms.handle(b.conn, { t: 'start' });
    expect(b.received.some((m) => m.t === 'state')).toBe(false);
    rooms.handle(a.conn, { t: 'start' });
    expect(a.received.at(-1)).toMatchObject({ t: 'state' });
    expect(b.received.at(-1)).toMatchObject({ t: 'state' });
  });

  it('never leaks answers in snapshots', () => {
    const rooms = new RoomManager([level], () => 0.5);
    const a = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop' });
    rooms.handle(client().conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop' });
    rooms.handle(a.conn, { t: 'start' });
    for (let i = 0; i < 100; i++) rooms.tick(0.1);
    const states = a.received.filter((m) => m.t === 'state');
    expect(JSON.stringify(states)).not.toContain('hello');
    expect(JSON.stringify(states)).toContain('hej');
  });

  it('sends a co-op drop to the killer immediately, not to teammates', () => {
    const rooms = new RoomManager([level], () => 0);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop' });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop' });
    rooms.handle(a.conn, { t: 'start' });
    for (let i = 0; i < 100 && !a.received.some((m) => m.t === 'state' && m.snapshot.battle.enemies.length > 0); i++) rooms.tick(0.1);
    const enemy = a.received.filter((m) => m.t === 'state' && m.snapshot.battle.enemies.length > 0).at(-1);
    if (!enemy || enemy.t !== 'state') throw new Error('Expected a co-op enemy to spawn');
    const pos = enemy.snapshot.battle.enemies[0]!.pos;
    rooms.handle(a.conn, { t: 'answer', text: 'hello' });
    const drop = a.received.find((m) => m.t === 'artifact-drop');
    expect(drop).toMatchObject({ t: 'artifact-drop', roll: { tier: 'common' }, pos });
    expect(b.received.some((m) => m.t === 'artifact-drop')).toBe(false);
  });

  it('sends boss drops to every co-op player at the boss position', () => {
    const rooms = new RoomManager([level], () => 0);
    const a = client();
    const b = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop' });
    rooms.handle(b.conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop' });
    rooms.handle(a.conn, { t: 'config', levelId: level.id, difficulty: 4 });
    rooms.handle(a.conn, { t: 'start' });

    let bossPos: { x: number; y: number } | undefined;
    let bossAnswer = '';
    for (let i = 0; i < 1000 && !bossPos; i++) {
      rooms.tick(0.1);
      const state = a.received.filter((m) => m.t === 'state').at(-1);
      if (state?.t !== 'state') continue;
      const boss = state.snapshot.battle.enemies.find((enemy) => enemy.type === 'boss');
      if (boss) {
        bossPos = boss.pos;
        bossAnswer = 'hello';
      } else {
        if (state.snapshot.battle.enemies.length > 0) rooms.handle(a.conn, { t: 'answer', text: 'hello' });
      }
    }
    expect(bossPos).toBeDefined();
    for (let i = 0; i < 50 && !a.received.some((m) => m.t === 'artifact-drop' && m.roll.tier === 'boss'); i++) {
      rooms.handle(a.conn, { t: 'answer', text: bossAnswer });
    }

    const aDrop = a.received.find((m) => m.t === 'artifact-drop' && m.roll.tier === 'boss');
    const bDrop = b.received.find((m) => m.t === 'artifact-drop' && m.roll.tier === 'boss');
    expect(aDrop).toMatchObject({ t: 'artifact-drop', pos: bossPos });
    expect(bDrop).toMatchObject({ t: 'artifact-drop', pos: bossPos });
  });

  it('scores an answer and reports the outcome', () => {
    const rooms = new RoomManager([level], () => 0.5);
    const a = client();
    rooms.handle(a.conn, { t: 'join', create: true, room: 'r', name: 'Ann', mode: 'coop' });
    rooms.handle(client().conn, { t: 'join', room: 'r', name: 'Bob', mode: 'coop' });
    rooms.handle(a.conn, { t: 'start' });
    for (let i = 0; i < 50; i++) rooms.tick(0.1);
    rooms.handle(a.conn, { t: 'answer', text: 'hello' });
    expect(a.received.at(-1)).toMatchObject({ t: 'feedback' });
  });
});
