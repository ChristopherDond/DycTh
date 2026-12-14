export interface SpiDevice {
  readonly id: string;
  readonly type: 'microsd_module' | 'nrf24_radio' | 'max7219_matrix' | 'tft_ili9341' | 'rfid_mfrc522';
  setChipSelect(selected: boolean): void;
  transferByte(mosiByte: number): number;
  reset(): void;
}

/**
 * Shared byte-level SPI controller bridge routed from AVR AVRSPI, RP2040 RPSPI,
 * ESP32 spiTransfer hooks, and Raspberry Pi Python spidev.
 */
export class SpiControllerBridge {
  private entries: Array<{ csPin: string; device: SpiDevice; selected: boolean }> = [];

  registerDevice(csPin: string, device: SpiDevice) {
    const existing = this.entries.find((e) => e.device.id === device.id);
    if (existing) {
      existing.csPin = csPin;
      return;
    }
    this.entries.push({ csPin, device, selected: false });
  }

  clearDevices() {
    for (const e of this.entries) e.device.setChipSelect(false);
    this.entries = [];
  }

  hasDevices(): boolean {
    return this.entries.length > 0;
  }

  /** Chip-select pins are active-LOW on standard SPI peripherals. */
  setPinLevel(pinId: string, high: boolean) {
    for (const entry of this.entries) {
      if (entry.csPin === pinId) {
        const nextSel = !high;
        if (entry.selected !== nextSel) {
          entry.selected = nextSel;
          entry.device.setChipSelect(nextSel);
        }
      }
    }
  }

  transferByte(mosiByte: number): number {
    const b = mosiByte & 0xff;
    const active = this.entries.find((e) => e.selected);
    if (active) {
      return active.device.transferByte(b) & 0xff;
    }
    // Single-device convenience when CS is tied low or managed implicitly by host API
    if (this.entries.length === 1) {
      return this.entries[0].device.transferByte(b) & 0xff;
    }
    return 0xff;
  }

  /** Performs a full CS-asserted multi-byte transfer (used by Python spidev.xfer2). */
  transferBuffer(tx: Uint8Array | number[], csPin?: string): number[] {
    const target =
      (csPin ? this.entries.find((e) => e.csPin === csPin) : undefined) ??
      this.entries.find((e) => e.selected) ??
      this.entries[0];
    if (!target) {
      return Array.from(tx, () => 0xff);
    }
    const prevSel = target.selected;
    if (!prevSel) {
      target.selected = true;
      target.device.setChipSelect(true);
    }
    const rx: number[] = [];
    for (let i = 0; i < tx.length; i++) {
      rx.push(target.device.transferByte(tx[i] & 0xff) & 0xff);
    }
    if (!prevSel) {
      target.selected = false;
      target.device.setChipSelect(false);
    }
    return rx;
  }
}

/**
 * In-memory MicroSD SPI card supporting standard SPI mode commands
 * (CMD0, CMD8, CMD55+ACMD41, CMD17 read block, CMD24 write block) plus a virtual file store.
 */
export class MicroSdSpiDevice implements SpiDevice {
  readonly type = 'microsd_module' as const;
  readonly id: string;

  private blocks = new Map<number, Uint8Array>();
  private files = new Map<string, string>();
  private initialized = false;
  private appCmdPending = false;
  private cmdBuf: number[] = [];
  private txQueue: number[] = [];
  private writeState: { blockAddr: number; waitingToken: boolean; data: number[] } | null = null;

  constructor(id: string) {
    this.id = id;
  }

  reset() {
    this.initialized = false;
    this.appCmdPending = false;
    this.cmdBuf = [];
    this.txQueue = [];
    this.writeState = null;
  }

  setChipSelect(selected: boolean) {
    if (!selected) {
      this.cmdBuf = [];
      this.txQueue = [];
      this.writeState = null;
    }
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  writeFile(path: string, content: string) {
    this.files.set(path, content);
  }

  readFile(path: string): string | undefined {
    return this.files.get(path);
  }

  listFiles(): string[] {
    return Array.from(this.files.keys()).sort();
  }

  readBlock(blockAddr: number): Uint8Array {
    return this.blocks.get(blockAddr) ?? new Uint8Array(512);
  }

  writeBlock(blockAddr: number, data: Uint8Array) {
    const copy = new Uint8Array(512);
    copy.set(data.subarray(0, 512));
    this.blocks.set(blockAddr, copy);
  }

  transferByte(mosiByte: number): number {
    if (this.txQueue.length > 0 && mosiByte === 0xff) {
      return this.txQueue.shift()!;
    }

    // Handle active CMD24 block payload write
    if (this.writeState) {
      if (this.writeState.waitingToken) {
        if (mosiByte === 0xfe) {
          this.writeState.waitingToken = false;
        }
        return 0xff;
      }
      this.writeState.data.push(mosiByte);
      if (this.writeState.data.length === 514) {
        // 512 data bytes + 2 CRC bytes
        this.writeBlock(this.writeState.blockAddr, new Uint8Array(this.writeState.data.slice(0, 512)));
        this.writeState = null;
        return 0x05; // Data accepted token
      }
      return 0xff;
    }

    // Command frame starts with 01xxxxxx (0x40..0x7F)
    if (this.cmdBuf.length === 0) {
      if ((mosiByte & 0xc0) === 0x40) {
        this.cmdBuf.push(mosiByte);
      }
      return this.txQueue.length > 0 ? this.txQueue.shift()! : 0xff;
    }

    this.cmdBuf.push(mosiByte);
    if (this.cmdBuf.length < 6) {
      return 0xff;
    }

    const cmd = this.cmdBuf[0] & 0x3f;
    const arg =
      ((this.cmdBuf[1] << 24) | (this.cmdBuf[2] << 16) | (this.cmdBuf[3] << 8) | this.cmdBuf[4]) >>> 0;
    this.cmdBuf = [];

    if (cmd === 0) {
      // CMD0: GO_IDLE_STATE
      this.initialized = false;
      this.appCmdPending = false;
      this.txQueue = [0x01];
    } else if (cmd === 8) {
      // CMD8: SEND_IF_COND (echo voltage + check pattern)
      this.txQueue = [0x01, 0x00, 0x00, 0x01, arg & 0xff];
    } else if (cmd === 55) {
      // CMD55: APP_CMD
      this.appCmdPending = true;
      this.txQueue = [this.initialized ? 0x00 : 0x01];
    } else if (cmd === 41 && this.appCmdPending) {
      // ACMD41: SD_SEND_OP_COND
      this.appCmdPending = false;
      this.initialized = true;
      this.txQueue = [0x00];
    } else if (cmd === 17) {
      // CMD17: READ_SINGLE_BLOCK
      const blk = this.readBlock(arg);
      this.txQueue = [0x00, 0xfe, ...blk, 0xff, 0xff];
    } else if (cmd === 24) {
      // CMD24: WRITE_BLOCK
      this.txQueue = [0x00];
      this.writeState = { blockAddr: arg, waitingToken: true, data: [] };
    } else {
      this.appCmdPending = false;
      this.txQueue = [this.initialized ? 0x00 : 0x01];
    }

    return 0xff;
  }
}

/**
 * Virtual 2.4 GHz RF medium connecting all nRF24L01 radios on the workbench.
 */
export class VirtualRfAir {
  private radios = new Set<Nrf24RadioDevice>();
  public packetCount = 0;

  register(radio: Nrf24RadioDevice) {
    this.radios.add(radio);
  }

  unregister(radio: Nrf24RadioDevice) {
    this.radios.delete(radio);
  }

  clear() {
    this.radios.clear();
    this.packetCount = 0;
  }

  broadcast(sender: Nrf24RadioDevice, channel: number, payload: Uint8Array) {
    this.packetCount++;
    for (const radio of this.radios) {
      if (radio !== sender && radio.channel === channel) {
        radio.deliverPacket(payload);
      }
    }
  }
}

/**
 * nRF24L01 2.4 GHz SPI transceiver supporting register R/W, TX/RX payloads, and VirtualRfAir broadcast.
 */
export class Nrf24RadioDevice implements SpiDevice {
  readonly type = 'nrf24_radio' as const;
  readonly id: string;

  private air: VirtualRfAir;
  private regs = new Uint8Array(0x1e);
  private rxFifo: Uint8Array[] = [];
  private activeCmd: {
    op: 'r_reg' | 'w_reg' | 'r_rx' | 'w_tx';
    reg: number;
    buf: number[];
    rxPacket?: Uint8Array;
    idx: number;
  } | null = null;

  constructor(id: string, air: VirtualRfAir) {
    this.id = id;
    this.air = air;
    this.reset();
    this.air.register(this);
  }

  reset() {
    this.regs.fill(0);
    this.regs[0x00] = 0x08; // CONFIG
    this.regs[0x05] = 0x02; // RF_CH default channel 2
    this.regs[0x07] = 0x0e; // STATUS (RX FIFO empty)
    this.regs[0x17] = 0x11; // FIFO_STATUS (TX_EMPTY | RX_EMPTY)
    this.rxFifo = [];
    this.activeCmd = null;
  }

  get channel(): number {
    return this.regs[0x05] & 0x7f;
  }

  get rxQueueLength(): number {
    return this.rxFifo.length;
  }

  deliverPacket(payload: Uint8Array) {
    if (this.rxFifo.length >= 3) this.rxFifo.shift();
    this.rxFifo.push(new Uint8Array(payload));
    this.regs[0x07] |= 0x40; // RX_DR flag
    this.regs[0x17] &= ~0x01; // clear RX_EMPTY
  }

  setChipSelect(selected: boolean) {
    if (!selected && this.activeCmd) {
      if (this.activeCmd.op === 'w_tx' && this.activeCmd.buf.length > 0) {
        this.air.broadcast(this, this.channel, new Uint8Array(this.activeCmd.buf));
        this.regs[0x07] |= 0x20; // TX_DS flag
      }
      this.activeCmd = null;
    }
  }

  transferByte(mosiByte: number): number {
    const status = this.regs[0x07];

    if (!this.activeCmd) {
      if (mosiByte === 0xff) {
        return status; // NOP
      }
      if (mosiByte === 0xe1) {
        // FLUSH_TX
        return status;
      }
      if (mosiByte === 0xe2) {
        // FLUSH_RX
        this.rxFifo = [];
        this.regs[0x17] |= 0x01;
        this.regs[0x07] &= ~0x40;
        return status;
      }
      if ((mosiByte & 0xe0) === 0x00) {
        // R_REGISTER
        this.activeCmd = { op: 'r_reg', reg: mosiByte & 0x1f, buf: [], idx: 0 };
        return status;
      }
      if ((mosiByte & 0xe0) === 0x20) {
        // W_REGISTER
        this.activeCmd = { op: 'w_reg', reg: mosiByte & 0x1f, buf: [], idx: 0 };
        return status;
      }
      if (mosiByte === 0x61) {
        // R_RX_PAYLOAD
        const pkt = this.rxFifo.shift() ?? new Uint8Array(0);
        if (this.rxFifo.length === 0) {
          this.regs[0x17] |= 0x01;
        }
        this.activeCmd = { op: 'r_rx', reg: 0, buf: [], rxPacket: pkt, idx: 0 };
        return status;
      }
      if (mosiByte === 0xa0) {
        // W_TX_PAYLOAD
        this.activeCmd = { op: 'w_tx', reg: 0, buf: [], idx: 0 };
        return status;
      }
      return status;
    }

    if (this.activeCmd.op === 'r_reg') {
      const reg = this.activeCmd.reg;
      this.activeCmd = null;
      return reg < this.regs.length ? this.regs[reg] : 0;
    }
    if (this.activeCmd.op === 'w_reg') {
      const reg = this.activeCmd.reg;
      if (reg === 0x07) {
        // Writing 1 bits to STATUS clears IRQ flags
        this.regs[0x07] &= ~(mosiByte & 0x70);
      } else if (reg < this.regs.length) {
        this.regs[reg] = mosiByte & 0xff;
      }
      this.activeCmd = null;
      return status;
    }
    if (this.activeCmd.op === 'r_rx') {
      const pkt = this.activeCmd.rxPacket;
      const val = pkt && this.activeCmd.idx < pkt.length ? pkt[this.activeCmd.idx] : 0;
      this.activeCmd.idx++;
      return val;
    }
    if (this.activeCmd.op === 'w_tx') {
      this.activeCmd.buf.push(mosiByte & 0xff);
      return status;
    }

    return 0xff;
  }
}
