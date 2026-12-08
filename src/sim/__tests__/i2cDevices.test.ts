import { describe, expect, it } from 'vitest';
import { I2cControllerBridge } from '../i2c/i2cBus';
import { Mpu6050Device } from '../i2c/mpu6050';
import { Ssd1306Device } from '../i2c/ssd1306';

describe('I2C bus & peripheral devices', () => {
  it('routes transactions by 7-bit address and NACKs missing devices', () => {
    const bus = new I2cControllerBridge();
    const oled = new Ssd1306Device();
    bus.registerDevice(oled);

    expect(bus.start(0x3c, false)).toBe(true);
    bus.stop();
    expect(bus.start(0x50, false)).toBe(false);
    expect(bus.writeByte(0x00)).toBe(false);
  });

  it('decodes SSD1306 commands and writes 128x64 GDDRAM pixels', () => {
    const bus = new I2cControllerBridge();
    const oled = new Ssd1306Device();
    bus.registerDevice(oled);

    // Command transaction: horizontal addressing, col 10..12, page 2..2, display ON
    expect(bus.start(0x3c, false)).toBe(true);
    for (const b of [0x00, 0x20, 0x00, 0x21, 10, 12, 0x22, 2, 2, 0xaf]) {
      expect(bus.writeByte(b)).toBe(true);
    }
    bus.stop();
    expect(oled.displayOn).toBe(true);

    // Data transaction: 3 vertical stripe bytes
    expect(bus.start(0x3c, false)).toBe(true);
    for (const b of [0x40, 0xff, 0x0f, 0xa5]) {
      expect(bus.writeByte(b)).toBe(true);
    }
    bus.stop();

    const frame = oled.getFrameIfDirty();
    expect(frame).not.toBeNull();
    expect(frame![2 * 128 + 10]).toBe(0xff);
    expect(frame![2 * 128 + 11]).toBe(0x0f);
    expect(frame![2 * 128 + 12]).toBe(0xa5);
    expect(oled.getFrameIfDirty()).toBeNull();
  });

  it('serves MPU6050 WHO_AM_I and burst accel/gyro registers from live motion', () => {
    const bus = new I2cControllerBridge();
    const imu = new Mpu6050Device();
    imu.setMotion(0, 0, 1.0, 45, -30, 0);
    bus.registerDevice(imu);

    // Read WHO_AM_I (0x75)
    expect(bus.start(0x68, false)).toBe(true);
    expect(bus.writeByte(0x75)).toBe(true);
    expect(bus.start(0x68, true)).toBe(true);
    expect(bus.readByte(false)).toBe(0x68);
    bus.stop();

    // Burst read accel + temp + gyro starting at 0x3B (14 bytes)
    expect(bus.start(0x68, false)).toBe(true);
    expect(bus.writeByte(0x3b)).toBe(true);
    expect(bus.start(0x68, true)).toBe(true);
    const bytes: number[] = [];
    for (let i = 0; i < 14; i++) {
      bytes.push(bus.readByte(i < 13));
    }
    bus.stop();

    const dv = new DataView(new Uint8Array(bytes).buffer);
    expect(dv.getInt16(0, false)).toBe(0);      // ax
    expect(dv.getInt16(2, false)).toBe(0);      // ay
    expect(dv.getInt16(4, false)).toBe(16384);  // az = +1g
    expect(dv.getInt16(8, false)).toBeCloseTo(Math.round(45 * 131), -1); // gx
    expect(dv.getInt16(10, false)).toBeCloseTo(Math.round(-30 * 131), -1); // gy
  });
});
