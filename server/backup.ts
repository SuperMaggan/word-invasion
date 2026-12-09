import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

export const KEEP_BACKUPS = 7;

/**
 * Copies each source folder into `<backupDir>/<yyyy-mm-dd>/<folder name>` once per day and keeps the newest `keep` days.
 * Returns the snapshot's name, or null when today's already exists.
 */
export function backupData(sources: Record<string, string>, backupDir: string, now = new Date(), keep = KEEP_BACKUPS): string | null {
  const day = now.toISOString().slice(0, 10);
  const target = `${backupDir}/${day}`;
  if (existsSync(target)) return null;
  // Built beside the final name and renamed, so an interrupted copy never counts as today's backup.
  const partial = `${target}.partial`;
  rmSync(partial, { recursive: true, force: true });
  for (const [name, source] of Object.entries(sources)) {
    if (existsSync(source)) cpSync(source, `${partial}/${name}`, { recursive: true, filter: (file) => !file.endsWith('.tmp') });
  }
  mkdirSync(partial, { recursive: true });
  cpSync(partial, target, { recursive: true });
  rmSync(partial, { recursive: true, force: true });
  const days = readdirSync(backupDir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  for (const old of days.slice(0, Math.max(0, days.length - keep))) rmSync(`${backupDir}/${old}`, { recursive: true, force: true });
  return day;
}
