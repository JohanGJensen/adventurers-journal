// Rolling backups the desktop app writes on every launch, so a bad edit or a broken DB is never more
// than one launch away from a copy. Only files named here are ever pruned.
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { backup } from './backup';
import type { Db } from './sqlite';

export const AUTO_BACKUP_KEEP = 10;

const PATTERN = /^(dnd-auto-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})(?:-(\d+))?\.sqlite$/;
/** Sort key: the timestamp, then the same-second counter as a number ("-2" must sort after the plain name). */
const order = (f: string) => {
  const m = PATTERN.exec(f)!;
  return `${m[1]}#${(m[2] ?? '1').padStart(6, '0')}`;
};
const pad = (n: number) => String(n).padStart(2, '0');

/** "dnd-auto-2026-12-10_19-04-33.sqlite", in local time; names sort oldest to newest. */
export function autoBackupName(at: Date, n = 1): string {
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}-${pad(at.getMinutes())}-${pad(at.getSeconds())}`;
  return `dnd-auto-${day}_${time}${n > 1 ? `-${n}` : ''}.sqlite`;
}

/** Of the files in the auto-backup folder, the ones to delete so only the newest `keep` auto backups remain. */
export function backupsToPrune(files: string[], keep = AUTO_BACKUP_KEEP): string[] {
  const ours = files.filter((f) => PATTERN.test(f)).sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  return ours.slice(0, Math.max(0, ours.length - keep));
}

/** Writes this launch's backup into `dir` (created if missing), then prunes old ones. Returns the new file's path. */
export function writeAutoBackup(db: Db, dir: string, at = new Date(), keep = AUTO_BACKUP_KEEP): string {
  mkdirSync(dir, { recursive: true });
  const existing = new Set(readdirSync(dir));
  // Two launches in the same second: keep both rather than overwrite.
  let n = 1;
  while (existing.has(autoBackupName(at, n))) n++;
  const name = autoBackupName(at, n);
  const out = join(dir, name);
  // Write under a temporary name and rename when complete, so a backup cut short (disk full, a kill) never
  // looks like a restorable one or counts towards the ten kept.
  const partial = `${out}.partial`;
  for (const f of existing) if (f.startsWith('dnd-auto-') && f.endsWith('.partial')) rmSync(join(dir, f), { force: true });
  backup(db, partial);
  renameSync(partial, out);
  for (const old of backupsToPrune([...existing, name], keep)) rmSync(join(dir, old), { force: true });
  return out;
}
