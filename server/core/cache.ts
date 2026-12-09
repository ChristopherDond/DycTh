import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CompileBoard, CompileFormat } from './types.js';

export interface CacheEntry {
  binary: string;
  format: CompileFormat;
  stdout: string;
  createdAt: number;
}

export interface CompileCacheOptions {
  dir: string;
  maxEntries?: number;
  maxBytes?: number;
  maxAgeMs?: number;
  now?: () => number;
}

export function computeCompileCacheKey(params: {
  board: CompileBoard;
  fqbn: string;
  coreVersion: string;
  code: string;
  files: Record<string, string>;
}): string {
  const hash = createHash('sha256');
  hash.update(`board:${params.board}\0fqbn:${params.fqbn}\0core:${params.coreVersion}\0`);
  hash.update(`__main__\0${params.code}\0`);
  for (const name of Object.keys(params.files).sort()) {
    hash.update(`${name}\0${params.files[name]}\0`);
  }
  return hash.digest('hex');
}

export class CompileCache {
  private readonly dir: string;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly maxAgeMs: number;
  private readonly now: () => number;

  constructor(opts: CompileCacheOptions) {
    this.dir = opts.dir;
    this.maxEntries = opts.maxEntries ?? 100;
    this.maxBytes = opts.maxBytes ?? 64 * 1024 * 1024;
    this.maxAgeMs = opts.maxAgeMs ?? 24 * 60 * 60 * 1000;
    this.now = opts.now ?? (() => Date.now());
  }

  private filePath(key: string): string {
    return join(this.dir, `${key}.json`);
  }

  async get(key: string): Promise<CacheEntry | null> {
    try {
      const raw = await readFile(this.filePath(key), 'utf8');
      const entry = JSON.parse(raw) as CacheEntry;
      if (this.now() - entry.createdAt > this.maxAgeMs) {
        await rm(this.filePath(key), { force: true }).catch(() => {});
        return null;
      }
      return entry;
    } catch {
      return null;
    }
  }

  async set(key: string, entry: Omit<CacheEntry, 'createdAt'>): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const full: CacheEntry = { ...entry, createdAt: this.now() };
    await writeFile(this.filePath(key), JSON.stringify(full), 'utf8');
    await this.evict();
  }

  async evict(): Promise<number> {
    let names: string[];
    try {
      names = (await readdir(this.dir)).filter((n) => n.endsWith('.json'));
    } catch {
      return 0;
    }

    const metas: Array<{ file: string; size: number; createdAt: number }> = [];
    const cutoff = this.now() - this.maxAgeMs;
    let removed = 0;

    for (const name of names) {
      const file = join(this.dir, name);
      try {
        const [st, raw] = await Promise.all([stat(file), readFile(file, 'utf8')]);
        const parsed = JSON.parse(raw) as Partial<CacheEntry>;
        const createdAt = typeof parsed.createdAt === 'number' ? parsed.createdAt : st.mtimeMs;
        if (createdAt < cutoff) {
          await rm(file, { force: true });
          removed++;
        } else {
          metas.push({ file, size: st.size, createdAt });
        }
      } catch {
        await rm(file, { force: true }).catch(() => {});
        removed++;
      }
    }

    metas.sort((a, b) => a.createdAt - b.createdAt);
    let totalBytes = metas.reduce((acc, m) => acc + m.size, 0);

    while (metas.length > this.maxEntries || totalBytes > this.maxBytes) {
      const oldest = metas.shift();
      if (!oldest) break;
      await rm(oldest.file, { force: true }).catch(() => {});
      totalBytes -= oldest.size;
      removed++;
    }

    return removed;
  }
}
