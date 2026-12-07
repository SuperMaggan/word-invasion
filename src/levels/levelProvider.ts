import type { Level, LevelSummary, WorldInfo } from '../core/types';

export interface LevelProvider {
  listWorlds(): Promise<WorldInfo[]>;
  /** All levels, ordered by world and then week. */
  list(): Promise<LevelSummary[]>;
  get(levelId: string): Promise<Level | null>;
}
