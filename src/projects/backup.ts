import { z } from 'zod';
import type { ImportProjectEntry, SavedProjectEntry } from './projectRepository';
import { type Issue, validateProject } from './projectSchema';
import type { SimProject } from './projectStore';
import { isValidThumbnailDataUrl } from './thumbnail';

export const BACKUP_FORMAT = 'dycth-backup' as const;
export const BACKUP_VERSION = 1 as const;
export const BACKUP_MAX_BYTES = 25 * 1024 * 1024;
export const BACKUP_MAX_PROJECTS = 500;
export const BACKUP_REMINDER_DAYS = 30;
export const LAST_BACKUP_EXPORT_KEY = 'dycth_last_backup_export_at_v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DycthBackupFile {
  format: typeof BACKUP_FORMAT;
  backupVersion: typeof BACKUP_VERSION;
  exportedAt: string;
  projects: SimProject[];
  thumbnails: Record<string, string>;
  updatedAtById?: Record<string, number>;
}

export interface ParsedBackup {
  exportedAt: string;
  entries: ImportProjectEntry[];
}

export type BackupParseResult =
  | { ok: true; backup: ParsedBackup }
  | { ok: false; issues: Issue[] };

const thumbnailDataUrlSchema = z
  .string()
  .refine(
    (v) => isValidThumbnailDataUrl(v),
    'Miniatura inválida (esperado data URL WebP, JPEG ou PNG em base64 até 300 KB)',
  );

const backupEnvelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT, {
    error: () => `Formato de backup inválido (esperado "${BACKUP_FORMAT}")`,
  }),
  backupVersion: z.literal(BACKUP_VERSION, {
    error: () => `Versão de backup não suportada (esperado v${BACKUP_VERSION})`,
  }),
  exportedAt: z.string().min(1, 'Data de exportação ausente').max(64),
  projects: z
    .array(z.unknown())
    .max(BACKUP_MAX_PROJECTS, `Máximo de ${BACKUP_MAX_PROJECTS} projetos por backup`),
  thumbnails: z
    .record(z.string().min(1).max(64), thumbnailDataUrlSchema)
    .optional()
    .default({}),
  updatedAtById: z
    .record(z.string().min(1).max(64), z.number().int().nonnegative())
    .optional(),
});

export function buildBackupPayload(
  entries: SavedProjectEntry[],
  nowMs = Date.now(),
): DycthBackupFile {
  const thumbnails: Record<string, string> = {};
  const updatedAtById: Record<string, number> = {};
  const projects: SimProject[] = [];

  for (const entry of entries) {
    projects.push(entry.project);
    if (entry.thumbnail && isValidThumbnailDataUrl(entry.thumbnail)) {
      thumbnails[entry.project.id] = entry.thumbnail;
    }
    if (entry.updatedAt > 0) {
      updatedAtById[entry.project.id] = entry.updatedAt;
    }
  }

  return {
    format: BACKUP_FORMAT,
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date(nowMs).toISOString(),
    projects,
    thumbnails,
    updatedAtById,
  };
}

export function serializeBackup(entries: SavedProjectEntry[], nowMs = Date.now()): string {
  return JSON.stringify(buildBackupPayload(entries, nowMs), null, 2);
}

export function parseBackupFile(
  text: string,
  byteSize = new TextEncoder().encode(text).length,
): BackupParseResult {
  if (byteSize > BACKUP_MAX_BYTES) {
    const mb = (byteSize / 1024 / 1024).toFixed(1);
    return {
      ok: false,
      issues: [
        {
          path: 'arquivo',
          message: `Backup de ${mb} MB excede o limite de ${BACKUP_MAX_BYTES / 1024 / 1024} MB`,
        },
      ],
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      issues: [{ path: 'arquivo', message: `O arquivo não é um JSON válido (${detail})` }],
    };
  }

  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    typeof (raw as { backupVersion?: unknown }).backupVersion === 'number' &&
    (raw as { backupVersion: number }).backupVersion > BACKUP_VERSION
  ) {
    return {
      ok: false,
      issues: [
        {
          path: 'backupVersion',
          message: `Backup criado por uma versão mais nova do DycTh (v${(raw as { backupVersion: number }).backupVersion}). Atualize o app.`,
        },
      ],
    };
  }

  const envelope = backupEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    return {
      ok: false,
      issues: envelope.error.issues.map((iss) => ({
        path: iss.path.length ? iss.path.join('.') : 'backup',
        message: iss.message,
      })),
    };
  }

  const issues: Issue[] = [];
  const entries: ImportProjectEntry[] = [];
  const seenIds = new Set<string>();
  const { projects, thumbnails, updatedAtById, exportedAt } = envelope.data;

  projects.forEach((rawProj, index) => {
    const res = validateProject(rawProj);
    const labelHint =
      rawProj && typeof rawProj === 'object' && 'name' in rawProj && typeof (rawProj as { name?: unknown }).name === 'string'
        ? (rawProj as { name: string }).name
        : `#${index + 1}`;

    if (!res.ok) {
      for (const iss of res.issues) {
        issues.push({
          path: `Projeto ${labelHint} › ${iss.path}`,
          message: iss.message,
        });
      }
      return;
    }

    if (seenIds.has(res.project.id)) {
      issues.push({
        path: `Projeto ${labelHint} › id`,
        message: `ID de projeto duplicado no backup: "${res.project.id}"`,
      });
      return;
    }
    seenIds.add(res.project.id);

    entries.push({
      project: res.project,
      thumbnail: thumbnails[res.project.id] ?? null,
      updatedAt: updatedAtById?.[res.project.id],
    });
  });

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    backup: {
      exportedAt,
      entries,
    },
  };
}

export function readLastBackupExportAt(storage?: Storage | null): number | null {
  const s = storage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
  if (!s) return null;
  try {
    const raw = s.getItem(LAST_BACKUP_EXPORT_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function recordLastBackupExportAt(timestampMs = Date.now(), storage?: Storage | null): void {
  const s = storage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
  if (!s) return;
  try {
    s.setItem(LAST_BACKUP_EXPORT_KEY, String(Math.floor(timestampMs)));
  } catch {
    /* Ignore storage write failure in private mode */
  }
}

export function daysSinceTimestamp(timestampMs: number, nowMs = Date.now()): number {
  return Math.max(0, Math.floor((nowMs - timestampMs) / DAY_MS));
}

/**
 * Returns true when the user has saved projects and either:
 * - their last full backup export was more than 30 days ago, OR
 * - they never exported a backup and their oldest project is older than 30 days.
 */
export function shouldShowBackupReminder(
  savedProjectsCount: number,
  lastExportAtMs: number | null,
  nowMs = Date.now(),
  oldestProjectAtMs: number | null = null,
): boolean {
  if (savedProjectsCount <= 0) return false;
  const thresholdMs = BACKUP_REMINDER_DAYS * DAY_MS;
  if (lastExportAtMs !== null) {
    return nowMs - lastExportAtMs > thresholdMs;
  }
  if (oldestProjectAtMs !== null && oldestProjectAtMs > 0) {
    return nowMs - oldestProjectAtMs > thresholdMs;
  }
  return false;
}
