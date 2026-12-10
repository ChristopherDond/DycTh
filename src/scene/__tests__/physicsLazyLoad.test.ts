import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import viteConfig from '../../../vite.config';
import { shouldLoadPhysics } from '../arenaConfig';

describe('Fase 5 loading performance & Rapier lazy-loading', () => {
  it('enables physics only in arena mode or when experimental workbench physics is active', () => {
    expect(shouldLoadPhysics('workbench', false)).toBe(false);
    expect(shouldLoadPhysics('workbench', true)).toBe(true);
    expect(shouldLoadPhysics('obstacles', false)).toBe(true);
    expect(shouldLoadPhysics('line-track', false)).toBe(true);
  });

  it('keeps @dimforge/rapier3d-compat dynamically imported and out of initial entry modules', () => {
    const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

    for (const file of ['src/App.tsx', 'src/projects/projectStore.ts', 'src/scene/arenaConfig.ts', 'src/scene/SceneCanvas.tsx']) {
      const content = readSrc(file);
      expect(content).not.toMatch(/^\s*import\s+(?!type\b).*@dimforge\/rapier3d-compat/m);
      expect(content).not.toMatch(/^\s*import\s+(?!type\b).*PhysicsWorld/m);
    }

    const physicsWorld = readSrc('src/scene/PhysicsWorld.tsx');
    expect(physicsWorld).not.toMatch(/^\s*import\s+(?!type\b).*@dimforge\/rapier3d-compat/m);
    expect(physicsWorld).toContain("import('@dimforge/rapier3d-compat')");
  });

  it('keeps worker-only MCU packages (avr8js, rp2040js, esp32-wasm) out of manualChunks and omits chunkSizeWarningLimit', () => {
    const build = viteConfig.build;
    expect(build?.chunkSizeWarningLimit).toBeUndefined();
    const manualChunks = build?.rollupOptions?.output && !Array.isArray(build.rollupOptions.output)
      ? build.rollupOptions.output.manualChunks
      : undefined;
    const chunkStr = JSON.stringify(manualChunks ?? {});
    expect(chunkStr).not.toContain('avr8js');
    expect(chunkStr).not.toContain('rp2040js');
    expect(chunkStr).not.toContain('@hdevlop/esp32-wasm');
  });
});
