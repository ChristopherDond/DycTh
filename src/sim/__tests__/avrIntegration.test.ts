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
import { I2cControllerBridge } from '../i2c/i2cBus';
import { Ssd1306Device } from '../i2c/ssd1306';
import { MicroSdSpiDevice, SpiControllerBridge } from '../spi/spiBus';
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
  usart.onLineTransmit = (line) => lines.push(line.replace(/\r$/, ''));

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

  it('AvrUnoRunner communicates with Ssd1306Device over AVRTWI hardware registers', () => {
    // Minimal ATmega328P I2C master program writing [0x00, 0xAF] (Display ON) + [0x40, 0xAA] to 0x3C
    const ldi = (r: number, k: number) => 0xe000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
    const sts = (addr: number, r: number) => [0x9200 | (r << 4), addr];
    const lds = (r: number, addr: number) => [0x9000 | (r << 4), addr];
    const sbrs = (r: number, b: number) => 0xfe00 | (r << 4) | b;
    const rjmp = (k: number) => 0xc000 | (k & 0x0fff);
    const rcall = (k: number) => 0xd000 | (k & 0x0fff);
    const ret = () => 0x9508;

    const TWBR = 0xb8;
    const TWDR = 0xbb;
    const TWCR = 0xbc;

    const w: number[] = [];
    const emit = (...xs: (number | number[])[]) => xs.forEach((x) => (Array.isArray(x) ? w.push(...x) : w.push(x)));
    // Stack init + TWBR=72
    emit(ldi(16, 0xff), 0xbf0d, ldi(16, 0x08), 0xbf0e, ldi(16, 72), ...sts(TWBR, 16));
    const mainJump = w.length;
    emit(rjmp(0));

    // waitTwint: poll TWCR bit 7
    const waitAddr = w.length;
    emit(...lds(18, TWCR), sbrs(18, 7), rjmp(-4), ret());
    // sendByte(r17): TWDR=r17; TWCR=0x84; waitTwint; ret
    const sendAddr = w.length;
    emit(...sts(TWDR, 17), ldi(16, 0x84), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)), ret());

    w[mainJump] = rjmp(w.length - mainJump - 1);
    // START -> 0x78 (0x3C<<1) -> 0x00 -> 0xAF -> STOP -> START -> 0x78 -> 0x40 -> 0xAA -> STOP
    emit(ldi(16, 0xa4), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)));
    emit(ldi(17, 0x78), rcall(sendAddr - (w.length + 2)));
    emit(ldi(17, 0x00), rcall(sendAddr - (w.length + 2)));
    emit(ldi(17, 0xaf), rcall(sendAddr - (w.length + 2)));
    emit(ldi(16, 0x94), ...sts(TWCR, 16));

    emit(ldi(16, 0xa4), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)));
    emit(ldi(17, 0x78), rcall(sendAddr - (w.length + 2)));
    emit(ldi(17, 0x40), rcall(sendAddr - (w.length + 2)));
    emit(ldi(17, 0xaa), rcall(sendAddr - (w.length + 2)));
    emit(ldi(16, 0x94), ...sts(TWCR, 16));
    emit(rjmp(-1));

    const bytes: number[] = [];
    for (const word of w) bytes.push(word & 0xff, (word >> 8) & 0xff);
    const lines: string[] = [];
    for (let addr = 0; addr < bytes.length; addr += 16) {
      const chunk = bytes.slice(addr, addr + 16);
      let sum = chunk.length + ((addr >> 8) & 0xff) + (addr & 0xff);
      const hexData = chunk.map((b) => ((sum += b), b.toString(16).padStart(2, '0').toUpperCase())).join('');
      const csum = ((-sum) & 0xff).toString(16).padStart(2, '0').toUpperCase();
      lines.push(`:${chunk.length.toString(16).padStart(2, '0').toUpperCase()}${addr.toString(16).padStart(4, '0').toUpperCase()}00${hexData}${csum}`);
    }
    lines.push(':00000001FF');

    const runner = new AvrUnoRunner(lines.join('\n'));
    const bus = new I2cControllerBridge();
    const oled = new Ssd1306Device();
    bus.registerDevice(oled);
    runner.attachI2cBridge(bus);

    runner.step(10_000, {}, [], []);
    expect(oled.displayOn).toBe(true);
    expect(oled.buffer[0]).toBe(0xaa);
  });

  it('uno-oled-i2c preset fills 1024-byte SSD1306 framebuffer via hardware AVRTWI', () => {
    const preset = FIRMWARE_PRESETS.find((p) => p.id === 'uno-oled-i2c')!;
    const runner = new AvrUnoRunner(preset.hex);
    const bus = new I2cControllerBridge();
    const oled = new Ssd1306Device();
    bus.registerDevice(oled);
    runner.attachI2cBridge(bus);

    runner.step(50_000, {}, [], []);
    expect(oled.displayOn).toBe(true);
    expect(oled.buffer[0]).toBe(0xaa);
    expect(oled.buffer[16]).toBe(0x55);
  });

  it('AvrUnoRunner supports ATmega2560 extended ports (D22/PA0), USART1 TX, and hardware AVRSPI', () => {
    // Minimal ATmega2560 AVR program:
    // 1) Set DDRA=0x01, PORTA=0x01 (drives D22 HIGH)
    // 2) Enable USART1 TX (UCSR1B=0x08 at 0xC9) and write 'M' (0x4D) + '\n' (0x0A) to UDR1 (0xCE)
    // 3) Enable SPI Master (SPCR=0x50 at 0x4C) and send CMD0 [0x40, 0, 0, 0, 0, 0x95, 0xFF] via SPDR (0x4E)
    const ldi = (r: number, k: number) => 0xe000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
    const sts = (addr: number, r: number) => [0x9200 | (r << 4), addr];
    const lds = (r: number, addr: number) => [0x9000 | (r << 4), addr];
    const sbrs = (r: number, b: number) => 0xfe00 | (r << 4) | b;
    const rjmp = (k: number) => 0xc000 | (k & 0x0fff);

    const w: number[] = [];
    const emit = (...xs: (number | number[])[]) => xs.forEach((x) => (Array.isArray(x) ? w.push(...x) : w.push(x)));

    // DDRA (0x21)=1, PORTA (0x22)=1
    emit(ldi(16, 0x01), ...sts(0x21, 16), ...sts(0x22, 16));
    // USART1 TX: UCSR1B (0xC9)=0x08, UDR1 (0xCE)='M', then '\n'
    emit(ldi(16, 0x08), ...sts(0xc9, 16));
    emit(ldi(16, 0x4d), ...sts(0xce, 16));
    // Wait UDRE1 (UCSR1A=0xC8 bit 5)
    emit(...lds(17, 0xc8), sbrs(17, 5), rjmp(-4));
    emit(ldi(16, 0x0a), ...sts(0xce, 16));
    // SPI Master: SPCR (0x4C) = 0x50 (SPE | MSTR)
    emit(ldi(16, 0x50), ...sts(0x4c, 16));
    for (const byte of [0x40, 0x00, 0x00, 0x00, 0x00, 0x95, 0xff]) {
      emit(ldi(16, byte), ...sts(0x4e, 16));
      // Wait SPIF (SPSR=0x4D bit 7)
      emit(...lds(17, 0x4d), sbrs(17, 7), rjmp(-4));
    }
    // Store last SPDR result (should be 0x01 from MicroSD CMD0) into DDRC/PORTC (D37=PC0)
    emit(...lds(18, 0x4e), ldi(16, 0xff), ...sts(0x27, 16), ...sts(0x28, 18));
    emit(rjmp(-1));

    const bytes: number[] = [];
    for (const word of w) bytes.push(word & 0xff, (word >> 8) & 0xff);
    const lines: string[] = [];
    for (let addr = 0; addr < bytes.length; addr += 16) {
      const chunk = bytes.slice(addr, addr + 16);
      let sum = chunk.length + ((addr >> 8) & 0xff) + (addr & 0xff);
      const hexData = chunk.map((b) => ((sum += b), b.toString(16).padStart(2, '0').toUpperCase())).join('');
      const csum = ((-sum) & 0xff).toString(16).padStart(2, '0').toUpperCase();
      lines.push(`:${chunk.length.toString(16).padStart(2, '0').toUpperCase()}${addr.toString(16).padStart(4, '0').toUpperCase()}00${hexData}${csum}`);
    }
    lines.push(':00000001FF');

    const mega = new AvrUnoRunner(lines.join('\n'), 'arduino_mega');
    const spiBridge = new SpiControllerBridge();
    const sd = new MicroSdSpiDevice('sd_mega');
    spiBridge.registerDevice('D53', sd);
    mega.attachSpiBridge(spiBridge);

    const uart1Tx: number[] = [];
    mega.attachUartTxCallback((txPin, b) => {
      if (txPin === 'D18') uart1Tx.push(b);
    });

    const res = mega.step(5_000, {}, [], []);
    expect(mega.boardType).toBe('arduino_mega');
    expect(res.pins.D22.high).toBe(true); // PA0
    expect(res.pins.D37.high).toBe(true); // PC0 received bit 0 of 0x01 from MicroSD CMD0 over AVRSPI
    expect(String.fromCharCode(...uart1Tx)).toBe('M\n');
    expect(res.serialLines).toContain('[UART1] M');
  });
});
