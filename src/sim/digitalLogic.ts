import type { ComponentType, NeoPixelLayout } from '../catalog/components';

export interface Tm1637State {
  digits: [number, number, number, number]; // 7-segment bitmasks (bit0=A .. bit6=G, bit7=DP/colon)
  brightness: number; // 0..7
  displayOn: boolean;
}

/**
 * TM1637 2-wire serial 4-digit 7-segment display decoder (CLK, DIO).
 * Supports standard START (DIO falls while CLK high), LSB-first byte clocking,
 * 0x40 data mode, 0xC0..0xC3 digit addresses, and 0x88..0x8F display brightness.
 */
export class Tm1637Decoder {
  private digits: [number, number, number, number] = [0, 0, 0, 0];
  private brightness = 7;
  private displayOn = true;

  private lastClk = true;
  private lastDio = true;
  private active = false;
  private bitIdx = 0;
  private curByte = 0;
  private packet: number[] = [];

  reset() {
    this.digits = [0, 0, 0, 0];
    this.brightness = 7;
    this.displayOn = true;
    this.lastClk = true;
    this.lastDio = true;
    this.active = false;
    this.bitIdx = 0;
    this.curByte = 0;
    this.packet = [];
  }

  /** Direct helper for setting 4 raw 7-segment bytes (used in tests/demos). */
  setSegments(segs: [number, number, number, number], brightness = 7, displayOn = true) {
    this.digits = [...segs] as [number, number, number, number];
    this.brightness = Math.max(0, Math.min(7, brightness));
    this.displayOn = displayOn;
  }

  step(clk: boolean, dio: boolean) {
    // START: DIO falling while CLK high
    if (this.lastClk && clk && this.lastDio && !dio) {
      this.active = true;
      this.bitIdx = 0;
      this.curByte = 0;
      this.packet = [];
    }
    // STOP: DIO rising while CLK high
    else if (this.lastClk && clk && !this.lastDio && dio) {
      if (this.active && this.packet.length > 0) {
        this.processPacket(this.packet);
      }
      this.active = false;
      this.packet = [];
    }
    // Rising edge of CLK samples DIO (LSB first, 8 data bits + 1 ACK clock)
    else if (this.active && !this.lastClk && clk) {
      if (this.bitIdx < 8) {
        if (dio) this.curByte |= 1 << this.bitIdx;
        this.bitIdx++;
      } else {
        this.packet.push(this.curByte & 0xff);
        this.curByte = 0;
        this.bitIdx = 0;
      }
    }

    this.lastClk = clk;
    this.lastDio = dio;
  }

  private processPacket(bytes: number[]) {
    const cmd = bytes[0];
    if ((cmd & 0xc0) === 0xc0) {
      let addr = cmd & 0x03;
      for (let i = 1; i < bytes.length && addr < 4; i++, addr++) {
        this.digits[addr] = bytes[i] & 0xff;
      }
    } else if ((cmd & 0xc0) === 0x80) {
      this.displayOn = (cmd & 0x08) !== 0;
      this.brightness = cmd & 0x07;
    }
  }

  getState(): Tm1637State {
    return {
      digits: [...this.digits] as [number, number, number, number],
      brightness: this.brightness,
      displayOn: this.displayOn,
    };
  }
}

/**
 * HX711 24-bit bridge ADC + load cell model.
 * DT goes LOW when a new 24-bit reading is ready; each rising edge of SCK shifts out MSB..LSB.
 */
export class Hx711Device {
  private weightGrams = 0;
  private latchedValue = 0;
  private bitIndex = 0;
  private lastSck = false;
  private currentDt = false; // LOW = data ready

  setWeightGrams(grams: number) {
    this.weightGrams = Math.max(0, Math.min(50000, Number.isFinite(grams) ? grams : 0));
    if (this.bitIndex === 0) {
      this.latchedValue = this.encodeCounts(this.weightGrams);
    }
  }

  getRawCounts(): number {
    return this.encodeCounts(this.weightGrams);
  }

  private encodeCounts(grams: number): number {
    // 420 counts/gram (~typical 5kg load cell calibration factor)
    return Math.round(grams * 420) & 0xffffff;
  }

  reset() {
    this.bitIndex = 0;
    this.lastSck = false;
    this.latchedValue = this.encodeCounts(this.weightGrams);
    this.currentDt = false;
  }

  step(sck: boolean): boolean {
    if (!this.lastSck && sck) {
      if (this.bitIndex === 0) {
        this.latchedValue = this.encodeCounts(this.weightGrams);
      }
      if (this.bitIndex < 24) {
        const shift = 23 - this.bitIndex;
        this.currentDt = ((this.latchedValue >> shift) & 1) !== 0;
        this.bitIndex++;
      } else {
        // 25th pulse selects channel A gain 128 and finishes cycle -> DT ready (LOW)
        this.bitIndex = 0;
        this.currentDt = false;
      }
    }
    this.lastSck = sck;
    return this.currentDt;
  }
}

/**
 * DS18B20 One-Wire digital thermometer (-55..125°C, 12-bit 0.0625°C resolution).
 * Generates the standard 9-byte scratchpad (LSB, MSB, TH, TL, Config, 3 reserved, Dallas CRC-8).
 */
export function buildDs18b20Scratchpad(tempC: number): Uint8Array {
  const clamped = Math.max(-55, Math.min(125, Number.isFinite(tempC) ? tempC : 24));
  const raw = Math.round(clamped * 16) & 0xffff;
  const pad = new Uint8Array(9);
  pad[0] = raw & 0xff;
  pad[1] = (raw >> 8) & 0xff;
  pad[2] = 0x4b; // TH
  pad[3] = 0x46; // TL
  pad[4] = 0x7f; // 12-bit config
  pad[5] = 0xff;
  pad[6] = 0x0c;
  pad[7] = 0x10;
  // Dallas/Maxim CRC-8 (poly 0x8C reflected)
  let crc = 0;
  for (let i = 0; i < 8; i++) {
    let b = pad[i];
    for (let j = 0; j < 8; j++) {
      const mix = (crc ^ b) & 0x01;
      crc >>= 1;
      if (mix) crc ^= 0x8c;
      b >>= 1;
    }
  }
  pad[8] = crc & 0xff;
  return pad;
}

/** Quantizes DHT11 readings to integer precision within DHT11 datasheet bounds (0..50°C, 20..90%). */
export function quantizeDht11(tempC: number, humidityPct: number): { temperatureC: number; humidityPct: number } {
  return {
    temperatureC: Math.round(Math.max(0, Math.min(50, Number.isFinite(tempC) ? tempC : 24))),
    humidityPct: Math.round(Math.max(20, Math.min(90, Number.isFinite(humidityPct) ? humidityPct : 50))),
  };
}

/**
 * 74HC595 8-bit serial-in parallel-out shift register with storage latch.
 */
export class ShiftReg74hc595 {
  private shiftReg = 0;
  private latchReg = 0;
  private lastShcp = false;
  private lastStcp = false;

  reset() {
    this.shiftReg = 0;
    this.latchReg = 0;
    this.lastShcp = false;
    this.lastStcp = false;
  }

  step(inputs: { ds: boolean; shcp: boolean; stcp: boolean; mrLow: boolean; oeLow: boolean }): {
    q: boolean[];
    q7s: boolean;
    enabled: boolean;
  } {
    if (inputs.mrLow) {
      this.shiftReg = 0;
    } else if (!this.lastShcp && inputs.shcp) {
      this.shiftReg = ((this.shiftReg << 1) | (inputs.ds ? 1 : 0)) & 0xff;
    }
    if (!this.lastStcp && inputs.stcp) {
      this.latchReg = this.shiftReg;
    }
    this.lastShcp = inputs.shcp;
    this.lastStcp = inputs.stcp;

    const q = Array.from({ length: 8 }, (_, i) => ((this.latchReg >> i) & 1) !== 0);
    return {
      q,
      q7s: ((this.shiftReg >> 7) & 1) !== 0,
      enabled: inputs.oeLow,
    };
  }

  getLatchByte(): number {
    return this.latchReg;
  }
}

/**
 * 74HC165 8-bit parallel-in serial-out shift register.
 * Active-LOW PL loads D0..D7 asynchronously; rising CP shifts out D7..D0 on Q7 while CE is LOW.
 */
export class ShiftReg74hc165 {
  private shiftReg = 0;
  private lastCp = false;

  reset() {
    this.shiftReg = 0;
    this.lastCp = false;
  }

  step(inputs: {
    plLow: boolean;
    cp: boolean;
    ceLow: boolean;
    ds: boolean;
    d: boolean[];
  }): { q7: boolean; q7Inv: boolean } {
    if (inputs.plLow) {
      let mask = 0;
      for (let i = 0; i < 8; i++) {
        if (inputs.d[i]) mask |= 1 << i;
      }
      this.shiftReg = mask;
    } else if (inputs.ceLow && !this.lastCp && inputs.cp) {
      this.shiftReg = ((this.shiftReg << 1) | (inputs.ds ? 1 : 0)) & 0xff;
    }
    this.lastCp = inputs.cp;
    const q7 = ((this.shiftReg >> 7) & 1) !== 0;
    return { q7, q7Inv: !q7 };
  }
}

export type LogicGateIcType = 'ic_74hc00' | 'ic_74hc04' | 'ic_74hc08' | 'ic_74hc32' | 'ic_74hc86';

/** Evaluates a 74HCxx CMOS logic gate output for given boolean pin levels. */
export function eval74xxGate(
  type: LogicGateIcType,
  a: boolean,
  b = false,
): boolean {
  switch (type) {
    case 'ic_74hc00':
      return !(a && b);
    case 'ic_74hc04':
      return !a;
    case 'ic_74hc08':
      return a && b;
    case 'ic_74hc32':
      return a || b;
    case 'ic_74hc86':
      return a !== b;
  }
}

/** Gray-code 2-bit quadrature pair (CLK, DT) for KY-040 rotary encoder detent steps. */
export function rotaryEncoderQuadrature(step: number): { clk: boolean; dt: boolean } {
  const phase = ((Math.trunc(step) % 4) + 4) % 4;
  switch (phase) {
    case 0:
      return { clk: true, dt: true };
    case 1:
      return { clk: false, dt: true };
    case 2:
      return { clk: false, dt: false };
    default:
      return { clk: true, dt: false };
  }
}

/** Returns LED count for each WS2812B NeoPixel layout variant. */
export function getNeoPixelLedCount(layout: NeoPixelLayout = 'ring_8'): number {
  switch (layout) {
    case 'single':
      return 1;
    case 'ring_8':
      return 8;
    case 'ring_12':
      return 12;
    case 'ring_16':
      return 16;
    case 'strip_8':
      return 8;
    case 'matrix_4x4':
      return 16;
  }
}

export function isLogicGateIc(type: ComponentType): type is LogicGateIcType {
  return (
    type === 'ic_74hc00' ||
    type === 'ic_74hc04' ||
    type === 'ic_74hc08' ||
    type === 'ic_74hc32' ||
    type === 'ic_74hc86'
  );
}
