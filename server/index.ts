import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { prepareLevel } from '../src/core/game';
import type { Level } from '../src/core/types';
import { ADMIN_NAME, DEFAULT_PORT } from '../src/net/protocol';
import { AccountStore } from './accountStore';
import { createApp } from './app';
import { backupData } from './backup';
import { RoomManager } from './rooms';
import { WorldStore } from './worldStore';

const TICK_HZ = 30;
const dataDir = fileURLToPath(new URL('../src/levels/data/', import.meta.url));
const worldsDir = process.env.WORLDS_DIR ?? fileURLToPath(new URL('./data/worlds', import.meta.url));
const accountsDir = process.env.ACCOUNTS_DIR ?? fileURLToPath(new URL('./data/accounts', import.meta.url));
const port = Number(process.env.PORT) || DEFAULT_PORT;

const levels: Level[] = readdirSync(dataDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(dataDir + f, 'utf8')) as Level)
  .map(prepareLevel);
const accounts = new AccountStore(accountsDir, ADMIN_NAME);
const store = new WorldStore(worldsDir);
for (const custom of store.list()) levels.push(...custom.levels.map(prepareLevel));
const rooms = new RoomManager(levels, Math.random, accounts);

const http = createApp({ levels, accounts, store, rooms });

setInterval(() => rooms.tick(1 / TICK_HZ), 1000 / TICK_HZ);

// Daily snapshots next to the data (on Fly, the same volume); checked hourly so a restart never skips a day.
const backupDir = process.env.BACKUP_DIR ?? `${accountsDir}/../backups`;
function backup(): void {
  try {
    const made = backupData({ accounts: accountsDir, worlds: worldsDir }, backupDir);
    if (made) console.log(`Backed up accounts and worlds to ${backupDir}/${made}`);
  } catch (error) {
    console.error('Backup failed', error);
  }
}
backup();
setInterval(backup, 3_600_000);
http.listen(port, () => console.log(`Word Invasion server listening on http://localhost:${port} (ws and /api/worlds)`));
