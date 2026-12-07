import { describe, expect, it } from 'vitest';
import { createProfile } from '../core/game';
import { MemoryKeyValueStore } from './keyValueStore';
import { LocalStoragePlayerRepository } from './localStoragePlayerRepository';

describe('LocalStoragePlayerRepository', () => {
  it('round-trips and deletes profiles, tolerating corrupt data', async () => {
    const store = new MemoryKeyValueStore();
    const repo = new LocalStoragePlayerRepository(store);
    expect(await repo.load('p')).toBeNull();

    store.setItem('word-invasion:player:old', JSON.stringify({ id: 'old', name: 'Old' }));
    expect((await repo.load('old'))?.gold).toBe(0);

    const profile = createProfile('p', 'Player');
    await repo.save(profile);
    expect(await repo.load('p')).toEqual(profile);

    store.setItem('word-invasion:player:p', '{broken');
    expect(await repo.load('p')).toBeNull();

    await repo.save(profile);
    await repo.delete('p');
    expect(await repo.load('p')).toBeNull();
  });
});
