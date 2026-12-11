import type { Level, LevelSummary, WorldInfo } from '../core/types';
import type { LevelProvider } from './levelProvider';
import { prepareLevel } from '../core/game';
import levelIndex from 'virtual:level-index';
import worldsData from './worlds.json';

// Every JSON file in ./data is a level; drop in new files to add levels.
// Only the small index is bundled up front; each level's words are fetched as their own chunk when first played.
const loaders = import.meta.glob<Level>('./data/*.json', { import: 'default' });
export const BUILT_IN_WORLDS: WorldInfo[] = worldsData;

export class StaticLevelProvider implements LevelProvider {
  private readonly summaries: LevelSummary[];
  private readonly loaded = new Map<string, Level>();

  /** `extraLevels` are fully loaded levels (e.g. player-made worlds) offered next to the built-in ones. */
  constructor(
    extraLevels: Level[] = [],
    private readonly worlds: WorldInfo[] = BUILT_IN_WORLDS,
    includeBuiltIn = true,
  ) {
    for (const level of extraLevels) this.loaded.set(level.id, prepareLevel(level));
    const extras = extraLevels.map(({ id, name, worldId, week }) => ({ id, name, worldId, week }));
    const order = (l: LevelSummary) => this.worlds.findIndex((w) => w.id === l.worldId);
    this.summaries = [...(includeBuiltIn ? levelIndex : []), ...extras].sort((a, b) => order(a) - order(b) || a.week - b.week);
  }

  async listWorlds() {
    return this.worlds;
  }

  async list() {
    return this.summaries;
  }

  async get(levelId: string) {
    const cached = this.loaded.get(levelId);
    if (cached) return cached;
    const load = loaders[`./data/${levelId}.json`];
    if (!load) return null;
    const level = prepareLevel(await load());
    this.loaded.set(levelId, level);
    return level;
  }
}
