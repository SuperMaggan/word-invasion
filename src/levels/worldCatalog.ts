import type { CustomWorld, WorldDraft } from '../core/customWorlds';
import { registerWorldIcon } from '../ui/worldIcons';
import type { LevelProvider } from './levelProvider';
import { BUILT_IN_LEVELS, BUILT_IN_WORLDS, StaticLevelProvider } from './staticLevelProvider';

const KEYS_STORAGE = 'word-invasion-world-keys';

/** The built-in worlds plus the player-made ones stored on the server; works offline with just the built-in ones. */
export class WorldCatalog implements LevelProvider {
  private inner: LevelProvider = new StaticLevelProvider();
  private custom: CustomWorld[] = [];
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
      this.custom = custom;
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
    const body = (await response.json().catch(() => ({}))) as Partial<CustomWorld> & { error?: string; editKey?: string };
    if (!response.ok || !body.world) throw new Error(body.error ?? 'The server rejected the world.');
    if (body.editKey) this.saveKey(body.world.id, body.editKey);
    await this.refresh();
    return body.world.id;
  }

  /** Set by the app: the admin's login while the admin is signed in, which lets them edit any world. */
  adminCredentials: () => { name: string; password: string } | null = () => null;

  private authHeaders(worldId: string): Record<string, string> {
    const admin = this.adminCredentials();
    return {
      'X-Edit-Key': this.keys()[worldId] ?? '',
      ...(admin ? { 'X-Admin-Name': encodeURIComponent(admin.name), 'X-Admin-Password': encodeURIComponent(admin.password) } : {}),
    };
  }

  /** Saves changes to a world this browser created (or any, for the admin). */
  async update(worldId: string, draft: WorldDraft): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/worlds/${worldId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...this.authHeaders(worldId) },
        body: JSON.stringify(draft),
      });
    } catch {
      throw new Error('Could not reach the server. Is it running?');
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? 'The server rejected the world.');
    }
    await this.refresh();
  }

  /** Deletes a world this browser created. */
  async remove(worldId: string): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/worlds/${worldId}`, { method: 'DELETE', headers: this.authHeaders(worldId) });
    } catch {
      throw new Error('Could not reach the server. Is it running?');
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? 'The server refused to delete the world.');
    }
    const { [worldId]: _gone, ...rest } = this.keys();
    window.localStorage.setItem(KEYS_STORAGE, JSON.stringify(rest));
    await this.refresh();
  }

  /** True for worlds this browser published, or any shared world for the admin. */
  isOwned(worldId: string): boolean {
    return worldId in this.keys() || (this.adminCredentials() !== null && this.customWorld(worldId) !== undefined);
  }

  /** The stored world with all its levels, for editing. */
  customWorld(worldId: string): CustomWorld | undefined {
    return this.custom.find((c) => c.world.id === worldId);
  }

  private keys(): Record<string, string> {
    try {
      return JSON.parse(window.localStorage.getItem(KEYS_STORAGE) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }

  private saveKey(worldId: string, key: string): void {
    window.localStorage.setItem(KEYS_STORAGE, JSON.stringify({ ...this.keys(), [worldId]: key }));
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
