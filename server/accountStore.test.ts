import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountStore, ratingChange } from './accountStore';

const store = () => new AccountStore(mkdtempSync(join(tmpdir(), 'accounts-')));

describe('AccountStore', () => {
  it('creates an account, then logs in with the same password', () => {
    const accounts = store();
    expect(accounts.login('Anna', '1')).toMatchObject({ status: 'created' });
    expect(accounts.login('anna', '1')).toMatchObject({ status: 'ok', name: 'Anna' });
  });

  it('reports a name as taken when the password differs', () => {
    const accounts = store();
    accounts.login('Anna', '1');
    expect(accounts.login('ANNA', '2')).toEqual({ status: 'taken' });
  });

  it('returns the saved profile on login, but only for the right password', () => {
    const accounts = store();
    accounts.login('Anna', '1');
    const profile = { id: 'user:anna', gold: 5 };
    expect(accounts.saveProfile('Anna', 'nope', profile)).toMatchObject({ status: 403 });
    expect(accounts.saveProfile('Anna', '1', { id: 'user:bob' })).toMatchObject({ status: 400 });
    expect(accounts.saveProfile('Anna', '1', profile)).toEqual({ ok: true });
    expect(accounts.login('Anna', '1')).toMatchObject({ profile });
  });

  it('recognises the admin and lists users without secrets', () => {
    const accounts = new AccountStore(mkdtempSync(join(tmpdir(), 'accounts-')), 'Boss');
    accounts.login('Boss', 'pw');
    accounts.login('Anna', '1');
    expect(accounts.isAdmin('BOSS', 'pw')).toBe(true);
    expect(accounts.isAdmin('Anna', '1')).toBe(false);
    expect(accounts.isAdmin('Boss', 'x')).toBe(false);
    const users = accounts.listUsers();
    expect(users.map((u) => u.name)).toEqual(['Anna', 'Boss']);
    expect(JSON.stringify(users)).not.toMatch(/hash|salt/);
  });

  it('ranks highscores by difficulty beaten, then upgrades', () => {
    const accounts = store();
    for (const [name, difficulty] of [['Anna', 3], ['Bo', 5], ['Cy', 5]] as const) {
      accounts.login(name, '1');
      accounts.saveProfile(name, '1', { id: `user:${name.toLowerCase()}`, gold: 0, upgrades: name === 'Cy' ? { lives: 1 } : {}, difficultyCleared: { w1: difficulty } });
    }
    accounts.login('Dee', '1');
    const scores = accounts.highscores();
    expect(scores.map((s) => s.name)).toEqual(['Cy', 'Bo', 'Anna']);
    expect(scores[0]).toMatchObject({ difficulty: 5 });
  });

  it('rates versus wins with diminishing returns and a cap on the rating gap', () => {
    const accounts = store();
    for (const n of ['Ann', 'Bob']) accounts.login(n, '1');
    expect(accounts.verify('ann', '1')).toBe('Ann');
    expect(accounts.verify('ann', 'x')).toBeNull();
    const first = accounts.recordVersus('Ann', ['Bob']);
    expect(first.get('Ann')).toEqual({ delta: 16, rating: 1016 });
    expect(first.get('Bob')).toEqual({ delta: -16, rating: 984 });
    expect(accounts.recordVersus('Ann', ['Bob']).get('Ann')!.delta).toBeLessThan(16);
    expect(accounts.recordVersus('Ann', ['Ann']).size).toBe(0);
    expect(ratingChange(1400, 1000)).toBe(0);
    expect(ratingChange(1000, 1400)).toBe(0);
    expect(ratingChange(1000, 1250)).toBeGreaterThan(16);
  });

  it('lets the admin reset a password', () => {
    const accounts = store();
    accounts.login('Anna', '1');
    expect(accounts.resetPassword('Anna', 'new')).toBe(true);
    expect(accounts.resetPassword('Nobody', 'new')).toBe(false);
    expect(accounts.login('Anna', '1')).toEqual({ status: 'taken' });
    expect(accounts.login('Anna', 'new')).toMatchObject({ status: 'ok' });
  });

  it('delivers admin gold once, at the next login', () => {
    const accounts = store();
    accounts.login('Anna', '1');
    expect(accounts.giveGold('Anna', 50)).toBe(true);
    expect(accounts.giveGold('Anna', 25)).toBe(true);
    expect(accounts.giveGold('Nobody', 5)).toBe(false);
    expect(accounts.giveGold('Anna', -1)).toHaveProperty('error');
    expect(accounts.listUsers()[0]!.pendingGold).toBe(75);
    expect(accounts.login('Anna', '1')).toMatchObject({ bonusGold: 75 });
    expect(accounts.login('Anna', '1')).toMatchObject({ bonusGold: 0 });
  });

  it('rejects empty names and passwords', () => {
    const accounts = store();
    expect(accounts.login('  ', '1')).toHaveProperty('error');
    expect(accounts.login('Anna', '')).toHaveProperty('error');
  });
});
