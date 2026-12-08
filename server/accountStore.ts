import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { upgradePercent } from '../src/core/upgrades';
import type { PlayerProfile } from '../src/core/types';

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
  /** Gold granted by the admin, handed to the player at their next login. */
  pendingGold?: number;
}

export interface UserSummary {
  name: string;
  createdAt: string | null;
  savedAt: string | null;
  profile: unknown | null;
  pendingGold: number;
}

export type LoginResult =
  | { status: 'created' | 'ok'; name: string; profile: unknown | null; bonusGold: number }
  | { status: 'taken' }
  | { error: string };

/** Accounts kept as one JSON file each; passwords are only stored as salted scrypt hashes. */
export class AccountStore {
  private readonly adminName: string;

  constructor(private readonly dir: string, adminName = '') {
    this.adminName = adminName.toLowerCase();
    mkdirSync(dir, { recursive: true });
  }

  /** Logs in, or creates the account when the name is free. A known name with another password is `taken`. */
  login(rawName: unknown, rawPassword: unknown): LoginResult {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return input;
    const { name, password } = input;
    const existing = this.read(name);
    if (!existing) {
      const salt = randomBytes(16).toString('hex');
      this.write(name, { name, salt, hash: hashPassword(password, salt), createdAt: new Date().toISOString() });
      return { status: 'created', name, profile: null, bonusGold: 0 };
    }
    if (!matches(existing, password)) return { status: 'taken' };
    const bonusGold = existing.pendingGold ?? 0;
    if (bonusGold > 0) {
      const { pendingGold: _claimed, ...rest } = existing;
      this.write(name, rest);
    }
    return { status: 'ok', name: existing.name, profile: existing.profile ?? null, bonusGold };
  }

  /** Stores a player's progress when the credentials are right. */
  saveProfile(rawName: unknown, rawPassword: unknown, profile: unknown): { ok: true } | { error: string; status: number } {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return { error: input.error, status: 400 };
    const existing = this.read(input.name);
    if (!existing || !matches(existing, input.password)) return { error: 'Wrong username or password.', status: 403 };
    const id = (profile as { id?: unknown } | null)?.id;
    if (typeof profile !== 'object' || profile === null || id !== `user:${input.name.toLowerCase()}`) return { error: 'Invalid profile.', status: 400 };
    this.write(input.name, { ...existing, profile, savedAt: new Date().toISOString() });
    return { ok: true };
  }

  isAdmin(rawName: unknown, rawPassword: unknown): boolean {
    if (typeof rawName !== 'string' || typeof rawPassword !== 'string' || rawName.trim().toLowerCase() !== this.adminName) return false;
    const existing = this.read(rawName.trim());
    return !!existing && matches(existing, rawPassword);
  }

  /** Admin tool: gives an existing account a new password. Returns false when there is no such account. */
  resetPassword(rawName: unknown, rawPassword: unknown): boolean | { error: string } {
    const input = this.validate(rawName, rawPassword);
    if ('error' in input) return input;
    const existing = this.read(input.name);
    if (!existing) return false;
    const salt = randomBytes(16).toString('hex');
    this.write(input.name, { ...existing, salt, hash: hashPassword(input.password, salt) });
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

  /** Every registered account with its saved progress; never includes password data. */
  listUsers(): UserSummary[] {
    const users: UserSummary[] = [];
    for (const file of readdirSync(this.dir).filter((f) => f.endsWith('.json'))) {
      try {
        const a = JSON.parse(readFileSync(`${this.dir}/${file}`, 'utf8')) as StoredAccount;
        users.push({ name: a.name, createdAt: a.createdAt ?? null, savedAt: a.savedAt ?? null, profile: a.profile ?? null, pendingGold: a.pendingGold ?? 0 });
      } catch {
        // Skip unreadable files.
      }
    }
    return users.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The best players: highest difficulty beaten first, then the share of upgrades bought. */
  highscores(limit = 10): { name: string; upgradePercent: number; difficulty: number }[] {
    return this.listUsers()
      .filter((u) => u.profile)
      .map((u) => {
        const p = u.profile as PlayerProfile;
        return { name: u.name, upgradePercent: upgradePercent(p), difficulty: Math.max(0, ...Object.values(p.difficultyCleared ?? {})) };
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
    writeFileSync(this.file(name), JSON.stringify(account));
  }
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 32).toString('hex');
}

function matches(account: StoredAccount, password: string): boolean {
  const expected = Buffer.from(account.hash, 'hex');
  const actual = Buffer.from(hashPassword(password, account.salt), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
