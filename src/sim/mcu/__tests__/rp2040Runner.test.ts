import { describe, expect, it } from 'vitest';
import { RP2040_PRESETS } from '../rp2040Presets';
import { Rp2040PicoRunner } from '../rp2040Runner';

describe('Rp2040PicoRunner (real ARM Cortex-M0+ via rp2040js)', () => {
  it('executes Blink Thumb binary, toggles GP15/GP25, and outputs UART0 lines', () => {
    const runner = new Rp2040PicoRunner(RP2040_PRESETS.blink.binBase64, 'bin');
    const seenSerial: string[] = [];
    let sawHigh = false;
    let sawLow = false;

    for (let f = 0; f < 8; f++) {
      const res = runner.step(16_667, {}, [], []);
      seenSerial.push(...res.serialLines);
      if (res.pins.GP15.high && res.pins.GP25.high) sawHigh = true;
      if (!res.pins.GP15.high && !res.pins.GP25.high) sawLow = true;
    }

    expect(sawHigh).toBe(true);
    expect(sawLow).toBe(true);
    expect(seenSerial).toContain('ON');
    expect(seenSerial).toContain('OFF');
  });

  it('reads external GP14 button input and drives GP15/GP25 accordingly', () => {
    const runner = new Rp2040PicoRunner(RP2040_PRESETS.buttonLed.binBase64, 'bin');

    const resReleased = runner.step(16_667, { GP14: { voltage: 0, high: false } }, [], []);
    expect(resReleased.pins.GP15.high).toBe(false);

    const resPressed = runner.step(16_667, { GP14: { voltage: 3.3, high: true } }, [], []);
    expect(resPressed.pins.GP15.high).toBe(true);
    expect(resPressed.pins.GP25.high).toBe(true);
    expect(resPressed.serialLines).toContain('BTN');
  });

  it('advances clock across WFI without hanging and boots UF2 with stage2 bootromB1', () => {
    // Minimal Thumb-2 / Thumb-1 image placed at 0x10000100 with stage2 NOP+branch stub at 0x10000000
    // At 0x10000000 (boot2): LDR r0, [pc, #4] (=0x10000105); BX r0 -> jumps to vector handler
    // At 0x10000100: SP=0x20042000, Reset=0x10000109 -> WFI; B .-2 (must advance clock cleanly without hanging!)
    const flash = new Uint8Array(512);
    const dv = new DataView(flash.buffer);
    // 0x000: 0x4801 (LDR r0, [pc, #4] -> pc=0+4=4, word at offset 8), 0x4700 (BX r0), 0x46c0, 0x46c0, 0x10000109
    dv.setUint16(0x000, 0x4801, true);
    dv.setUint16(0x002, 0x4700, true);
    dv.setUint16(0x004, 0x46c0, true);
    dv.setUint16(0x006, 0x46c0, true);
    dv.setUint32(0x008, 0x10000109, true);
    // 0x100: vector table (SP & 0x20000000 !== 0 triggers hasStage2 -> bootromB1 + PC=0x10000000)
    dv.setUint32(0x100, 0x20042000, true);
    dv.setUint32(0x104, 0x10000109, true);
    // 0x108: WFI (0xbf30), B .-2 (0xe7fd)
    dv.setUint16(0x108, 0xbf30, true);
    dv.setUint16(0x10a, 0xe7fd, true);

    // Wrap into a 512-byte UF2 block for targetAddr 0x10000000
    const uf2 = new Uint8Array(512);
    const udv = new DataView(uf2.buffer);
    udv.setUint32(0, 0x0a324655, true);
    udv.setUint32(4, 0x9e5d5157, true);
    udv.setUint32(12, 0x10000000, true);
    udv.setUint32(16, 272, true);
    uf2.set(flash.subarray(0, 272), 32);

    let bin = '';
    for (let i = 0; i < uf2.length; i++) bin += String.fromCharCode(uf2[i]);
    const runner = new Rp2040PicoRunner(btoa(bin), 'uf2');

    const t0 = performance.now();
    const res = runner.step(50_000, {}, [], []);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(res.pins.GP25.outputActive).toBe(false);
  });
});
