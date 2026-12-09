import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { prepareLevel } from '../src/core/game';
import type { Level } from '../src/core/types';
import type { ClientMessage } from '../src/net/protocol';
import type { AccountStore } from './accountStore';
import type { RoomManager } from './rooms';
import type { WorldStore } from './worldStore';

const MAX_BODY = 300_000;
/** Worlds one address may publish per hour. */
const PUBLISH_LIMIT = 10;
const MAX_MESSAGES_PER_SECOND = 40;
const TOO_MANY = { error: 'Too many attempts, try again in a minute.' };

export interface AppDeps {
  /** Rooms read this same array, so worlds published later can be played in multiplayer at once. */
  levels: Level[];
  accounts: AccountStore;
  store: WorldStore;
  rooms: RoomManager;
}

/** Behind Fly's proxy the socket address is the proxy; the real client is in Fly-Client-IP. */
export function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['fly-client-ip'];
  return (typeof forwarded === 'string' && forwarded) || (req.socket.remoteAddress ?? '');
}

/** True once an address has used up `max` calls within `windowMs`. */
function windowLimiter(max: number, windowMs: number): (address: string) => boolean {
  const calls = new Map<string, number[]>();
  return (address) => {
    const now = Date.now();
    const recent = (calls.get(address) ?? []).filter((t) => now - t < windowMs);
    calls.set(address, recent);
    if (recent.length >= max) return true;
    recent.push(now);
    return false;
  };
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

/** Answers a request that cannot proceed; returns null so callers can bail out in one line. */
function refuse(res: ServerResponse, status: number, body: unknown): null {
  send(res, status, body);
  return null;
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

/** The HTTP API and the WebSocket endpoint; the caller decides where to listen. */
export function createApp({ levels, accounts, store, rooms }: AppDeps): Server {
  const publishLimited = windowLimiter(PUBLISH_LIMIT, 3_600_000);
  // Password guessing guard: 20 attempts a minute per address.
  const loginLimited = windowLimiter(20, 60_000);
  // Each profile save costs a password check, so cap them at 60 a minute per address.
  const saveLimited = windowLimiter(60, 60_000);

  const removeWorldLevels = (id: string): void => {
    for (let i = levels.length - 1; i >= 0; i--) if (levels[i]!.worldId === id) levels.splice(i, 1);
  };

  /** Reads a POST body that must carry the admin's credentials; answers the request itself when it can't proceed. */
  async function adminRequest<T extends { name?: unknown; password?: unknown }>(req: IncomingMessage, res: ServerResponse): Promise<T | null> {
    if (req.method !== 'POST') return refuse(res, 405, { error: 'Method not allowed.' });
    if (loginLimited(clientIp(req))) return refuse(res, 429, TOO_MANY);
    let input: T;
    try {
      input = JSON.parse((await readBody(req)) ?? '') as T;
    } catch {
      return refuse(res, 400, { error: 'Invalid request.' });
    }
    if (!(await accounts.isAdmin(input.name, input.password))) return refuse(res, 403, { error: 'Admins only.' });
    return input;
  }

  async function readJson(req: IncomingMessage, res: ServerResponse): Promise<{ value: unknown } | null> {
    const body = await readBody(req);
    if (body === null) return refuse(res, 413, { error: 'The world is too large.' });
    try {
      return { value: JSON.parse(body) };
    } catch {
      return refuse(res, 400, { error: 'Invalid world.' });
    }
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
        removeWorldLevels(id);
        return send(res, 204, null);
      }
      if (edit && req.method === 'PUT') {
        const input = await readJson(req, res);
        if (!input) return;
        const id = edit[1]!;
        const result = store.update(id, req.headers['x-edit-key'], input.value, await adminHeader());
        if ('error' in result) return send(res, result.status, { error: result.error });
        removeWorldLevels(id);
        levels.push(...result.world.levels.map(prepareLevel));
        return send(res, 200, result.world);
      }
      if (path === '/api/admin/gold') {
        const input = await adminRequest<{ user?: unknown; amount?: unknown; name?: unknown; password?: unknown }>(req, res);
        if (!input) return;
        const result = accounts.giveGold(input.user, input.amount);
        if (typeof result === 'object') return send(res, 400, result);
        return result ? send(res, 204, null) : send(res, 404, { error: 'No such user.' });
      }
      if (path === '/api/admin/reset') {
        const input = await adminRequest<{ user?: unknown; newPassword?: unknown; name?: unknown; password?: unknown }>(req, res);
        if (!input) return;
        const result = await accounts.resetPassword(input.user, input.newPassword);
        if (typeof result === 'object') return send(res, 400, result);
        return result ? send(res, 204, null) : send(res, 404, { error: 'No such user.' });
      }
      if (path === '/api/admin/users') {
        const input = await adminRequest(req, res);
        if (!input) return;
        return send(res, 200, accounts.listUsers());
      }
      if (path === '/api/highscores') {
        if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
        return send(res, 200, accounts.highscores());
      }
      if (path === '/api/accounts/login' || path === '/api/accounts/profile') {
        const wanted = path === '/api/accounts/login' ? 'POST' : 'PUT';
        if (req.method !== wanted) return send(res, 405, { error: 'Method not allowed.' });
        if (path === '/api/accounts/login' ? loginLimited(clientIp(req)) : saveLimited(clientIp(req))) return send(res, 429, TOO_MANY);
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
      if (publishLimited(clientIp(req))) return send(res, 429, { error: 'Too many worlds published, try again later.' });
      const input = await readJson(req, res);
      if (!input) return;
      const result = store.add(input.value);
      if ('error' in result) return send(res, 400, result);
      levels.push(...result.world.levels.map(prepareLevel));
      return send(res, 201, { ...result.world, editKey: result.editKey });
    })();
  });

  // Real messages are tiny (a loadout is the largest), so a small cap stops memory abuse.
  const wss = new WebSocketServer({ server: http, maxPayload: 8 * 1024 });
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
            if (loginLimited(ip)) return conn.send({ t: 'error', message: TOO_MANY.error });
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
  return http;
}
