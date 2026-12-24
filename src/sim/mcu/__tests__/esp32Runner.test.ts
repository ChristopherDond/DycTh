import { describe, expect, it } from 'vitest';
import { ESP32_PRESETS } from '../esp32Presets';
import { Esp32WasmRunner } from '../esp32Runner';

describe('Esp32WasmRunner (real @hdevlop/esp32-wasm)', () => {
  it('executes Blink WASM, toggles G2/G4, and outputs Serial lines', () => {
    const runner = new Esp32WasmRunner(ESP32_PRESETS.blink.wasmBase64);
    const serial: string[] = [];
    let sawHigh = false;
    let sawLow = false;

    for (let f = 0; f < 30; f++) {
      const res = runner.step(20_000, {}, [], []);
      serial.push(...res.serialLines);
      if (res.pins.G2.high && res.pins.G4.high) sawHigh = true;
      if (!res.pins.G2.high && !res.pins.G4.high) sawLow = true;
    }

    expect(sawHigh).toBe(true);
    expect(sawLow).toBe(true);
    expect(serial).toContain('ESP32 ON');
    expect(serial).toContain('ESP32 OFF');
  });

  it('reads G34 ADC voltage, sets G4 PWM duty, and activates G25 buzzer tone above 50%', () => {
    const runner = new Esp32WasmRunner(ESP32_PRESETS.dimmerAlert.wasmBase64);

    // Low potentiometer (~0.5V) -> low duty, buzzer off
    const resLow = runner.step(40_000, { G34: { voltage: 0.5, high: false } }, [], []);
    expect(resLow.pins.G2.high).toBe(false);
    expect(resLow.pins.G4.duty).toBeLessThan(0.3);
    expect(resLow.pins.G25.freqHz).toBe(0);

    // High potentiometer (~2.8V) -> high duty, G2 high, G25 tone 880 Hz
    const resHigh = runner.step(40_000, { G34: { voltage: 2.8, high: true } }, [], []);
    expect(resHigh.pins.G2.high).toBe(true);
    expect(resHigh.pins.G4.duty).toBeGreaterThan(0.7);
    expect(resHigh.pins.G25.freqHz).toBe(880);
  });

  it('maps UART0 serialOutput to G1 on esp32_devkit and emits one-time HC-SR04 diagnostic', () => {
    const runner = new Esp32WasmRunner(ESP32_PRESETS.blink.wasmBase64, 'esp32_devkit');
    const txPins = new Set<string>();
    runner.attachUartTxCallback((txPin) => txPins.add(txPin));

    const first = runner.step(
      20_000,
      {},
      [{ sensorId: 'us1', trigPin: 'G5', echoPin: 'G18', distanceM: 0.25 }],
      [],
    );
    expect(first.diagnostics.some((d) => d.includes('HC-SR04'))).toBe(true);
    expect(txPins.has('G1')).toBe(true);

    // Diagnostic must only be emitted once per runner instance
    const second = runner.step(
      20_000,
      {},
      [{ sensorId: 'us1', trigPin: 'G5', echoPin: 'G18', distanceM: 0.25 }],
      [],
    );
    expect(second.diagnostics.some((d) => d.includes('HC-SR04'))).toBe(false);
  });

  it('guards ESP32-S3 pins above G39 and emits one-time diagnostic', () => {
    const runner = new Esp32WasmRunner(ESP32_PRESETS.blink.wasmBase64, 'esp32_s3');
    const first = runner.step(10_000, {}, [], []);
    expect(first.pins.G43.outputActive).toBe(false);
    expect(first.pins.G44.outputActive).toBe(false);
    expect(first.pins.G48.outputActive).toBe(false);
    expect(first.diagnostics.some((d) => d.includes('G39'))).toBe(true);

    const second = runner.step(10_000, {}, [], []);
    expect(second.diagnostics.some((d) => d.includes('G39'))).toBe(false);
  });
});
