export interface I2cDevice {
  readonly address: number;
  start(read: boolean): boolean;
  writeByte(byte: number): boolean;
  readByte(ack: boolean): number;
  stop(): void;
}

/**
 * Shared byte-level I2C controller bridge routed from AVR TWI, RP2040 RPI2C, and ESP32 Wire hooks.
 */
export class I2cControllerBridge {
  private devices = new Map<number, I2cDevice>();
  private activeDevice: I2cDevice | null = null;

  registerDevice(device: I2cDevice) {
    this.devices.set(device.address & 0x7f, device);
  }

  clearDevices() {
    this.devices.clear();
    this.activeDevice = null;
  }

  hasDevices(): boolean {
    return this.devices.size > 0;
  }

  start(address: number, read: boolean): boolean {
    const dev = this.devices.get(address & 0x7f);
    if (!dev || !dev.start(read)) {
      this.activeDevice = null;
      return false;
    }
    this.activeDevice = dev;
    return true;
  }

  writeByte(byte: number): boolean {
    return this.activeDevice ? this.activeDevice.writeByte(byte & 0xff) : false;
  }

  readByte(ack: boolean): number {
    return this.activeDevice ? this.activeDevice.readByte(ack) & 0xff : 0xff;
  }

  stop() {
    this.activeDevice?.stop();
    this.activeDevice = null;
  }
}
