import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { upgradePercent } from '../src/core/upgrades';
import { ACHIEVEMENTS } from '../src/core/achievements';
import type { PlayerProfile } from '../src/core/types';
import { sanitizeProfile } from './profileSanitizer';

export const MAX_NAME = 20;
export const MAX_PASSWORD = 100;
export const MAX_GIFT = 1_000_000;

interface StoredAccount {
  name: string;
  salt: string;
  hash: string;
  profile?: unknown;
  /** ISO times; missing on accounts made before they were tracked. */
  createdAt?: string;
  savedAt?: string;
  /** Admin-granted gold, handed to the player at their next login. */
  pendingGold?: number;
  /** SHA-256 of each session token handed out at login, newest last. Devices keep a token instead of the password. */
  tokens?: string[];
  /** Versus rating and record. */
  pvp?: { rating: number; wins: number; losses: number };
}

export const START_RATING = 1000;
/** Rating points at stake for an evenly matched pair. */
export const RATING_K = 32;
/** Beyond this rating gap the match is unrated, so a strong player can't farm a weak one (or the reverse). */
export const RATING_CAP = 300;

/** Points the winner gains and the loser loses; 0 when the players are too far apart. */
export function ratingChange(winnerRating: number, loserRating: number): number {
  const gap = winnerRating - loserRating;
  if (Math.abs(gap) > RATING_CAP) return 0;
  const expected = 1 / (1 + 10 ** (-gap / 400));
  return Math.max(1, Math.round(RATING_K * (1 - expected)));
}

export interface UserSummary {
  name: string;
  createdAt: string | null;
  savedAt: string | null;
  profile: unknown | null;
  pendingGold: number;
  pvp?: { rating: number; wins: number; losses: number };
}

export type LoginResult =
  | { status: 'created' | 'ok'; name: string; profile: unknown | null; bonusGold: number; token: string }
  | { status: 'taken' }
  | { error: string };

/** Accounts kept as one JSON file each; passwords are only stored as salted scrypt hashes. */
export class AccountStore {
  private readonly adminName: string;
  /** Parsed account list; the files are only re-read after a write. */
  private usersCache: UserSummary[] | null = null;

  constructor(private readonly dir: string, adminName = '') {
    this.adminName = adminName.toLowerCase();
    mkdirSync(dir, { recursive: true });
  }

  /** Logs in, or creates the account when the name is free. A known name with another password is `taken`. */
  async login(rawName: unknown, rawPassword: unknown): Promise<LoginResult> {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return input;
    const { name, password } = input;
    const existing = this.read(name);
    if (!existing) {
      const salt = randomBytes(16).toString('hex');
      const token = newToken();
      this.write(name, { name, salt, hash: await hashPassword(password, salt), tokens: [hashToken(token)], createdAt: new Date().toISOString() });
      return { status: 'created', name, profile: null, bonusGold: 0, token };
    }
    if (!(await matches(existing, password))) return { status: 'taken' };
    // Logging in with a token keeps it; logging in with the password hands out a new one.
    const viaToken = isToken(password);
    const token = viaToken ? password : newToken();
    const bonusGold = existing.pendingGold ?? 0;
    const { pendingGold: _claimed, ...rest } = existing;
    if (bonusGold > 0 || !viaToken) this.write(name, { ...(bonusGold > 0 ? rest : existing), ...(viaToken ? {} : { tokens: [...(existing.tokens ?? []), hashToken(token)].slice(-MAX_TOKENS) }) });
    return { status: 'ok', name: existing.name, profile: existing.profile ?? null, bonusGold, token };
  }

  /** Stores a player's progress when the credentials are right. */
  async saveProfile(rawName: unknown, rawPassword: unknown, profile: unknown): Promise<{ ok: true } | { error: string; status: number }> {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return { error: input.error, status: 400 };
    const existing = this.read(input.name);
    if (!existing || !(await matches(existing, input.password))) return { error: 'Wrong username or password.', status: 403 };
    const clean = sanitizeProfile(profile);
    if (!clean || clean.id !== `user:${input.name.toLowerCase()}`) return { error: 'Invalid profile.', status: 400 };
    this.write(input.name, { ...existing, profile: clean, savedAt: new Date().toISOString() });
    return { ok: true };
  }

  async isAdmin(rawName: unknown, rawPassword: unknown): Promise<boolean> {
    if (typeof rawName !== 'string' || typeof rawPassword !== 'string' || rawName.trim().toLowerCase() !== this.adminName) return false;
    const existing = this.read(rawName.trim());
    return !!existing && (await matches(existing, rawPassword));
  }

  /** Admin tool: gives an existing account a new password. Returns false when there is no such account. */
  async resetPassword(rawName: unknown, rawPassword: unknown): Promise<boolean | { error: string }> {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return input;
    const existing = this.read(input.name);
    if (!existing) return false;
    const salt = randomBytes(16).toString('hex');
    const { tokens: _revoked, ...rest } = existing;
    this.write(input.name, { ...rest, salt, hash: await hashPassword(input.password, salt) });
    return true;
  }

  /** Admin tool: queues gold for a player, delivered at their next login. Returns false when there is no such account. */
  giveGold(rawName: unknown, amount: unknown): boolean | { error: string } {
    if (typeof rawName !== 'string' || !Number.isInteger(amount) || (amount as number) < 1 || (amount as number) > MAX_GIFT) return { error: `Enter a whole number of gold from 1 to ${MAX_GIFT}.` };
    const existing = this.read(rawName.trim());
    if (!existing) return false;
    this.write(existing.name, { ...existing, pendingGold: (existing.pendingGold ?? 0) + (amount as number) });
    return true;
  }

  /** The account's canonical name when the credentials are right; never creates an account. */
  async verify(rawName: unknown, rawPassword: unknown): Promise<string | null> {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return null;
    const existing = this.read(input.name);
    return existing && (await matches(existing, input.password)) ? existing.name : null;
  }

  /** Applies a finished versus match: the winner beats every loser. Returns each rated account's net rating change and new rating. */
  recordVersus(winner: string, losers: string[]): Map<string, { delta: number; rating: number }> {
    const accounts = new Map<string, StoredAccount>();
    const load = (name: string) => {
      const key = name.toLowerCase();
      if (!accounts.has(key)) {
        const found = this.read(name);
        if (found) accounts.set(key, found);
      }
      return accounts.get(key);
    };
    const deltas = new Map<string, number>();
    const w = load(winner);
    if (!w) return new Map();
    const pvp = (a: StoredAccount) => (a.pvp ??= { rating: START_RATING, wins: 0, losses: 0 });
    for (const loserName of new Set(losers)) {
      const l = load(loserName);
      if (!l || l.name.toLowerCase() === w.name.toLowerCase()) continue;
      const points = ratingChange(pvp(w).rating, pvp(l).rating);
      if (points > 0) {
        pvp(w).rating += points;
        pvp(w).wins += 1;
        pvp(l).rating = Math.max(0, pvp(l).rating - points);
        pvp(l).losses += 1;
      }
      deltas.set(w.name, (deltas.get(w.name) ?? 0) + points);
      deltas.set(l.name, (deltas.get(l.name) ?? 0) - points);
    }
    const result = new Map<string, { delta: number; rating: number }>();
    for (const [name, delta] of deltas) {
      const account = accounts.get(name.toLowerCase())!;
      this.write(account.name, account);
      result.set(account.name, { delta, rating: account.pvp!.rating });
    }
    return result;
  }

  /** Every registered account with its saved progress; never includes password data. */
  listUsers(): UserSummary[] {
    if (this.usersCache) return [...this.usersCache];
    const users: UserSummary[] = [];
    for (const file of readdirSync(this.dir).filter((f) => f.endsWith('.json'))) {
      try {
        const a = JSON.parse(readFileSync(`${this.dir}/${file}`, 'utf8')) as StoredAccount;
        users.push({ name: a.name, createdAt: a.createdAt ?? null, savedAt: a.savedAt ?? null, profile: a.profile ?? null, pendingGold: a.pendingGold ?? 0, ...(a.pvp ? { pvp: a.pvp } : {}) });
      } catch {
        // Skip unreadable files.
      }
    }
    this.usersCache = users.sort((a, b) => a.name.localeCompare(b.name));
    return [...this.usersCache];
  }

  /** Every ranked player, best difficulty first; the client re-sorts it for the upgrade and PvP lists. */
  highscores(limit = 200): { name: string; upgradePercent: number; difficulty: number; pvpRating: number | null; playerClass: string | null; title: string | null }[] {
    return this.listUsers()
      .filter((u) => u.profile)
      .map((u) => {
        const p = u.profile as PlayerProfile;
        const games = u.pvp ? u.pvp.wins + u.pvp.losses : 0;
        const title = ACHIEVEMENTS.find((achievement) => achievement.id === p.selectedTitleId && (p.achievementIds ?? []).includes(achievement.id))?.title ?? null;
        return { name: u.name, upgradePercent: upgradePercent(p), difficulty: Math.max(0, ...Object.values(p.difficultyCleared ?? {})), pvpRating: games > 0 ? u.pvp!.rating : null, playerClass: p.playerClass ?? null, title };
      })
      .sort((a, b) => b.difficulty - a.difficulty || b.upgradePercent - a.upgradePercent || a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  private validate(rawName: unknown, rawPassword: unknown): { name: string; password: string } | { error: string } {
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    if (!name || name.length > MAX_NAME) return { error: `Enter a username of 1-${MAX_NAME} characters.` };
    if (!password || password.length > MAX_PASSWORD) return { error: 'Enter a password.' };
    return { name, password };
  }

  private file(name: string): string {
    return `${this.dir}/${createHash('sha256').update(name.toLowerCase()).digest('hex')}.json`;
  }

  private read(name: string): StoredAccount | null {
    try {
      return JSON.parse(readFileSync(this.file(name), 'utf8')) as StoredAccount;
    } catch {
      return null;
    }
  }

  private write(name: string, account: StoredAccount): void {
    const target = this.file(name);
    // Write beside the file and rename, so a crash mid-write never leaves a half-written account.
    const temp = `${target}.tmp`;
    writeFileSync(temp, JSON.stringify(account));
    renameSync(temp, target);
    this.usersCache = null;
  }
}

const MAX_TOKENS = 5;
const TOKEN_PREFIX = 'tk_';

const newToken = (): string => TOKEN_PREFIX + randomBytes(24).toString('hex');
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
const isToken = (secret: string): boolean => secret.startsWith(TOKEN_PREFIX);

function hashPassword(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => scrypt(password, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString('hex')))));
}

/** A secret is a session token (cheap to check) or the password (scrypt). */
async function matches(account: StoredAccount, password: string): Promise<boolean> {
  if (isToken(password) && account.tokens?.includes(hashToken(password))) return true;
  const expected = Buffer.from(account.hash, 'hex');
  const actual = Buffer.from(await hashPassword(password, account.salt), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
