import type { Level, WorldInfo } from '../core/types';
import type { LevelProvider } from './levelProvider';
import { prepareLevel } from '../core/game';
import worldsData from './worlds.json';

// Every JSON file in ./data is a level; drop in new files to add levels.
const modules = import.meta.glob<Level>('./data/*.json', { eager: true, import: 'default' });
export const BUILT_IN_LEVELS: Level[] = Object.values(modules);
export const BUILT_IN_WORLDS: WorldInfo[] = worldsData;

export class StaticLevelProvider implements LevelProvider {
  private readonly levels: Level[];

  constructor(
    levels: Level[] = BUILT_IN_LEVELS,
    private readonly worlds: WorldInfo[] = BUILT_IN_WORLDS,
  ) {
    const order = (l: Level) => this.worlds.findIndex((w) => w.id === l.worldId);
    this.levels = levels.map(prepareLevel).sort((a, b) => order(a) - order(b) || a.week - b.week);
  }

  async listWorlds() {
    return this.worlds;
  }

  async list() {
    return this.levels.map(({ id, name, worldId, week }) => ({ id, name, worldId, week }));
  }

  async get(levelId: string) {
    return this.levels.find((l) => l.id === levelId) ?? null;
  }
}
