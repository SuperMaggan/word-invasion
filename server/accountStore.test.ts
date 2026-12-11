import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountStore, ratingChange } from './accountStore';

const store = () => new AccountStore(mkdtempSync(join(tmpdir(), 'accounts-')));

describe('AccountStore', () => {
  it('creates an account, then logs in with the same password', async () => {
    const accounts = store();
    expect(await accounts.login('Anna', '1')).toMatchObject({ status: 'created' });
    expect(await accounts.login('anna', '1')).toMatchObject({ status: 'ok', name: 'Anna' });
  });

  it('reports a name as taken when the password differs', async () => {
    const accounts = store();
    await accounts.login('Anna', '1');
    expect(await accounts.login('ANNA', '2')).toEqual({ status: 'taken' });
  });

  it('returns the saved profile on login, but only for the right password', async () => {
    const accounts = store();
    await accounts.login('Anna', '1');
    const profile = { id: 'user:anna', gold: 5 };
    expect(await accounts.saveProfile('Anna', 'nope', profile)).toMatchObject({ status: 403 });
    expect(await accounts.saveProfile('Anna', '1', { id: 'user:bob' })).toMatchObject({ status: 400 });
    expect(await accounts.saveProfile('Anna', '1', profile)).toEqual({ ok: true });
    expect(await accounts.login('Anna', '1')).toMatchObject({ profile });
  });

  it('clamps a forged profile to what the game can produce', async () => {
    const accounts = store();
    await accounts.login('Anna', '1');
    await accounts.saveProfile('Anna', '1', { id: 'user:anna', gold: 1e15, upgrades: { lives: 99, cheat: 5 }, difficultyCleared: { w1: 500 }, difficultyRewards: { w1: [1, 21, 'invalid'] }, artifacts: ['clover', 'phoenix-heart', 'hourglass-dominion', 'spice-sovereign', 'nope'], activeArtifacts: ['clover', 'phoenix-heart', 'hourglass-dominion', 'spice-sovereign'], achievementIds: ['first-victory', 'fake-title'], selectedTitleId: 'first-victory', extra: 1 });
    const saved = (await accounts.login('Anna', '1')) as { profile: Record<string, unknown> };
    expect(saved.profile).toMatchObject({
      gold: 1_000_000_000,
      upgrades: { lives: 20 },
      difficultyCleared: { w1: 20 },
      artifacts: ['clover', 'phoenix-heart', 'hourglass-dominion', 'spice-sovereign'],
      activeArtifacts: ['clover', 'phoenix-heart'],
    });
    expect(saved.profile.difficultyRewards).toEqual({ w1: [1, 20] });
    expect(saved.profile.achievementIds).toEqual(['first-victory']);
    expect(saved.profile.selectedTitleId).toBe('first-victory');
    expect(saved.profile).not.toHaveProperty('extra');
  });

  it('hands out a session token that works instead of the password until the password is reset', async () => {
    const accounts = store();
    const created = (await accounts.login('Anna', 'pw')) as { token: string };
    const again = (await accounts.login('Anna', created.token)) as { status: string; token: string };
    expect(again).toMatchObject({ status: 'ok', token: created.token });
    expect(await accounts.saveProfile('Anna', created.token, { id: 'user:anna' })).toEqual({ ok: true });
    expect(await accounts.login('Anna', 'tk_guess')).toEqual({ status: 'taken' });
    await accounts.resetPassword('Anna', 'new');
    expect(await accounts.login('Anna', created.token)).toEqual({ status: 'taken' });
  });

  it('recognises the admin and lists users without secrets', async () => {
    const accounts = new AccountStore(mkdtempSync(join(tmpdir(), 'accounts-')), 'Boss');
    await accounts.login('Boss', 'pw');
    await accounts.login('Anna', '1');
    expect(await accounts.isAdmin('BOSS', 'pw')).toBe(true);
    expect(await accounts.isAdmin('Anna', '1')).toBe(false);
    expect(await accounts.isAdmin('Boss', 'x')).toBe(false);
    const users = accounts.listUsers();
    expect(users.map((u) => u.name)).toEqual(['Anna', 'Boss']);
    expect(JSON.stringify(users)).not.toMatch(/hash|salt/);
  });

  it('ranks highscores by difficulty beaten, then upgrades', async () => {
    const accounts = store();
    for (const [name, difficulty] of [['Anna', 3], ['Bo', 5], ['Cy', 5]] as const) {
      await accounts.login(name, '1');
      await accounts.saveProfile(name, '1', {
        id: `user:${name.toLowerCase()}`,
        gold: 0,
        upgrades: name === 'Cy' ? { lives: 10 } : {},
        difficultyCleared: { w1: difficulty },
        ...(name === 'Cy' ? { achievementIds: ['first-victory'], selectedTitleId: 'first-victory' } : {}),
      });
    }
    await accounts.login('Dee', '1');
    const scores = accounts.highscores();
    expect(scores.map((s) => s.name)).toEqual(['Cy', 'Bo', 'Anna']);
    expect(scores[0]).toMatchObject({ difficulty: 5, playerClass: null });
    expect(scores[0]?.title).toBe('Defender');
    expect(scores[1]?.title).toBeNull();
  });

  it('rates versus wins with diminishing returns and a cap on the rating gap', async () => {
    const accounts = store();
    for (const n of ['Ann', 'Bob']) await accounts.login(n, '1');
    expect(await accounts.verify('ann', '1')).toBe('Ann');
    expect(await accounts.verify('ann', 'x')).toBeNull();
    const first = accounts.recordVersus('Ann', ['Bob']);
    expect(first.get('Ann')).toEqual({ delta: 16, rating: 1016 });
    expect(first.get('Bob')).toEqual({ delta: -16, rating: 984 });
    expect(accounts.recordVersus('Ann', ['Bob']).get('Ann')!.delta).toBeLessThan(16);
    expect(accounts.recordVersus('Ann', ['Ann']).size).toBe(0);
    expect(ratingChange(1400, 1000)).toBe(0);
    expect(ratingChange(1000, 1400)).toBe(0);
    expect(ratingChange(1000, 1250)).toBeGreaterThan(16);
  });

  it('lets the admin reset a password', async () => {
    const accounts = store();
    await accounts.login('Anna', '1');
    expect(await accounts.resetPassword('Anna', 'new')).toBe(true);
    expect(await accounts.resetPassword('Nobody', 'new')).toBe(false);
    expect(await accounts.login('Anna', '1')).toEqual({ status: 'taken' });
    expect(await accounts.login('Anna', 'new')).toMatchObject({ status: 'ok' });
  });

  it('delivers admin gold once, at the next login', async () => {
    const accounts = store();
    await accounts.login('Anna', '1');
    expect(accounts.giveGold('Anna', 50)).toBe(true);
    expect(accounts.giveGold('Anna', 25)).toBe(true);
    expect(accounts.giveGold('Nobody', 5)).toBe(false);
    expect(accounts.giveGold('Anna', -1)).toHaveProperty('error');
    expect(accounts.listUsers()[0]!.pendingGold).toBe(75);
    expect(await accounts.login('Anna', '1')).toMatchObject({ bonusGold: 75 });
    expect(await accounts.login('Anna', '1')).toMatchObject({ bonusGold: 0 });
  });

  it('rejects empty names and passwords', async () => {
    const accounts = store();
    expect(await accounts.login('  ', '1')).toHaveProperty('error');
    expect(await accounts.login('Anna', '')).toHaveProperty('error');
  });
});
