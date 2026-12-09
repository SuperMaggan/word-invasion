import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupData } from './backup';

describe('backupData', () => {
  it('snapshots once a day and keeps only the newest days', () => {
    const root = mkdtempSync(join(tmpdir(), 'backup-'));
    const accounts = join(root, 'accounts');
    mkdirSync(accounts);
    writeFileSync(join(accounts, 'a.json'), '{"name":"Ann"}');
    writeFileSync(join(accounts, 'a.json.tmp'), 'half');
    const backups = join(root, 'backups');
    const sources = { accounts, worlds: join(root, 'missing') };

    expect(backupData(sources, backups, new Date('2026-01-01T10:00:00Z'), 2)).toBe('2026-01-01');
    expect(backupData(sources, backups, new Date('2026-01-01T20:00:00Z'), 2)).toBeNull();
    expect(readFileSync(join(backups, '2026-01-01', 'accounts', 'a.json'), 'utf8')).toBe('{"name":"Ann"}');
    expect(readdirSync(join(backups, '2026-01-01', 'accounts'))).toEqual(['a.json']);

    backupData(sources, backups, new Date('2026-01-02T10:00:00Z'), 2);
    backupData(sources, backups, new Date('2026-01-03T10:00:00Z'), 2);
    expect(readdirSync(backups)).toEqual(['2026-01-02', '2026-01-03']);
  });
});
