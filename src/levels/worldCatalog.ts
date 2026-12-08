import type { CustomWorld, WorldDraft } from '../core/customWorlds';
import { registerWorldIcon } from '../ui/worldIcons';
import type { LevelProvider } from './levelProvider';
import { BUILT_IN_LEVELS, BUILT_IN_WORLDS, StaticLevelProvider } from './staticLevelProvider';

/** The built-in worlds plus the player-made ones stored on the server; works offline with just the built-in ones. */
export class WorldCatalog implements LevelProvider {
  private inner: LevelProvider = new StaticLevelProvider();
  private ready: Promise<void>;

  constructor(private readonly baseUrl: string) {
    this.ready = this.load();
  }

  /** Fetches the shared worlds again, e.g. to pick up ones other players have published. */
  refresh(): Promise<void> {
    this.ready = this.load();
    return this.ready;
  }

  private async load(): Promise<void> {
    try {
      const response = await fetch(`${this.baseUrl}/api/worlds`, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) return;
      const custom = (await response.json()) as CustomWorld[];
      for (const { world } of custom) if (world.icon) registerWorldIcon(world.id, world.icon);
      this.inner = new StaticLevelProvider([...BUILT_IN_LEVELS, ...custom.flatMap((c) => c.levels)], [...BUILT_IN_WORLDS, ...custom.map((c) => c.world)]);
    } catch {
      // Offline or no server: keep what we have.
    }
  }

  /** Publishes a world for everyone; resolves to the new world id, or throws with a message to show the player. */
  async publish(draft: WorldDraft): Promise<string> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/worlds`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
    } catch {
      throw new Error('Could not reach the server. Is it running?');
    }
    const body = (await response.json().catch(() => ({}))) as Partial<CustomWorld> & { error?: string };
    if (!response.ok || !body.world) throw new Error(body.error ?? 'The server rejected the world.');
    await this.refresh();
    return body.world.id;
  }

  async listWorlds() {
    await this.ready;
    return this.inner.listWorlds();
  }

  async list() {
    await this.ready;
    return this.inner.list();
  }

  async get(levelId: string) {
    await this.ready;
    return this.inner.get(levelId);
  }
}
