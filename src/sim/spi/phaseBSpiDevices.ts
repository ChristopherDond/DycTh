import type { SpiDevice } from './spiBus';

export interface Max7219State {
  rows: number[]; // 8 rows, each 8-bit bitmask
  intensity: number; // 0..15
  shutdown: boolean;
}

/**
 * MAX7219 8x8 LED Matrix SPI controller (supports daisy-chain shift passthrough on DOUT).
 * Latches the latest 16-bit (reg, data) command on CS rising edge.
 */
export class Max7219SpiDevice implements SpiDevice {
  readonly type = 'max7219_matrix' as const;
  readonly id: string;

  private rows = new Array<number>(8).fill(0);
  private intensity = 8;
  private shutdown = false;
  private displayTest = false;
  private shiftBuf: number[] = [];
  private downstream: Max7219SpiDevice | null = null;

  constructor(id: string) {
    this.id = id;
  }

  attachDownstream(next: Max7219SpiDevice | null) {
    this.downstream = next;
  }

  reset() {
    this.rows.fill(0);
    this.intensity = 8;
    this.shutdown = false;
    this.displayTest = false;
    this.shiftBuf = [];
  }

  setChipSelect(selected: boolean) {
    if (selected) {
      this.shiftBuf = [];
    } else if (this.shiftBuf.length >= 2) {
      // Last 2 bytes belong to this chip; earlier pairs shifted out to downstream daisy-chained chips
      const len = this.shiftBuf.length;
      if (this.downstream && len > 2) {
        this.downstream.setChipSelect(true);
        for (let i = 0; i < len - 2; i++) {
          this.downstream.transferByte(this.shiftBuf[i]);
        }
        this.downstream.setChipSelect(false);
      }
      const reg = this.shiftBuf[len - 2] & 0x0f;
      const data = this.shiftBuf[len - 1] & 0xff;
      this.applyCommand(reg, data);
      this.shiftBuf = [];
    }
  }

  transferByte(mosiByte: number): number {
    this.shiftBuf.push(mosiByte & 0xff);
    return this.shiftBuf.length > 2 ? this.shiftBuf[this.shiftBuf.length - 3] : 0;
  }

  private applyCommand(reg: number, data: number) {
    if (reg >= 1 && reg <= 8) {
      this.rows[reg - 1] = data;
    } else if (reg === 0x0a) {
      this.intensity = data & 0x0f;
    } else if (reg === 0x0c) {
      this.shutdown = (data & 0x01) === 0;
    } else if (reg === 0x0f) {
      this.displayTest = (data & 0x01) !== 0;
    }
  }

  getState(): Max7219State {
    return {
      rows: this.displayTest ? new Array(8).fill(0xff) : [...this.rows],
      intensity: this.intensity,
      shutdown: this.shutdown,
    };
  }
}

export const TFT_PREVIEW_W = 64;
export const TFT_PREVIEW_H = 48;

export interface TftDisplayState {
  width: number;
  height: number;
  /** Compact RGB888 buffer (width * height * 3) */
  rgb: Uint8Array;
  on: boolean;
}

/**
 * ILI9341 2.4" color SPI TFT controller (240x320 native, downsampled to 64x48 RGB888 preview).
 * Supports CASET (0x2A), PASET (0x2B), RAMWR (0x2C) RGB565 streaming, and DISPOFF/DISPON.
 */
export class Ili9341SpiDevice implements SpiDevice {
  readonly type = 'tft_ili9341' as const;
  readonly id: string;

  private rgb = new Uint8Array(TFT_PREVIEW_W * TFT_PREVIEW_H * 3);
  private dcIsData = false;
  private cmd = 0;
  private paramBuf: number[] = [];
  private x0 = 0;
  private x1 = 239;
  private y0 = 0;
  private y1 = 319;
  private curX = 0;
  private curY = 0;
  private pendingHi: number | null = null;
  private displayOn = true;

  constructor(id: string) {
    this.id = id;
  }

  reset() {
    this.rgb.fill(0);
    this.dcIsData = false;
    this.cmd = 0;
    this.paramBuf = [];
    this.x0 = 0;
    this.x1 = 239;
    this.y0 = 0;
    this.y1 = 319;
    this.curX = 0;
    this.curY = 0;
    this.pendingHi = null;
    this.displayOn = true;
  }

  setDataCommand(isData: boolean) {
    this.dcIsData = isData;
  }

  setChipSelect(_selected: boolean) {
    this.pendingHi = null;
  }

  /** Convenience helper for direct RGB565 fill (tests & high-level drivers). */
  fillRectRgb565(x0: number, y0: number, w: number, h: number, rgb565: number) {
    const r = ((rgb565 >> 11) & 0x1f) * 8;
    const g = ((rgb565 >> 5) & 0x3f) * 4;
    const b = (rgb565 & 0x1f) * 8;
    const sx0 = Math.max(0, Math.floor((x0 / 240) * TFT_PREVIEW_W));
    const sx1 = Math.min(TFT_PREVIEW_W - 1, Math.floor(((x0 + w - 1) / 240) * TFT_PREVIEW_W));
    const sy0 = Math.max(0, Math.floor((y0 / 320) * TFT_PREVIEW_H));
    const sy1 = Math.min(TFT_PREVIEW_H - 1, Math.floor(((y0 + h - 1) / 320) * TFT_PREVIEW_H));
    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const idx = (y * TFT_PREVIEW_W + x) * 3;
        this.rgb[idx] = r;
        this.rgb[idx + 1] = g;
        this.rgb[idx + 2] = b;
      }
    }
  }

  transferByte(mosiByte: number): number {
    const b = mosiByte & 0xff;
    if (!this.dcIsData) {
      this.cmd = b;
      this.paramBuf = [];
      this.pendingHi = null;
      if (b === 0x28) this.displayOn = false;
      else if (b === 0x29) this.displayOn = true;
      else if (b === 0x2c) {
        this.curX = this.x0;
        this.curY = this.y0;
      }
      return 0;
    }

    if (this.cmd === 0x2a) {
      this.paramBuf.push(b);
      if (this.paramBuf.length === 4) {
        this.x0 = (this.paramBuf[0] << 8) | this.paramBuf[1];
        this.x1 = Math.min(239, (this.paramBuf[2] << 8) | this.paramBuf[3]);
      }
    } else if (this.cmd === 0x2b) {
      this.paramBuf.push(b);
      if (this.paramBuf.length === 4) {
        this.y0 = (this.paramBuf[0] << 8) | this.paramBuf[1];
        this.y1 = Math.min(319, (this.paramBuf[2] << 8) | this.paramBuf[3]);
      }
    } else if (this.cmd === 0x2c) {
      if (this.pendingHi === null) {
        this.pendingHi = b;
      } else {
        const px565 = (this.pendingHi << 8) | b;
        this.pendingHi = null;
        const px = Math.min(TFT_PREVIEW_W - 1, Math.floor((this.curX / 240) * TFT_PREVIEW_W));
        const py = Math.min(TFT_PREVIEW_H - 1, Math.floor((this.curY / 320) * TFT_PREVIEW_H));
        const idx = (py * TFT_PREVIEW_W + px) * 3;
        this.rgb[idx] = ((px565 >> 11) & 0x1f) * 8;
        this.rgb[idx + 1] = ((px565 >> 5) & 0x3f) * 4;
        this.rgb[idx + 2] = (px565 & 0x1f) * 8;

        this.curX++;
        if (this.curX > this.x1) {
          this.curX = this.x0;
          this.curY++;
          if (this.curY > this.y1) this.curY = this.y0;
        }
      }
    }
    return 0;
  }

  getState(): TftDisplayState {
    return {
      width: TFT_PREVIEW_W,
      height: TFT_PREVIEW_H,
      rgb: new Uint8Array(this.rgb),
      on: this.displayOn,
    };
  }
}

export function parseRfidUidHex(uidText?: string): number[] {
  const clean = (uidText ?? 'DE AD BE EF').replace(/[^0-9a-fA-F]/g, '');
  const bytes: number[] = [];
  for (let i = 0; i + 1 < clean.length && bytes.length < 7; i += 2) {
    bytes.push(parseInt(clean.slice(i, i + 2), 16) & 0xff);
  }
  return bytes.length > 0 ? bytes : [0xde, 0xad, 0xbe, 0xef];
}

/**
 * MFRC522 13.56 MHz SPI RFID reader supporting register R/W, VersionReg (0x37 = 0x92),
 * and virtual card/tag UID delivery via FIFODataReg (0x09) when a tag is presented.
 */
export class Mfrc522SpiDevice implements SpiDevice {
  readonly type = 'rfid_mfrc522' as const;
  readonly id: string;

  private regs = new Uint8Array(0x40);
  private fifo: number[] = [];
  private tagPresent = false;
  private tagUid: number[] = [0xde, 0xad, 0xbe, 0xef];
  private pendingOp: { read: boolean; reg: number } | null = null;

  constructor(id: string) {
    this.id = id;
    this.reset();
  }

  reset() {
    this.regs.fill(0);
    this.regs[0x37] = 0x92; // VersionReg: MFRC522 v2.0
    this.fifo = [];
    this.pendingOp = null;
    this.syncTagFifo();
  }

  setVirtualTag(present: boolean, uidHex?: string) {
    this.tagPresent = present;
    if (uidHex) this.tagUid = parseRfidUidHex(uidHex);
    this.syncTagFifo();
  }

  private syncTagFifo() {
    if (this.tagPresent) {
      this.fifo = [...this.tagUid];
      this.regs[0x04] |= 0x20; // ComIrqReg: RxIRq
      this.regs[0x0a] = this.fifo.length; // FIFOLevelReg
    } else {
      this.fifo = [];
      this.regs[0x04] &= ~0x20;
      this.regs[0x0a] = 0;
    }
  }

  setChipSelect(selected: boolean) {
    if (!selected) this.pendingOp = null;
  }

  transferByte(mosiByte: number): number {
    const b = mosiByte & 0xff;
    if (!this.pendingOp) {
      const read = (b & 0x80) !== 0;
      const reg = (b >> 1) & 0x3f;
      this.pendingOp = { read, reg };
      return 0;
    }

    const { read, reg } = this.pendingOp;
    if (read) {
      const nextRead = (b & 0x80) !== 0;
      const nextReg = (b >> 1) & 0x3f;
      this.pendingOp = b === 0 ? null : { read: nextRead, reg: nextReg };
      if (reg === 0x09) {
        const val = this.fifo.shift() ?? 0;
        this.regs[0x0a] = this.fifo.length;
        return val;
      }
      return this.regs[reg] ?? 0;
    } else {
      if (reg === 0x09) {
        this.fifo.push(b);
        this.regs[0x0a] = this.fifo.length;
      } else if (reg === 0x0a && (b & 0x80) !== 0) {
        // FlushBuffer
        this.fifo = [];
        this.regs[0x0a] = 0;
      } else if (reg === 0x01 && (b & 0x0f) === 0x0c) {
        // Transceive command: reload virtual tag UID if tag is near reader
        this.syncTagFifo();
      } else {
        this.regs[reg] = b;
      }
      this.pendingOp = null;
      return 0;
    }
  }
}
