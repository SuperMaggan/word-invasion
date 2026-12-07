import type { PlayerProfile } from '../core/types';
import type { KeyValueStore } from './keyValueStore';
import type { PlayerRepository } from './playerRepository';

const KEY_PREFIX = 'word-invasion:player:';

export class LocalStoragePlayerRepository implements PlayerRepository {
  constructor(private readonly store: KeyValueStore) {}

  async load(playerId: string): Promise<PlayerProfile | null> {
    const raw = this.store.getItem(KEY_PREFIX + playerId);
    if (raw === null) return null;
    try {
      // Profiles saved before a field existed get its default.
      return { gold: 0, upgrades: {}, progress: {}, difficultyCleared: {}, ...(JSON.parse(raw) as Partial<PlayerProfile>) } as PlayerProfile;
    } catch {
      return null;
    }
  }

  async save(profile: PlayerProfile): Promise<void> {
    this.store.setItem(KEY_PREFIX + profile.id, JSON.stringify(profile));
  }

  async delete(playerId: string): Promise<void> {
    this.store.removeItem(KEY_PREFIX + playerId);
  }
}
