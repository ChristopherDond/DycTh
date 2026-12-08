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
});
