import { describe, expect, it } from 'vitest';
import {
  avrInstruction,
  AVRIOPort,
  AVRUSART,
  CPU,
  PinState,
  portBConfig,
  portCConfig,
  portDConfig,
  usart0Config,
} from 'avr8js';
import { parseIntelHex } from '../hexLoader';
import { FIRMWARE_PRESETS } from '../presets';
import { AvrUnoRunner } from '../mcu/avrRunner';
import { distanceToEchoCycles } from '../ultrasonic';

function runPresetSimulation(
  hex: string,
  distanceM: number | null,
  totalCycles: number,
  irLeft = false,
  irRight = false,
) {
  const cpu = new CPU(parseIntelHex(hex));
  const portB = new AVRIOPort(cpu, portBConfig);
  const portC = new AVRIOPort(cpu, portCConfig);
  const portD = new AVRIOPort(cpu, portDConfig);
  portC.setPin(0, irLeft);
  portC.setPin(1, irRight);
  const usart = new AVRUSART(cpu, usart0Config, 16_000_000);
  const lines: string[] = [];
  usart.onLineTransmit = (line) => lines.push(line);

  let lastTrig = false;
  let echoStart = 0;
  let echoEnd = 0;

  while (cpu.cycles < totalCycles) {
    avrInstruction(cpu);
    cpu.tick();

    const trig = portB.pinState(1) === PinState.High;
    if (lastTrig && !trig) {
      echoStart = cpu.cycles + 160;
      echoEnd = echoStart + distanceToEchoCycles(distanceM, 16_000_000);
      portB.setPin(2, false);
    }
    lastTrig = trig;

    if (echoEnd > 0) {
      if (cpu.cycles >= echoEnd) {
        portB.setPin(2, false);
        echoStart = 0;
        echoEnd = 0;
      } else if (cpu.cycles >= echoStart) {
        portB.setPin(2, true);
      }
    }
  }

  return { portB, portD, lines };
}

describe('avr8js firmware presets integration', () => {
  it('Obstacle Avoider drives forward (FWD) when path is clear (1.5m)', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'obstacle-avoider')!;
    const { portB, portD, lines } = runPresetSimulation(preset.hex, 1.5, 400_000);

    expect(lines).toContain('FWD');
    // IN1(PD2)=High, IN2(PD4)=Low, ENA(PD5)=High, ENB(PD6)=High, IN3(PD7)=High, LED13(PB5)=Low
    expect(portD.pinState(2)).toBe(PinState.High);
    expect(portD.pinState(4)).toBe(PinState.Low);
    expect(portD.pinState(5)).toBe(PinState.High);
    expect(portD.pinState(6)).toBe(PinState.High);
    expect(portD.pinState(7)).toBe(PinState.High);
    expect(portB.pinState(5)).toBe(PinState.Low);
  });

  it('Obstacle Avoider detects obstacle (OBS) and spins when distance is 0.20m', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'obstacle-avoider')!;
    const { portB, portD, lines } = runPresetSimulation(preset.hex, 0.20, 400_000);

    expect(lines).toContain('OBS');
    // IN1(PD2)=Low, IN2(PD4)=High, IN3(PD7)=High, LED13(PB5)=High
    expect(portD.pinState(2)).toBe(PinState.Low);
    expect(portD.pinState(4)).toBe(PinState.High);
    expect(portD.pinState(7)).toBe(PinState.High);
    expect(portB.pinState(5)).toBe(PinState.High);
  });

  it('Line Follower turns left (LFT) when left IR sees black line', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'line-follower')!;
    const { portB, portD, lines } = runPresetSimulation(preset.hex, null, 250_000, true, false);

    expect(lines).toContain('LFT');
    expect(portD.pinState(4)).toBe(PinState.High); // IN2 (Left Rev)
    expect(portD.pinState(7)).toBe(PinState.High); // IN3 (Right Fwd)
    expect(portB.pinState(5)).toBe(PinState.High);
  });

  it('Line Follower turns right (RGT) when right IR sees black line', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'line-follower')!;
    const { portB, portD, lines } = runPresetSimulation(preset.hex, null, 250_000, false, true);

    expect(lines).toContain('RGT');
    expect(portD.pinState(2)).toBe(PinState.High); // IN1 (Left Fwd)
    expect(portB.pinState(0)).toBe(PinState.High); // IN4 (Right Rev)
    expect(portB.pinState(5)).toBe(PinState.High);
  });

  it('AvrUnoRunner drives Servo pulse width from A0 and Buzzer tone from D2', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'uno-interactive')!;
    const runner = new AvrUnoRunner(preset.hex);

    // A0 = 4.5V (near max), D2 pressed (HIGH)
    const res1 = runner.step(
      25_000,
      {
        A0: { voltage: 4.5, high: true },
        D2: { voltage: 5.0, high: true },
      },
      [],
      [],
    );
    expect(res1.pins.D9.pulseWidthUs).toBeGreaterThan(1700);
    expect(res1.pins.D13.high).toBe(true);
    expect(res1.pins.D8.freqHz).toBeGreaterThan(250);

    // A0 = 0.2V (near min), D2 released (LOW) - step twice to finish any in-flight tone loop
    runner.step(
      25_000,
      {
        A0: { voltage: 0.2, high: false },
        D2: { voltage: 0, high: false },
      },
      [],
      [],
    );
    const res2 = runner.step(
      25_000,
      {
        A0: { voltage: 0.2, high: false },
        D2: { voltage: 0, high: false },
      },
      [],
      [],
    );
    expect(res2.pins.D9.pulseWidthUs).toBeGreaterThan(450);
    expect(res2.pins.D9.pulseWidthUs).toBeLessThan(1000);
    expect(res2.pins.D13.high).toBe(false);
    expect(res2.pins.D8.freqHz).toBe(0);
  });

  it('AvrUnoRunner emits Serial ON/OFF for uno-blink and FWD for obstacle-avoider', () => {
    const blinkPreset = FIRMWARE_PRESETS.find((p) => p.id === 'uno-blink')!;
    const blinkRunner = new AvrUnoRunner(blinkPreset.hex);
    const blinkLines: string[] = [];
    for (let i = 0; i < 20; i++) {
      blinkLines.push(...blinkRunner.step(20_000, {}, [], []).serialLines);
    }
    expect(blinkLines).toContain('ON');
    expect(blinkLines).toContain('OFF');

    const obsPreset = FIRMWARE_PRESETS.find((p) => p.id === 'obstacle-avoider')!;
    const obsRunner = new AvrUnoRunner(obsPreset.hex);
    const obsRes = obsRunner.step(
      25_000,
      {},
      [{ sensorId: 'sonar', trigPin: 'D9', echoPin: 'D10', distanceM: 1.5 }],
      [],
    );
    expect(obsRes.serialLines).toContain('FWD');
  });
});
