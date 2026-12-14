import type { I2cDevice } from './i2cBus';

export interface Lcd1602State {
  lines: string[];
  backlight: boolean;
  cols?: number;
  rows?: number;
}

/**
 * HD44780 16x2 or 20x4 character LCD behind a PCF8574 I2C backpack (default 7-bit address 0x27).
 * Supports standard PCF8574 4-bit nibble strobing (P0=RS, P1=RW, P2=EN, P3=BL, P4..P7=D4..D7).
 */
export class Lcd1602Device implements I2cDevice {
  readonly address: number;
  readonly cols: number;
  readonly rows: number;

  private ddram = new Uint8Array(128).fill(0x20);
  private addr = 0;
  private backlight = true;
  private highNibble: number | null = null;
  private lastEn = false;
  private dirty = true;

  constructor(address = 0x27, cols = 16, rows = 2) {
    this.address = address;
    this.cols = cols;
    this.rows = rows;
  }

  start(_read: boolean): boolean {
    return true;
  }

  writeByte(byte: number): boolean {
    const b = byte & 0xff;
    const rs = (b & 0x01) !== 0;
    const en = (b & 0x04) !== 0;
    const bl = (b & 0x08) !== 0;
    if (bl !== this.backlight) {
      this.backlight = bl;
      this.dirty = true;
    }

    // Latch nibble on falling edge of EN (standard HD44780 timing)
    if (this.lastEn && !en) {
      const nibble = (b >> 4) & 0x0f;
      if (this.highNibble === null) {
        this.highNibble = nibble;
      } else {
        const fullByte = (this.highNibble << 4) | nibble;
        this.highNibble = null;
        if (rs) {
          this.writeData(fullByte);
        } else {
          this.writeCommand(fullByte);
        }
      }
    }
    this.lastEn = en;
    return true;
  }

  readByte(_ack: boolean): number {
    return this.backlight ? 0x08 : 0x00;
  }

  stop(): void {
    // Keep nibble phase intact across single-byte I2C transfers (LiquidCrystal_I2C sends 1 byte per tx)
  }

  /** Helper for direct text writing (e.g. from tests or high-level APIs). */
  setLines(...rowTexts: string[]) {
    this.ddram.fill(0x20);
    const offsets = this.rows === 4 ? [0x00, 0x40, 0x14, 0x54] : [0x00, 0x40];
    for (let r = 0; r < Math.min(this.rows, rowTexts.length); r++) {
      const text = rowTexts[r] ?? '';
      const base = offsets[r];
      for (let i = 0; i < Math.min(this.cols, text.length); i++) {
        this.ddram[base + i] = text.charCodeAt(i) & 0x7f;
      }
    }
    this.dirty = true;
  }

  getState(): Lcd1602State {
    const decodeRow = (offset: number) => {
      let s = '';
      for (let i = 0; i < this.cols; i++) {
        const ch = this.ddram[offset + i];
        s += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : ' ';
      }
      return s;
    };
    const offsets = this.rows === 4 ? [0x00, 0x40, 0x14, 0x54] : [0x00, 0x40];
    return {
      lines: offsets.map(decodeRow),
      backlight: this.backlight,
      cols: this.cols,
      rows: this.rows,
    };
  }

  getStateIfDirty(): Lcd1602State | null {
    if (!this.dirty) return null;
    this.dirty = false;
    return this.getState();
  }

  private writeData(byte: number) {
    if (this.addr < this.ddram.length) {
      this.ddram[this.addr] = byte;
      this.dirty = true;
    }
    this.addr = (this.addr + 1) % this.ddram.length;
  }

  private writeCommand(cmd: number) {
    if (cmd === 0x01) {
      // Clear display
      this.ddram.fill(0x20);
      this.addr = 0;
      this.dirty = true;
    } else if (cmd === 0x02) {
      // Return home
      this.addr = 0;
    } else if ((cmd & 0x80) !== 0) {
      // Set DDRAM address: row0=0x00, row1=0x40, row2=0x14, row3=0x54
      this.addr = cmd & 0x7f;
    }
  }
}
