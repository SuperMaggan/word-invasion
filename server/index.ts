import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { prepareLevel } from '../src/core/game';
import type { Level } from '../src/core/types';
import { DEFAULT_PORT, type ClientMessage } from '../src/net/protocol';
import { RoomManager } from './rooms';

const TICK_HZ = 30;
const dataDir = fileURLToPath(new URL('../src/levels/data/', import.meta.url));
const levels: Level[] = readdirSync(dataDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(dataDir + f, 'utf8')) as Level)
  .map(prepareLevel);

const rooms = new RoomManager(levels);
const port = Number(process.env.PORT) || DEFAULT_PORT;
const wss = new WebSocketServer({ port });

wss.on('connection', (socket: WebSocket) => {
  const conn = { send: (message: unknown) => socket.send(JSON.stringify(message)) };
  socket.on('message', (data) => {
    try {
      rooms.handle(conn, JSON.parse(data.toString()) as ClientMessage);
    } catch {
      conn.send({ t: 'error', message: 'Bad message.' });
    }
  });
  socket.on('close', () => rooms.disconnect(conn));
});

setInterval(() => rooms.tick(1 / TICK_HZ), 1000 / TICK_HZ);
console.log(`Word Invasion server listening on ws://localhost:${port}`);
