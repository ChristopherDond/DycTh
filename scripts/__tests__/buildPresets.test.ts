import { describe, expect, it } from 'vitest';
import { buildPresetBinaries, formatGeneratedModule } from '../build-presets';

describe('scripts/build-presets', () => {
  it('compiles presets with injected compiler and produces deterministic idempotent output', async () => {
    const mockCompiler = async (src: string, fqbn: string) => `:00000001FF // ${fqbn}:${src.length}`;
    const presets = [
      { id: 'b-preset', inoSource: 'void setup(){} void loop(){}' },
      { id: 'a-preset', inoSource: 'void setup(){pinMode(13,OUTPUT);} void loop(){}' },
    ];

    const run1 = formatGeneratedModule(await buildPresetBinaries(presets, mockCompiler));
    const run2 = formatGeneratedModule(await buildPresetBinaries([...presets].reverse(), mockCompiler));

    expect(run1).toBe(run2);
    expect(run1.indexOf('"a-preset"')).toBeLessThan(run1.indexOf('"b-preset"'));
    expect(run1).toContain('"sourceHash"');
    expect(run1).toContain(':00000001FF');
  });
});
