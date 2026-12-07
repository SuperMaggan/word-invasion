import type { PlayerProfile } from '../core/types';

/**
 * The only way game code reads or writes player data. It is async so a
 * server-backed implementation can replace the local one without API changes.
 */
export interface PlayerRepository {
  load(playerId: string): Promise<PlayerProfile | null>;
  save(profile: PlayerProfile): Promise<void>;
  delete(playerId: string): Promise<void>;
}
