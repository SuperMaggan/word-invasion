import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };
const commit = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
})();

const LEVEL_INDEX_ID = 'virtual:level-index';

/** Exposes only id/name/world/week of every level file, so the app can list levels without bundling their words. */
function levelIndexPlugin(): Plugin {
  const dir = resolve('src/levels/data');
  return {
    name: 'level-index',
    resolveId: (id) => (id === LEVEL_INDEX_ID ? `\0${LEVEL_INDEX_ID}` : undefined),
    load(id) {
      if (id !== `\0${LEVEL_INDEX_ID}`) return undefined;
      const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
      files.forEach((f) => this.addWatchFile(join(dir, f)));
      const summaries = files.map((f) => {
        const { id: levelId, name, worldId, week } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, unknown>;
        return { id: levelId, name, worldId, week };
      });
      return `export default ${JSON.stringify(summaries)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [levelIndexPlugin()],
  define: { __APP_VERSION__: JSON.stringify(commit ? `v${version} (${commit})` : `v${version}`) },
  build: { target: 'es2022' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
