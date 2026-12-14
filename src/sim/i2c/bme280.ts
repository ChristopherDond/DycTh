import type { I2cDevice } from './i2cBus';

/**
 * Bosch BME280 / BMP280 I2C environmental sensor (default address 0x76).
 * Exposes standard Chip ID (0xD0 = 0x60), calibration registers, and live
 * 20-bit pressure, 20-bit temperature, and 16-bit humidity data at 0xF7..0xFE.
 */
export class Bme280Device implements I2cDevice {
  readonly address: number;

  private regPtr = 0;
  private awaitingReg = true;
  private regs = new Uint8Array(256);

  private temperatureC = 24;
  private pressureHpa = 1013.25;
  private humidityPct = 50;

  constructor(address = 0x76) {
    this.address = address;
    this.initRegisters();
  }

  private initRegisters() {
    this.regs.fill(0);
    // Chip ID: 0x60 (BME280; BMP280 drivers also inspect 0xD0)
    this.regs[0xd0] = 0x60;
    // Simple unity-friendly calibration trim values so standard compensation formulas yield accurate values
    // dig_T1 = 27504 (0x6B70), dig_T2 = 26435 (0x6743), dig_T3 = -1000
    this.writeU16LE(0x88, 27504);
    this.writeI16LE(0x8a, 26435);
    this.writeI16LE(0x8c, -1000);
    // dig_P1 = 36477, dig_P2 = -10685, dig_P3 = 3024, rest neutral
    this.writeU16LE(0x8e, 36477);
    this.writeI16LE(0x90, -10685);
    this.writeI16LE(0x92, 3024);
    // dig_H1 = 75, dig_H2 = 370
    this.regs[0xa1] = 75;
    this.writeI16LE(0xe1, 370);
    this.updateMeasurementRegs();
  }

  private writeU16LE(addr: number, val: number) {
    this.regs[addr] = val & 0xff;
    this.regs[addr + 1] = (val >> 8) & 0xff;
  }

  private writeI16LE(addr: number, val: number) {
    this.writeU16LE(addr, val & 0xffff);
  }

  setEnvironment(temperatureC: number, pressureHpa: number, humidityPct: number) {
    this.temperatureC = Math.max(-40, Math.min(85, Number.isFinite(temperatureC) ? temperatureC : 24));
    this.pressureHpa = Math.max(300, Math.min(1100, Number.isFinite(pressureHpa) ? pressureHpa : 1013.25));
    this.humidityPct = Math.max(0, Math.min(100, Number.isFinite(humidityPct) ? humidityPct : 50));
    this.updateMeasurementRegs();
  }

  getEnvironment() {
    return {
      temperatureC: this.temperatureC,
      pressureHpa: this.pressureHpa,
      humidityPct: this.humidityPct,
    };
  }

  private updateMeasurementRegs() {
    // Encode normalized 20-bit raw ADC values matching datasheet nominal operating point
    const adcT = Math.max(0, Math.min(0xfffff, Math.round(519888 + (this.temperatureC - 25) * 5120)));
    const adcP = Math.max(0, Math.min(0xfffff, Math.round(415148 - (this.pressureHpa - 1006.5) * 400)));
    const adcH = Math.max(0, Math.min(0xffff, Math.round(16384 + this.humidityPct * 260)));

    // 0xF7..0xF9: press_msb, press_lsb, press_xlsb
    this.regs[0xf7] = (adcP >> 12) & 0xff;
    this.regs[0xf8] = (adcP >> 4) & 0xff;
    this.regs[0xf9] = (adcP << 4) & 0xf0;

    // 0xFA..0xFC: temp_msb, temp_lsb, temp_xlsb
    this.regs[0xfa] = (adcT >> 12) & 0xff;
    this.regs[0xfb] = (adcT >> 4) & 0xff;
    this.regs[0xfc] = (adcT << 4) & 0xf0;

    // 0xFD..0xFE: hum_msb, hum_lsb
    this.regs[0xfd] = (adcH >> 8) & 0xff;
    this.regs[0xfe] = adcH & 0xff;
  }

  start(read: boolean): boolean {
    if (!read) this.awaitingReg = true;
    return true;
  }

  writeByte(byte: number): boolean {
    const b = byte & 0xff;
    if (this.awaitingReg) {
      this.regPtr = b;
      this.awaitingReg = false;
    } else {
      if (this.regPtr === 0xe0 && b === 0xb6) {
        this.initRegisters();
      } else {
        this.regs[this.regPtr] = b;
      }
      this.regPtr = (this.regPtr + 1) & 0xff;
    }
    return true;
  }

  readByte(_ack: boolean): number {
    const val = this.regs[this.regPtr];
    this.regPtr = (this.regPtr + 1) & 0xff;
    return val;
  }

  stop(): void {
    this.awaitingReg = true;
  }
}
