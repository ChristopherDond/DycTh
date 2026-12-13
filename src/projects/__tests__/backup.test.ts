import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_REMINDER_DAYS,
  BACKUP_VERSION,
  buildBackupPayload,
  daysSinceTimestamp,
  parseBackupFile,
  readLastBackupExportAt,
  recordLastBackupExportAt,
  serializeBackup,
  shouldShowBackupReminder,
} from '../backup';
import { createLocalStorageBackend, createProjectRepository, type SavedProjectEntry } from '../projectRepository';
import { ADVANCED_PROJECTS, STARTER_PROJECTS } from '../projectStore';

const SAMPLE_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const SAMPLE_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => { map.delete(k); },
    setItem: (k, v) => { map.set(k, v); },
  };
}

describe('backup export & import', () => {
  it('round-trips projects, thumbnails, and edit timestamps cleanly', async () => {
    const now = 1_750_000_000_000;
    const entries: SavedProjectEntry[] = [
      {
        project: { ...structuredClone(STARTER_PROJECTS[0]), id: 'p-one', name: 'Projeto Um' },
        updatedAt: now - 5_000,
        thumbnail: SAMPLE_WEBP,
      },
      {
        project: { ...structuredClone(ADVANCED_PROJECTS[0]), id: 'p-two', name: 'Projeto Dois' },
        updatedAt: now - 10_000,
        thumbnail: SAMPLE_JPEG,
      },
    ];

    const json = serializeBackup(entries, now);
    const parsed = parseBackupFile(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.backup.entries).toHaveLength(2);
    expect(parsed.backup.entries[0].project.id).toBe('p-one');
    expect(parsed.backup.entries[0].thumbnail).toBe(SAMPLE_WEBP);
    expect(parsed.backup.entries[0].updatedAt).toBe(now - 5_000);
    expect(parsed.backup.entries[1].project.id).toBe('p-two');
    expect(parsed.backup.entries[1].thumbnail).toBe(SAMPLE_JPEG);

    // Import into a fresh repository and confirm full restoration
    const storage = createMemoryStorage();
    const repo = createProjectRepository(createLocalStorageBackend(storage));
    const restored = await repo.importEntries(parsed.backup.entries);
    expect(restored.map((r) => r.project.id)).toEqual(['p-one', 'p-two']);
    expect(restored[0].thumbnail).toBe(SAMPLE_WEBP);
    expect(restored[1].thumbnail).toBe(SAMPLE_JPEG);
  });

  it('rejects invalid JSON, wrong format, future backupVersion, or invalid thumbnails', () => {
    const badJson = parseBackupFile('{ not valid');
    expect(badJson.ok).toBe(false);

    const wrongFormat = parseBackupFile(JSON.stringify({ format: 'other', backupVersion: 1, exportedAt: '2026-01-01', projects: [] }));
    expect(wrongFormat.ok).toBe(false);

    const futureVersion = parseBackupFile(JSON.stringify({ format: BACKUP_FORMAT, backupVersion: 99, exportedAt: '2026-01-01', projects: [] }));
    expect(futureVersion.ok).toBe(false);
    if (!futureVersion.ok) {
      expect(futureVersion.issues[0].message).toMatch(/versão mais nova/i);
    }

    // Disallow SVG or script payloads in thumbnails
    const svgThumb = parseBackupFile(
      JSON.stringify({
        format: BACKUP_FORMAT,
        backupVersion: BACKUP_VERSION,
        exportedAt: '2026-01-01T00:00:00.000Z',
        projects: [],
        thumbnails: { p1: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
      }),
    );
    expect(svgThumb.ok).toBe(false);
  });

  it('reports every Zod issue and rejects the entire backup when any project is invalid (never partial)', () => {
    const validProj = { ...structuredClone(STARTER_PROJECTS[0]), id: 'ok-1', name: 'Válido' };
    const brokenProj = {
      schemaVersion: 2,
      id: 'bad-1',
      name: 'Quebrado',
      description: 'Inválido',
      viewMode: 'workbench',
      components: [{ id: 'c1', type: 'nao_existe', label: 'X', position: [0, 0, 0], rotationY: 0 }],
      wires: [],
    };
    const payload = {
      format: BACKUP_FORMAT,
      backupVersion: BACKUP_VERSION,
      exportedAt: '2026-12-13T00:00:00.000Z',
      projects: [validProj, brokenProj],
      thumbnails: { 'ok-1': SAMPLE_WEBP },
    };

    const parsed = parseBackupFile(JSON.stringify(payload));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.length).toBeGreaterThan(0);
    expect(parsed.issues.some((i) => i.path.includes('Quebrado'))).toBe(true);
  });

  it('rejects backups containing duplicate project IDs', () => {
    const dup = { ...structuredClone(STARTER_PROJECTS[0]), id: 'same-id' };
    const payload = buildBackupPayload([
      { project: dup, updatedAt: 100, thumbnail: null },
      { project: dup, updatedAt: 200, thumbnail: null },
    ]);
    const parsed = parseBackupFile(JSON.stringify(payload));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues.some((i) => i.message.includes('duplicado'))).toBe(true);
    }
  });
});

describe('30-day backup reminder', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('does not show reminder when there are no saved projects', () => {
    const now = 1_750_000_000_000;
    expect(shouldShowBackupReminder(0, now - 60 * DAY, now)).toBe(false);
    expect(shouldShowBackupReminder(0, null, now, now - 60 * DAY)).toBe(false);
  });

  it('shows reminder only when last export (or oldest project if never exported) exceeds 30 days', () => {
    const now = 1_750_000_000_000;
    expect(shouldShowBackupReminder(2, now - (BACKUP_REMINDER_DAYS - 1) * DAY, now)).toBe(false);
    expect(shouldShowBackupReminder(2, now - BACKUP_REMINDER_DAYS * DAY, now)).toBe(false);
    expect(shouldShowBackupReminder(2, now - (BACKUP_REMINDER_DAYS + 1) * DAY, now)).toBe(true);

    expect(shouldShowBackupReminder(1, null, now, now - 5 * DAY)).toBe(false);
    expect(shouldShowBackupReminder(1, null, now, now - 35 * DAY)).toBe(true);
    expect(daysSinceTimestamp(now - 31 * DAY, now)).toBe(31);
  });

  it('persists and reads last backup export timestamp from storage', () => {
    const storage = createMemoryStorage();
    expect(readLastBackupExportAt(storage)).toBeNull();
    recordLastBackupExportAt(1_750_000_000_123, storage);
    expect(readLastBackupExportAt(storage)).toBe(1_750_000_000_123);
  });
});
