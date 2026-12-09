import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { readdirSync, readFileSync } from 'node:fs';
import { prepareLevel } from '../src/core/game';
import type { Level } from '../src/core/types';
import { DEFAULT_PORT, type ClientMessage } from '../src/net/protocol';
import { RoomManager } from './rooms';
import { AccountStore } from './accountStore';
import { backupData } from './backup';

const ADMIN_NAME = 'Supermagnus';
import { WorldStore } from './worldStore';

const TICK_HZ = 30;
const MAX_BODY = 300_000;
/** Worlds one address may publish per hour. */
const PUBLISH_LIMIT = 10;
const dataDir = fileURLToPath(new URL('../src/levels/data/', import.meta.url));
const worldsDir = process.env.WORLDS_DIR ?? fileURLToPath(new URL('./data/worlds', import.meta.url));
const levels: Level[] = readdirSync(dataDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(dataDir + f, 'utf8')) as Level)
  .map(prepareLevel);

const accountsDir = process.env.ACCOUNTS_DIR ?? fileURLToPath(new URL('./data/accounts', import.meta.url));
const accounts = new AccountStore(accountsDir, ADMIN_NAME);
const store = new WorldStore(worldsDir);
// Rooms read this same array, so worlds published later can be played in multiplayer at once.
for (const custom of store.list()) levels.push(...custom.levels.map(prepareLevel));

const rooms = new RoomManager(levels, Math.random, accounts);
const port = Number(process.env.PORT) || DEFAULT_PORT;

/** Behind Fly's proxy the socket address is the proxy; the real client is in Fly-Client-IP. */
function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['fly-client-ip'];
  return (typeof forwarded === 'string' && forwarded) || (req.socket.remoteAddress ?? '');
}

const publishes = new Map<string, number[]>();
function rateLimited(address: string): boolean {
  const now = Date.now();
  const recent = (publishes.get(address) ?? []).filter((t) => now - t < 3_600_000);
  publishes.set(address, recent);
  if (recent.length >= PUBLISH_LIMIT) return true;
  recent.push(now);
  return false;
}

const logins = new Map<string, number[]>();
/** Password guessing guard: 20 login attempts a minute per address. */
function loginLimited(address: string): boolean {
  const now = Date.now();
  const recent = (logins.get(address) ?? []).filter((t) => now - t < 60_000);
  logins.set(address, recent);
  if (recent.length >= 20) return true;
  recent.push(now);
  return false;
}

const saves = new Map<string, number[]>();
/** Each profile save costs a password check, so cap them at 60 a minute per address. */
function saveLimited(address: string): boolean {
  const now = Date.now();
  const recent = (saves.get(address) ?? []).filter((t) => now - t < 60_000);
  saves.set(address, recent);
  if (recent.length >= 60) return true;
  recent.push(now);
  return false;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Edit-Key, X-Admin-Name, X-Admin-Password',
  });
  res.end(body === null ? undefined : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        resolve(null);
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', () => resolve(null));
  });
}

const http = createServer((req, res) => {
  void (async () => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    if (req.method === 'OPTIONS') return send(res, 204, null);
    const edit = /^\/api\/worlds\/([\w-]+)$/.exec(path);
    const adminHeader = async (): Promise<boolean> => {
      const name = req.headers['x-admin-name'];
      const password = req.headers['x-admin-password'];
      if (typeof name !== 'string' || typeof password !== 'string') return false;
      if (loginLimited(clientIp(req))) return false;
      return await accounts.isAdmin(decodeURIComponent(name), decodeURIComponent(password));
    };
    if (edit && req.method === 'DELETE') {
      const id = edit[1]!;
      const result = store.remove(id, req.headers['x-edit-key'], await adminHeader());
      if ('error' in result) return send(res, result.status, { error: result.error });
      for (let i = levels.length - 1; i >= 0; i--) if (levels[i]!.worldId === id) levels.splice(i, 1);
      return send(res, 204, null);
    }
    if (edit && req.method === 'PUT') {
      const body = await readBody(req);
      if (body === null) return send(res, 413, { error: 'The world is too large.' });
      let input: unknown;
      try {
        input = JSON.parse(body);
      } catch {
        return send(res, 400, { error: 'Invalid world.' });
      }
      const id = edit[1]!;
      const result = store.update(id, req.headers['x-edit-key'], input, await adminHeader());
      if ('error' in result) return send(res, result.status, { error: result.error });
      for (let i = levels.length - 1; i >= 0; i--) if (levels[i]!.worldId === id) levels.splice(i, 1);
      levels.push(...result.world.levels.map(prepareLevel));
      return send(res, 200, result.world);
    }
    if (path === '/api/admin/gold') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
      if (loginLimited(clientIp(req))) return send(res, 429, { error: 'Too many attempts, try again in a minute.' });
      let input: { name?: unknown; password?: unknown; user?: unknown; amount?: unknown } = {};
      try {
        input = JSON.parse((await readBody(req)) ?? '') as typeof input;
      } catch {
        return send(res, 400, { error: 'Invalid request.' });
      }
      if (!(await accounts.isAdmin(input.name, input.password))) return send(res, 403, { error: 'Admins only.' });
      const result = accounts.giveGold(input.user, input.amount);
      if (typeof result === 'object') return send(res, 400, result);
      return result ? send(res, 204, null) : send(res, 404, { error: 'No such user.' });
    }
    if (path === '/api/admin/reset') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
      if (loginLimited(clientIp(req))) return send(res, 429, { error: 'Too many attempts, try again in a minute.' });
      let input: { name?: unknown; password?: unknown; user?: unknown; newPassword?: unknown } = {};
      try {
        input = JSON.parse((await readBody(req)) ?? '') as typeof input;
      } catch {
        return send(res, 400, { error: 'Invalid request.' });
      }
      if (!(await accounts.isAdmin(input.name, input.password))) return send(res, 403, { error: 'Admins only.' });
      const result = await accounts.resetPassword(input.user, input.newPassword);
      if (typeof result === 'object') return send(res, 400, result);
      return result ? send(res, 204, null) : send(res, 404, { error: 'No such user.' });
    }
    if (path === '/api/highscores') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
      return send(res, 200, accounts.highscores());
    }
    if (path === '/api/admin/users') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
      if (loginLimited(clientIp(req))) return send(res, 429, { error: 'Too many attempts, try again in a minute.' });
      let input: { name?: unknown; password?: unknown } = {};
      try {
        input = JSON.parse((await readBody(req)) ?? '') as typeof input;
      } catch {
        return send(res, 400, { error: 'Invalid request.' });
      }
      if (!(await accounts.isAdmin(input.name, input.password))) return send(res, 403, { error: 'Admins only.' });
      return send(res, 200, accounts.listUsers());
    }
    if (path === '/api/accounts/login' || path === '/api/accounts/profile') {
      const wanted = path === '/api/accounts/login' ? 'POST' : 'PUT';
      if (req.method !== wanted) return send(res, 405, { error: 'Method not allowed.' });
      if (path === '/api/accounts/login' ? loginLimited(clientIp(req)) : saveLimited(clientIp(req))) return send(res, 429, { error: 'Too many attempts, try again in a minute.' });
      const body = await readBody(req);
      let input: { name?: unknown; password?: unknown; profile?: unknown } = {};
      try {
        input = JSON.parse(body ?? '') as typeof input;
      } catch {
        return send(res, 400, { error: 'Invalid request.' });
      }
      if (path === '/api/accounts/login') {
        const result = await accounts.login(input.name, input.password);
        return send(res, 'error' in result ? 400 : 200, result);
      }
      const saved = await accounts.saveProfile(input.name, input.password, input.profile);
      return 'error' in saved ? send(res, saved.status, { error: saved.error }) : send(res, 204, null);
    }
    if (path !== '/api/worlds') return send(res, 404, { error: 'Not found.' });
    if (req.method === 'GET') return send(res, 200, store.list());
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (rateLimited(clientIp(req))) return send(res, 429, { error: 'Too many worlds published, try again later.' });
    const body = await readBody(req);
    if (body === null) return send(res, 413, { error: 'The world is too large.' });
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch {
      return send(res, 400, { error: 'Invalid world.' });
    }
    const result = store.add(input);
    if ('error' in result) return send(res, 400, result);
    levels.push(...result.world.levels.map(prepareLevel));
    return send(res, 201, { ...result.world, editKey: result.editKey });
  })();
});

// Real messages are tiny (a loadout is the largest), so a small cap stops memory abuse.
const wss = new WebSocketServer({ server: http, maxPayload: 8 * 1024 });
const MAX_MESSAGES_PER_SECOND = 40;

wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
  const conn = { send: (message: unknown) => socket.send(JSON.stringify(message)) };
  const ip = clientIp(req);
  // Messages are handled one at a time so a slow password check cannot reorder them.
  let queue: Promise<void> = Promise.resolve();
  let windowStart = 0;
  let windowCount = 0;
  socket.on('message', (data) => {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      windowCount = 0;
    }
    if (++windowCount > MAX_MESSAGES_PER_SECOND) return;
    queue = queue.then(async () => {
      try {
        const msg = JSON.parse(data.toString()) as ClientMessage;
        let account: string | undefined;
        if (msg.t === 'join' && typeof msg.password === 'string') {
          if (loginLimited(ip)) return conn.send({ t: 'error', message: 'Too many attempts, try again in a minute.' });
          account = (await accounts.verify(msg.name, msg.password)) ?? undefined;
        }
        rooms.handle(conn, msg, account);
      } catch {
        conn.send({ t: 'error', message: 'Bad message.' });
      }
    });
  });
  socket.on('close', () => rooms.disconnect(conn));
});

setInterval(() => rooms.tick(1 / TICK_HZ), 1000 / TICK_HZ);

// Daily snapshots next to the data (on Fly, the same volume); checked hourly so a restart never skips a day.
const backupDir = process.env.BACKUP_DIR ?? `${accountsDir}/../backups`;
function backup(): void {
  try {
    const made = backupData({ accounts: accountsDir, worlds: worldsDir }, backupDir);
    if (made) console.log(`Backed up accounts and worlds to ${backupDir}/${made}`);
  } catch (error) {
    console.error('Backup failed', error);
  }
}
backup();
setInterval(backup, 3_600_000);
http.listen(port, () => console.log(`Word Invasion server listening on http://localhost:${port} (ws and /api/worlds)`));
