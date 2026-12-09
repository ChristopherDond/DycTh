import { describe, expect, it } from 'vitest';
import { GENERATED_PRESET_BINARIES } from '../generated/presetBinaries';
import { computeSourceHash, isMcuCodeDirty } from '../hash';
import { AvrUnoRunner } from '../mcu/avrRunner';
import { ESP32_PRESETS } from '../mcu/esp32Presets';
import { RP2040_PRESETS } from '../mcu/rp2040Presets';
import { FIRMWARE_PRESETS } from '../presets';

describe('preset integrity & code-vs-binary detection', () => {
  it('computeSourceHash is deterministic and order-independent for extra files', async () => {
    const h1 = await computeSourceHash('void setup(){} void loop(){}', { 'b.h': 'int b;', 'a.h': 'int a;' });
    const h2 = await computeSourceHash('void setup(){} void loop(){}', { 'a.h': 'int a;', 'b.h': 'int b;' });
    const h3 = await computeSourceHash('void setup(){} void loop(){}//edit', { 'a.h': 'int a;', 'b.h': 'int b;' });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).not.toBe(h3);
  });

  it('isMcuCodeDirty flags edited code against sourceHash or presetSource', async () => {
    const code = 'void setup(){} void loop(){}';
    const hash = await computeSourceHash(code);
    expect(isMcuCodeDirty({ code, currentCodeHash: hash, sourceHash: hash })).toBe(false);
    expect(isMcuCodeDirty({ code: `${code}\n//x`, currentCodeHash: '0'.repeat(64), sourceHash: hash })).toBe(true);
    expect(isMcuCodeDirty({ code, currentCodeHash: hash, presetSource: code })).toBe(false);
    expect(isMcuCodeDirty({ code: `${code}!`, currentCodeHash: hash, presetSource: code })).toBe(true);
    expect(isMcuCodeDirty({ code: '', currentCodeHash: null })).toBe(false);
    expect(isMcuCodeDirty({ code: 'int x;', currentCodeHash: null })).toBe(true);
  });

  it('all presets declare binarySource and AVR presets have compilable setup/loop skeletons', () => {
    for (const p of FIRMWARE_PRESETS) {
      expect(['compiled', 'handwritten']).toContain(p.binarySource);
      expect(p.inoSource).toContain('void setup()');
      expect(p.inoSource).toContain('void loop()');
    }
    for (const p of Object.values(RP2040_PRESETS)) {
      expect(p.binarySource).toBe('handwritten');
    }
    for (const p of Object.values(ESP32_PRESETS)) {
      expect(p.binarySource).toBe('handwritten');
    }
  });

  // Runs once `npm run build:presets` has generated compiled hex with arduino-cli.
  it.skipIf(!GENERATED_PRESET_BINARIES['uno-blink'])(
    'compiled uno-blink hex matches handwritten blink behavior on D13 and Serial',
    async () => {
      const preset = FIRMWARE_PRESETS.find((p) => p.id === 'uno-blink')!;
      const gen = GENERATED_PRESET_BINARIES['uno-blink']!;
      expect(gen.sourceHash).toBe(await computeSourceHash(preset.inoSource));

      const runBlink = (hex: string) => {
        const runner = new AvrUnoRunner(hex);
        const seenD13 = new Set<boolean>();
        const serial: string[] = [];
        for (let i = 0; i < 40; i++) {
          const out = runner.step(25_000, {}, [], []);
          if (out.pins.D13) seenD13.add(out.pins.D13.high);
          serial.push(...out.serialLines);
        }
        return { toggled: seenD13.has(true) && seenD13.has(false), serial };
      };

      const manual = runBlink(preset.handwrittenHex);
      const compiled = runBlink(gen.hex);
      expect(compiled.toggled).toBe(manual.toggled);
      expect(compiled.serial).toContain('ON');
      expect(compiled.serial).toContain('OFF');
    },
  );
});
