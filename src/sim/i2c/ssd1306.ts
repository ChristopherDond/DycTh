import type { I2cDevice } from './i2cBus';

/**
 * SSD1306 128x64 monochrome OLED I2C peripheral (default 7-bit address 0x3C).
 * Stores GDDRAM as 8 pages x 128 columns (1024 bytes, bit 0 = top row of page).
 */
export class Ssd1306Device implements I2cDevice {
  readonly address: number;
  readonly buffer = new Uint8Array(128 * 8);

  public displayOn = false;
  public inverted = false;
  public contrast = 0x7f;

  private dirty = false;
  private expectControl = true;
  private singleByteMode = false;
  private isData = false;

  private addrMode = 2; // 0: horizontal, 1: vertical, 2: page
  private colStart = 0;
  private colEnd = 127;
  private pageStart = 0;
  private pageEnd = 7;
  private col = 0;
  private page = 0;

  private pendingCmd: number | null = null;
  private cmdArgs: number[] = [];
  private cmdExpectedArgs = 0;

  constructor(address = 0x3c) {
    this.address = address;
  }

  start(_read: boolean): boolean {
    this.expectControl = true;
    this.singleByteMode = false;
    this.isData = false;
    return true;
  }

  writeByte(byte: number): boolean {
    const b = byte & 0xff;
    if (this.expectControl) {
      const co = (b & 0x80) !== 0;
      this.isData = (b & 0x40) !== 0;
      this.singleByteMode = co;
      this.expectControl = false;
      return true;
    }

    if (this.isData) {
      this.writePixelByte(b);
    } else {
      this.handleCommandByte(b);
    }

    if (this.singleByteMode) {
      this.expectControl = true;
    }
    return true;
  }

  readByte(_ack: boolean): number {
    return this.displayOn ? 0x00 : 0x40;
  }

  stop() {
    this.expectControl = true;
  }

  clear() {
    this.buffer.fill(0);
    this.dirty = true;
  }

  getFrameIfDirty(): Uint8Array | null {
    if (!this.dirty) return null;
    this.dirty = false;
    return this.buffer.slice();
  }

  private writePixelByte(b: number) {
    const p = this.page & 7;
    const c = this.col & 127;
    const idx = p * 128 + c;
    if (this.buffer[idx] !== b) {
      this.buffer[idx] = b;
      this.dirty = true;
    }

    if (this.addrMode === 0) {
      this.col++;
      if (this.col > this.colEnd) {
        this.col = this.colStart;
        this.page++;
        if (this.page > this.pageEnd) this.page = this.pageStart;
      }
    } else if (this.addrMode === 1) {
      this.page++;
      if (this.page > this.pageEnd) {
        this.page = this.pageStart;
        this.col++;
        if (this.col > this.colEnd) this.col = this.colStart;
      }
    } else {
      this.col = (this.col + 1) & 127;
    }
  }

  private handleCommandByte(b: number) {
    if (this.pendingCmd !== null) {
      this.cmdArgs.push(b);
      if (this.cmdArgs.length < this.cmdExpectedArgs) return;
      const cmd = this.pendingCmd;
      const args = this.cmdArgs;
      this.pendingCmd = null;
      this.cmdArgs = [];
      this.cmdExpectedArgs = 0;

      if (cmd === 0x20) {
        this.addrMode = args[0] & 0x03;
      } else if (cmd === 0x21) {
        this.colStart = Math.min(127, args[0] & 0x7f);
        this.colEnd = Math.max(this.colStart, Math.min(127, args[1] & 0x7f));
        this.col = this.colStart;
      } else if (cmd === 0x22) {
        this.pageStart = Math.min(7, args[0] & 0x07);
        this.pageEnd = Math.max(this.pageStart, Math.min(7, args[1] & 0x07));
        this.page = this.pageStart;
      } else if (cmd === 0x81) {
        this.contrast = args[0];
      }
      return;
    }

    if (b === 0x20 || b === 0x81) {
      this.pendingCmd = b;
      this.cmdExpectedArgs = 1;
      this.cmdArgs = [];
    } else if (b === 0x21 || b === 0x22) {
      this.pendingCmd = b;
      this.cmdExpectedArgs = 2;
      this.cmdArgs = [];
    } else if (b === 0xae) {
      this.displayOn = false;
      this.dirty = true;
    } else if (b === 0xaf) {
      this.displayOn = true;
      this.dirty = true;
    } else if (b === 0xa6) {
      this.inverted = false;
      this.dirty = true;
    } else if (b === 0xa7) {
      this.inverted = true;
      this.dirty = true;
    } else if (b >= 0xb0 && b <= 0xb7) {
      this.page = b - 0xb0;
    } else if (b <= 0x0f) {
      this.col = (this.col & 0xf0) | (b & 0x0f);
    } else if (b >= 0x10 && b <= 0x1f) {
      this.col = (this.col & 0x0f) | ((b & 0x0f) << 4);
    }
  }
}
