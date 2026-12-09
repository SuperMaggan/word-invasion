import type { PlayerProfile } from '../core/types';
import type { KeyValueStore } from './keyValueStore';
import { LocalStoragePlayerRepository } from './localStoragePlayerRepository';
import type { PlayerRepository } from './playerRepository';

/** Stores keys under a prefix so a second set of profiles can live beside the real ones. */
class PrefixedStore implements KeyValueStore {
  constructor(private readonly store: KeyValueStore, private readonly prefix: string) {}
  getItem(key: string): string | null {
    return this.store.getItem(this.prefix + key);
  }
  setItem(key: string, value: string): void {
    this.store.setItem(this.prefix + key, value);
  }
  removeItem(key: string): void {
    this.store.removeItem(this.prefix + key);
  }
}

/**
 * While the sandbox is active, the player's progress is read from and written to a local-only copy,
 * so nothing gained or bought there reaches the real profile or the account server.
 * The copy starts as a snapshot of the real profile.
 */
export class SandboxRepository implements PlayerRepository {
  private readonly sandbox: PlayerRepository;

  constructor(
    private readonly real: PlayerRepository,
    store: KeyValueStore,
    private readonly active: (playerId: string) => boolean,
  ) {
    this.sandbox = new LocalStoragePlayerRepository(new PrefixedStore(store, 'sandbox:'));
  }

  async load(playerId: string): Promise<PlayerProfile | null> {
    if (!this.active(playerId)) return this.real.load(playerId);
    return (await this.sandbox.load(playerId)) ?? this.real.load(playerId);
  }

  async save(profile: PlayerProfile): Promise<void> {
    if (this.active(profile.id)) await this.sandbox.save(profile);
    else await this.real.save(profile);
  }

  async delete(playerId: string): Promise<void> {
    await this.sandbox.delete(playerId);
    await this.real.delete(playerId);
  }

  /** Forgets the sandbox copy so the next sandbox session starts from the real profile again. */
  async reset(playerId: string): Promise<void> {
    await this.sandbox.delete(playerId);
  }
}
