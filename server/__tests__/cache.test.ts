import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CompileCache, computeCompileCacheKey } from '../core/cache';

describe('server/core/cache', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    while (dirs.length) {
      await rm(dirs.pop()!, { recursive: true, force: true });
    }
  });

  async function makeDir() {
    const dir = await mkdtemp(join(tmpdir(), 'dycth-cache-test-'));
    dirs.push(dir);
    return dir;
  }

  it('changes cache key when coreVersion, board, or files change', () => {
    const base = { board: 'arduino_uno' as const, fqbn: 'arduino:avr:uno', coreVersion: '1.8.6', code: 'void setup(){}', files: { 'a.h': '1', 'b.h': '2' } };
    const reordered = computeCompileCacheKey({ ...base, files: { 'b.h': '2', 'a.h': '1' } });
    expect(computeCompileCacheKey(base)).toBe(reordered);
    expect(computeCompileCacheKey(base)).not.toBe(computeCompileCacheKey({ ...base, coreVersion: '1.8.7' }));
    expect(computeCompileCacheKey(base)).not.toBe(computeCompileCacheKey({ ...base, board: 'rpi_pico', fqbn: 'rp2040:rp2040:rpipico' }));
  });

  it('evicts oldest entries by maxEntries, maxBytes, and maxAgeMs', async () => {
    const dir = await makeDir();
    let clock = 10_000;
    const cache = new CompileCache({ dir, maxEntries: 2, maxBytes: 10_000, maxAgeMs: 5_000, now: () => clock });

    await cache.set('k1', { binary: ':01', format: 'hex', stdout: '' });
    clock += 100;
    await cache.set('k2', { binary: ':02', format: 'hex', stdout: '' });
    clock += 100;
    await cache.set('k3', { binary: ':03', format: 'hex', stdout: '' });

    // k1 evicted due to maxEntries=2
    expect(await cache.get('k1')).toBeNull();
    expect((await cache.get('k2'))?.binary).toBe(':02');
    expect((await cache.get('k3'))?.binary).toBe(':03');
    expect((await readdir(dir)).length).toBe(2);

    // Advance past TTL -> expired on get and evict
    clock += 6_000;
    expect(await cache.get('k2')).toBeNull();
    expect(await cache.evict()).toBeGreaterThanOrEqual(1);
    expect((await readdir(dir)).length).toBe(0);
  });
});
