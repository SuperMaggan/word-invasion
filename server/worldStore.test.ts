import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorldStore } from './worldStore';

const draft = {
  name: 'My <b>World</b>',
  icon: '🐉',
  preset: 'forest',
  levels: [{ name: 'Animals', promptLanguage: 'sv', answerLanguage: 'en', words: [{ prompt: 'hund', answers: ['dog'] }, { prompt: 'katt', answers: ['cat'] }, { prompt: 'häst', answers: ['horse', 'steed'] }] }],
};

describe('WorldStore', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'worlds-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('stores a sanitised world and reloads it after a restart', () => {
    const result = new WorldStore(dir).add(draft);
    if (!('world' in result)) throw new Error(result.error);
    expect(result.world.world.name).not.toMatch(/[<>]/);
    expect(result.world.world.custom).toBe(true);
    expect(result.world.levels[0]!.worldId).toBe(result.world.world.id);
    expect(new WorldStore(dir).list()).toHaveLength(1);
  });

  it('only lets the creator edit a world, and never lists the key', () => {
    const store = new WorldStore(dir);
    const created = store.add(draft);
    if (!('world' in created)) throw new Error(created.error);
    const id = created.world.world.id;
    expect(JSON.stringify(store.list())).not.toContain(created.editKey);
    expect(store.update(id, 'wrong', { ...draft, name: 'Hacked' })).toHaveProperty('status', 403);
    const updated = store.update(id, created.editKey, { ...draft, name: 'Renamed' });
    if (!('world' in updated)) throw new Error(updated.error);
    expect(updated.world.world).toMatchObject({ id, name: 'Renamed' });
    expect(new WorldStore(dir).list()[0]!.world.name).toBe('Renamed');
    expect(store.remove(id, 'wrong')).toHaveProperty('status', 403);
    expect(store.remove(id, created.editKey)).toEqual({ ok: true });
    expect(new WorldStore(dir).list()).toHaveLength(0);
  });

  it('lets the admin edit and delete any world without its key', () => {
    const store = new WorldStore(dir);
    const created = store.add(draft);
    if (!('world' in created)) throw new Error(created.error);
    const id = created.world.world.id;
    const updated = store.update(id, '', { ...draft, name: 'ByAdmin' }, true);
    if (!('world' in updated)) throw new Error(updated.error);
    expect(updated.world.world.name).toBe('ByAdmin');
    expect(store.update(id, created.editKey, { ...draft, name: 'Still owner' })).toHaveProperty('world');
    expect(store.remove(id, '', true)).toEqual({ ok: true });
  });

  it('rejects worlds without enough words, with a message', () => {
    const bad = { ...draft, levels: [{ ...draft.levels[0]!, words: draft.levels[0]!.words.slice(0, 1) }] };
    expect(new WorldStore(dir).add(bad)).toHaveProperty('error');
    expect(new WorldStore(dir).add('nonsense')).toHaveProperty('error');
  });
});
