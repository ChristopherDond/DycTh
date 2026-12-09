import type { I2cDevice } from './i2cBus';

export interface Lcd1602State {
  lines: [string, string];
  backlight: boolean;
}

/**
 * HD44780 16x2 character LCD behind a PCF8574 I2C backpack (default 7-bit address 0x27).
 * Supports standard PCF8574 4-bit nibble strobing (P0=RS, P1=RW, P2=EN, P3=BL, P4..P7=D4..D7).
 */
export class Lcd1602Device implements I2cDevice {
  readonly address: number;

  private ddram = new Uint8Array(80).fill(0x20);
  private addr = 0;
  private backlight = true;
  private highNibble: number | null = null;
  private lastEn = false;
  private dirty = true;

  constructor(address = 0x27) {
    this.address = address;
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
  setLines(line0: string, line1 = '') {
    this.ddram.fill(0x20);
    for (let i = 0; i < Math.min(16, line0.length); i++) this.ddram[i] = line0.charCodeAt(i) & 0x7f;
    for (let i = 0; i < Math.min(16, line1.length); i++) this.ddram[40 + i] = line1.charCodeAt(i) & 0x7f;
    this.dirty = true;
  }

  getState(): Lcd1602State {
    const decodeRow = (offset: number) => {
      let s = '';
      for (let i = 0; i < 16; i++) {
        const ch = this.ddram[offset + i];
        s += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : ' ';
      }
      return s;
    };
    return {
      lines: [decodeRow(0), decodeRow(40)],
      backlight: this.backlight,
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
      // Set DDRAM address: row 0 = 0x00..0x0F, row 1 = 0x40..0x4F -> mapped to 40..55
      const raw = cmd & 0x7f;
      this.addr = raw >= 0x40 ? 40 + (raw - 0x40) : raw;
    }
  }
}
