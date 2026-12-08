import type { I2cDevice } from './i2cBus';

const ACCEL_SENS = [16384, 8192, 4096, 2048];
const GYRO_SENS = [131, 65.5, 32.8, 16.4];

/**
 * MPU6050 6-axis IMU I2C peripheral (default 7-bit address 0x68).
 */
export class Mpu6050Device implements I2cDevice {
  readonly address: number;
  private regs = new Uint8Array(128);
  private regPtr = 0;
  private firstWriteByte = true;
  private reading = false;

  constructor(address = 0x68) {
    this.address = address;
    this.regs[0x75] = 0x68; // WHO_AM_I
    this.setMotion(0, 0, 1.0, 0, 0, 0);
  }

  start(read: boolean): boolean {
    this.reading = read;
    this.firstWriteByte = true;
    return true;
  }

  writeByte(byte: number): boolean {
    if (this.reading) return false;
    const b = byte & 0xff;
    if (this.firstWriteByte) {
      this.regPtr = b & 0x7f;
      this.firstWriteByte = false;
    } else {
      if (this.regPtr !== 0x75) {
        this.regs[this.regPtr] = b;
      }
      this.regPtr = (this.regPtr + 1) & 0x7f;
    }
    return true;
  }

  readByte(_ack: boolean): number {
    const val = this.regs[this.regPtr];
    this.regPtr = (this.regPtr + 1) & 0x7f;
    return val;
  }

  stop() {
    this.firstWriteByte = true;
    this.reading = false;
  }

  setMotion(
    axG: number,
    ayG: number,
    azG: number,
    gxDegS: number,
    gyDegS: number,
    gzDegS: number,
    tempC = 25,
  ) {
    const afs = (this.regs[0x1c] >> 3) & 0x03;
    const gfs = (this.regs[0x1b] >> 3) & 0x03;
    const aScale = ACCEL_SENS[afs];
    const gScale = GYRO_SENS[gfs];

    const writeI16 = (offset: number, raw: number) => {
      const clamped = Math.max(-32768, Math.min(32767, Math.round(raw)));
      this.regs[offset] = (clamped >> 8) & 0xff;
      this.regs[offset + 1] = clamped & 0xff;
    };

    writeI16(0x3b, axG * aScale);
    writeI16(0x3d, ayG * aScale);
    writeI16(0x3f, azG * aScale);
    writeI16(0x41, (tempC - 36.53) * 340);
    writeI16(0x43, gxDegS * gScale);
    writeI16(0x45, gyDegS * gScale);
    writeI16(0x47, gzDegS * gScale);
  }
}
