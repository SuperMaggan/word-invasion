import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { buildCustomWorld, sanitizeDraft, worldDraftError, type CustomWorld } from '../src/core/customWorlds';

/** A world as kept on disk; the edit key proves who created it and is never sent to other players. */
type StoredWorld = CustomWorld & { editKey?: string };

/** Player-made worlds, kept as one JSON file each so they survive restarts. */
export class WorldStore {
  private readonly worlds: StoredWorld[] = [];

  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      try {
        this.worlds.push(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')) as StoredWorld);
      } catch {
        console.warn(`Skipping unreadable world file ${file}`);
      }
    }
  }

  list(): CustomWorld[] {
    return this.worlds.map(({ editKey: _key, ...world }) => world);
  }

  /** Validates untrusted input and stores the world; returns an error message instead when it is not acceptable. */
  add(input: unknown): { world: CustomWorld; editKey: string } | { error: string } {
    const draft = sanitizeDraft(input);
    if (!draft) return { error: 'Invalid world.' };
    const problem = worldDraftError(draft);
    if (problem) return { error: problem };
    const editKey = randomBytes(16).toString('hex');
    const world = { ...buildCustomWorld(draft, randomBytes(3).toString('hex')), editKey };
    this.save(world);
    this.worlds.push(world);
    return { world: this.list().find((w) => w.world.id === world.world.id)!, editKey };
  }

  /** Replaces a world's content when `editKey` is the one issued at creation, or when the admin asks. */
  update(id: string, editKey: unknown, input: unknown, admin = false): { world: CustomWorld } | { error: string; status: number } {
    const index = this.worlds.findIndex((w) => w.world.id === id);
    const existing = this.worlds[index];
    if (!existing) return { error: 'World not found.', status: 404 };
    if (!admin && (!existing.editKey || editKey !== existing.editKey)) return { error: 'You can only edit worlds you created.', status: 403 };
    const draft = sanitizeDraft(input);
    if (!draft) return { error: 'Invalid world.', status: 400 };
    const problem = worldDraftError(draft);
    if (problem) return { error: problem, status: 400 };
    const world = { ...buildCustomWorld(draft, '', id), ...(existing.editKey ? { editKey: existing.editKey } : {}) };
    this.save(world);
    this.worlds[index] = world;
    return { world: this.list()[index]! };
  }

  /** Deletes a world when `editKey` is the one issued at creation, or when the admin asks. */
  remove(id: string, editKey: unknown, admin = false): { ok: true } | { error: string; status: number } {
    const index = this.worlds.findIndex((w) => w.world.id === id);
    const existing = this.worlds[index];
    if (!existing) return { error: 'World not found.', status: 404 };
    if (!admin && (!existing.editKey || editKey !== existing.editKey)) return { error: 'You can only delete worlds you created.', status: 403 };
    rmSync(`${this.dir}/${id}.json`, { force: true });
    this.worlds.splice(index, 1);
    return { ok: true };
  }

  private save(world: StoredWorld): void {
    const target = `${this.dir}/${world.world.id}.json`;
    const temp = `${target}.tmp`;
    writeFileSync(temp, JSON.stringify(world, null, 2));
    renameSync(temp, target);
  }
}
