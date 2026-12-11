import type { PlayerProfile } from '../core/types';
import type { PlayerRepository } from './playerRepository';

const CREDENTIALS_KEY = 'word-invasion:credentials';

interface Credentials {
  name: string;
  password: string;
}

export type LoginOutcome =
  | { status: 'created' | 'ok'; name: string; profile: PlayerProfile | null; bonusGold: number; token: string }
  | { status: 'taken' }
  | { status: 'error'; message: string };

/** Logs in on the server, creating the account if the name is free. */
export async function loginAccount(baseUrl: string, name: string, password: string): Promise<LoginOutcome> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/accounts/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { status: 'error', message: 'Could not reach the server.' };
  }
  const body = (await response.json().catch(() => ({}))) as { status?: string; name?: string; profile?: PlayerProfile | null; bonusGold?: number; token?: string; error?: string };
  if (body.status === 'taken') return { status: 'taken' };
  if (!response.ok || (body.status !== 'created' && body.status !== 'ok')) return { status: 'error', message: body.error ?? 'Could not log in.' };
  return { status: body.status, name: body.name ?? name, profile: body.profile ?? null, bonusGold: body.bonusGold ?? 0, token: body.token ?? password };
}

/** `secret` is the session token the server handed out, so the password itself is never kept on the device. */
export function rememberCredentials(store: Storage, name: string, secret: string): void {
  store.setItem(CREDENTIALS_KEY, JSON.stringify({ name, password: secret }));
}

export function forgetCredentials(store: Storage): void {
  store.removeItem(CREDENTIALS_KEY);
}

export function readCredentials(store: Storage): Credentials | null {
  try {
    const parsed = JSON.parse(store.getItem(CREDENTIALS_KEY) ?? 'null') as Credentials | null;
    return parsed && typeof parsed.name === 'string' && typeof parsed.password === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

/** Saves to the server's copy of an account. Failures are ignored: the local copy still has the progress. */
export async function pushProfile(baseUrl: string, credentials: Credentials, profile: PlayerProfile): Promise<void> {
  try {
    await fetch(`${baseUrl}/api/accounts/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, profile }),
      keepalive: true,
    });
  } catch {
    // Offline.
  }
}

export interface AdminUser {
  name: string;
  createdAt: string | null;
  savedAt: string | null;
  profile: PlayerProfile | null;
  pendingGold: number;
}

/** Lists every registered account; only the admin account is allowed to. Throws with a message to show. */
export interface Highscore {
  name: string;
  upgradePercent: number;
  difficulty: number;
  pvpRating: number | null;
  playerClass?: string | null;
  title?: string | null;
}

export async function fetchHighscores(baseUrl: string): Promise<Highscore[]> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/highscores`);
  } catch {
    throw new Error('Could not reach the server.');
  }
  const body = (await response.json().catch(() => null)) as Highscore[] | null;
  if (!response.ok || !Array.isArray(body)) throw new Error('Could not load the highscores.');
  return body;
}

export async function fetchUsers(baseUrl: string, credentials: Credentials): Promise<AdminUser[]> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/admin/users`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
  } catch {
    throw new Error('Could not reach the server.');
  }
  const body = (await response.json().catch(() => null)) as AdminUser[] | { error?: string } | null;
  if (!response.ok || !Array.isArray(body)) throw new Error((body as { error?: string } | null)?.error ?? 'Could not load the users.');
  return body;
}

/** Admin only: sets a new password for a user. Throws with a message to show. */
export async function resetUserPassword(baseUrl: string, credentials: Credentials, user: string, newPassword: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/admin/reset`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...credentials, user, newPassword }) });
  } catch {
    throw new Error('Could not reach the server.');
  }
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? 'Could not reset the password.');
}

/** Admin only: queues gold for a user, delivered when they next open the game. Throws with a message to show. */
export async function giveUserGold(baseUrl: string, credentials: Credentials, user: string, amount: number): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/admin/gold`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...credentials, user, amount }) });
  } catch {
    throw new Error('Could not reach the server.');
  }
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? 'Could not give the gold.');
}

/** Keeps progress locally and, for a logged-in account, mirrors every save to the server so other devices see it. */
export class AccountSyncRepository implements PlayerRepository {
  constructor(
    private readonly local: PlayerRepository,
    private readonly store: Storage,
    private readonly baseUrl: string,
  ) {}

  load(playerId: string): Promise<PlayerProfile | null> {
    return this.local.load(playerId);
  }

  async save(profile: PlayerProfile): Promise<void> {
    await this.local.save(profile);
    const credentials = readCredentials(this.store);
    if (credentials && profile.id === `user:${credentials.name.toLowerCase()}`) void pushProfile(this.baseUrl, credentials, profile);
  }

  delete(playerId: string): Promise<void> {
    return this.local.delete(playerId);
  }
}
