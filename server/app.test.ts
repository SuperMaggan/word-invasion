import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccountStore } from './accountStore';
import { createApp } from './app';
import { RoomManager } from './rooms';
import { WorldStore } from './worldStore';

const draft = {
  name: 'Test World',
  icon: '🐉',
  preset: 'forest',
  levels: [{ name: 'Animals', promptLanguage: 'sv', answerLanguage: 'en', words: [{ prompt: 'hund', answers: ['dog'] }, { prompt: 'katt', answers: ['cat'] }, { prompt: 'häst', answers: ['horse'] }] }],
};

describe('HTTP routes', () => {
  let dir: string;
  let server: ReturnType<typeof createApp>;
  let base: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'app-'));
    const accounts = new AccountStore(join(dir, 'accounts'), 'Boss');
    const levels: never[] = [];
    server = createApp({ levels, accounts, store: new WorldStore(join(dir, 'worlds')), rooms: new RoomManager(levels, Math.random, accounts) });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
    fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  it('logs in with a password and then with the returned token', async () => {
    const first = (await (await post('/api/accounts/login', { name: 'Ann', password: 'secret1' })).json()) as { token: string };
    expect(first.token).toMatch(/^tk_/);
    const again = await post('/api/accounts/login', { name: 'Ann', password: first.token });
    expect(again.status).toBe(200);
    const wrong = await post('/api/accounts/login', { name: 'Ann', password: 'nope' });
    expect(await wrong.json()).toEqual({ status: 'taken' });
  });

  it('keeps admin routes for the admin only', async () => {
    await post('/api/accounts/login', { name: 'Boss', password: 'bosspass' });
    await post('/api/accounts/login', { name: 'Ann', password: 'secret1' });
    expect((await fetch(base + '/api/admin/users')).status).toBe(405);
    expect((await post('/api/admin/users', { name: 'Ann', password: 'secret1' })).status).toBe(403);
    expect((await post('/api/admin/users', { name: 'Boss', password: 'bosspass' })).status).toBe(200);
    expect((await post('/api/admin/gold', { name: 'Boss', password: 'bosspass', user: 'Ann', amount: 50 })).status).toBe(204);
    expect((await post('/api/admin/gold', { name: 'Boss', password: 'bosspass', user: 'Nobody', amount: 50 })).status).toBe(404);
  });

  it('lets only the creator or the admin edit a world', async () => {
    await post('/api/accounts/login', { name: 'Boss', password: 'bosspass' });
    const created = (await (await post('/api/worlds', draft)).json()) as { editKey: string; world: { id: string } };
    const url = `/api/worlds/${created.world.id}`;
    expect((await post(url, draft, {}, 'PUT')).status).toBe(403);
    expect((await post(url, draft, { 'x-edit-key': created.editKey }, 'PUT')).status).toBe(200);
    expect((await post(url, draft, { 'x-admin-name': 'Boss', 'x-admin-password': 'bosspass' }, 'PUT')).status).toBe(200);
    expect((await fetch(base + url, { method: 'DELETE' })).status).toBe(403);
    expect((await fetch(base + url, { method: 'DELETE', headers: { 'x-edit-key': created.editKey } })).status).toBe(204);
  });

  it('rate limits logins per client address from Fly-Client-IP', async () => {
    const attempt = (ip: string) => post('/api/accounts/login', { name: 'Ann', password: 'x' }, { 'fly-client-ip': ip });
    for (let i = 0; i < 20; i++) expect((await attempt('1.1.1.1')).status).not.toBe(429);
    expect((await attempt('1.1.1.1')).status).toBe(429);
    expect((await attempt('2.2.2.2')).status).not.toBe(429);
  });
});
