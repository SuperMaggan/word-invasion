import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { buildCustomWorld, sanitizeDraft, worldDraftError, type CustomWorld } from '../src/core/customWorlds';

/** Player-made worlds, kept as one JSON file each so they survive restarts. */
export class WorldStore {
  private readonly worlds: CustomWorld[] = [];

  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      try {
        this.worlds.push(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')) as CustomWorld);
      } catch {
        console.warn(`Skipping unreadable world file ${file}`);
      }
    }
  }

  list(): CustomWorld[] {
    return this.worlds;
  }

  /** Validates untrusted input and stores the world; returns an error message instead when it is not acceptable. */
  add(input: unknown): { world: CustomWorld } | { error: string } {
    const draft = sanitizeDraft(input);
    if (!draft) return { error: 'Invalid world.' };
    const problem = worldDraftError(draft);
    if (problem) return { error: problem };
    const world = buildCustomWorld(draft, randomBytes(3).toString('hex'));
    writeFileSync(`${this.dir}/${world.world.id}.json`, JSON.stringify(world, null, 2));
    this.worlds.push(world);
    return { world };
  }
}
