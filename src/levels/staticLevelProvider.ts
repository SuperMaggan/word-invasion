import type { Level, WorldInfo } from '../core/types';
import type { LevelProvider } from './levelProvider';
import { prepareLevel } from '../core/game';
import worldsData from './worlds.json';

// Every JSON file in ./data is a level; drop in new files to add levels.
const modules = import.meta.glob<Level>('./data/*.json', { eager: true, import: 'default' });

export class StaticLevelProvider implements LevelProvider {
  private readonly levels: Level[];

  constructor(
    levels: Level[] = Object.values(modules),
    private readonly worlds: WorldInfo[] = worldsData,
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
