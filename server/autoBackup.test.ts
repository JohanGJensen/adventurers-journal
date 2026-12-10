import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { autoBackupName, backupsToPrune, writeAutoBackup } from './autoBackup';
import { openDb } from './db';
import { seedIfEmpty } from './seed';
import { openSqlite } from './sqlite';

const day = (d: number, h = 12) => autoBackupName(new Date(2026, 11, d, h, 0, 0));

describe('auto backups', () => {
  test('names use local time and sort oldest first', () => {
    expect(autoBackupName(new Date(2026, 0, 2, 3, 4, 5))).toBe('dnd-auto-2026-01-02_03-04-05.sqlite');
    expect([day(10), day(9, 23), day(1)].sort()).toEqual([day(1), day(9, 23), day(10)]);
  });

  test('keeps the newest ten and prunes the rest, oldest first', () => {
    const files = Array.from({ length: 13 }, (_, i) => day(i + 1)).reverse();
    expect(backupsToPrune(files)).toEqual([day(1), day(2), day(3)]);
    expect(backupsToPrune(files.slice(0, 10))).toEqual([]);
    expect(backupsToPrune([day(1), day(2), day(3)], 1)).toEqual([day(1), day(2)]);
  });

  test('never touches files it did not name', () => {
    const files = [day(1), day(2), 'dnd-2026-12-01-10-00-00.sqlite', 'notes.txt', 'dnd-auto-garbage.sqlite', day(3)];
    expect(backupsToPrune(files, 1)).toEqual([day(1), day(2)]);
    expect(backupsToPrune(files, 0)).toEqual([day(1), day(2), day(3)]);
  });

  test('a second launch in the same second sorts after the first', () => {
    const at = new Date(2026, 11, 5, 12, 0, 0);
    expect(backupsToPrune([autoBackupName(at, 2), autoBackupName(at), day(4)], 2)).toEqual([day(4)]);
    expect(backupsToPrune([autoBackupName(at, 2), autoBackupName(at)], 1)).toEqual([autoBackupName(at)]);
    expect(backupsToPrune([autoBackupName(at, 10), autoBackupName(at, 9)], 1)).toEqual([autoBackupName(at, 9)]);
  });

  test('writes an openable backup into the folder and rotates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aj-auto-'));
    try {
      const db = openDb(':memory:');
      seedIfEmpty(db);
      for (let i = 1; i <= 3; i++) writeFileSync(join(dir, day(i)), '');
      writeFileSync(join(dir, 'keep-me.sqlite'), '');
      const at = new Date(2026, 11, 20, 8, 0, 0);
      const out = writeAutoBackup(db, dir, at, 2);
      expect(readdirSync(dir).sort()).toEqual([day(3), autoBackupName(at), 'keep-me.sqlite'].sort());
      const copy = openSqlite(out, { readonly: true });
      expect(copy.query('SELECT name FROM characters').all()).toEqual([{ name: 'Faelan Mosswalker' }]);
      copy.close();
      // Same second again: a second file, not an overwrite.
      const again = writeAutoBackup(db, dir, at, 2);
      expect(again).toBe(join(dir, autoBackupName(at, 2)));
      expect(readdirSync(dir).sort()).toEqual([autoBackupName(at), autoBackupName(at, 2), 'keep-me.sqlite'].sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('creates the folder when missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aj-auto-'));
    try {
      expect(existsSync(writeAutoBackup(openDb(':memory:'), join(dir, 'auto-backups')))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
