import { describe, expect, it } from 'vitest';
import { MicroSdSpiDevice, Nrf24RadioDevice, SpiControllerBridge, VirtualRfAir } from '../spi/spiBus';

describe('SPI Bus, MicroSD, and nRF24L01 (E6)', () => {
  it('initializes MicroSdSpiDevice (CMD0/CMD8/CMD55+ACMD41) and reads/writes 512-byte blocks', () => {
    const bridge = new SpiControllerBridge();
    const sd = new MicroSdSpiDevice('sd1');
    bridge.registerDevice('D10', sd);

    const sendCmd = (cmd: number, arg = 0, crc = 0x95) => {
      bridge.transferByte(0x40 | cmd);
      bridge.transferByte((arg >>> 24) & 0xff);
      bridge.transferByte((arg >>> 16) & 0xff);
      bridge.transferByte((arg >>> 8) & 0xff);
      bridge.transferByte(arg & 0xff);
      bridge.transferByte(crc);
      return bridge.transferByte(0xff);
    };

    bridge.setPinLevel('D10', false); // CS LOW
    expect(sendCmd(0, 0, 0x95)).toBe(0x01); // IDLE
    expect(sendCmd(8, 0x1aa, 0x87)).toBe(0x01);
    const r7 = [bridge.transferByte(0xff), bridge.transferByte(0xff), bridge.transferByte(0xff), bridge.transferByte(0xff)];
    expect(r7).toEqual([0x00, 0x00, 0x01, 0xaa]);

    expect(sendCmd(55, 0)).toBe(0x01);
    expect(sendCmd(41, 0x40000000)).toBe(0x00);
    expect(sd.isInitialized).toBe(true);

    // CMD24 write block 3
    expect(sendCmd(24, 3)).toBe(0x00);
    bridge.transferByte(0xfe); // start block token
    for (let i = 0; i < 512; i++) {
      bridge.transferByte(i === 0 ? 0xde : i === 1 ? 0xad : i & 0xff);
    }
    bridge.transferByte(0xff); // CRC1
    expect(bridge.transferByte(0xff)).toBe(0x05); // accepted

    // CMD17 read block 3
    expect(sendCmd(17, 3)).toBe(0x00);
    expect(bridge.transferByte(0xff)).toBe(0xfe);
    const b0 = bridge.transferByte(0xff);
    const b1 = bridge.transferByte(0xff);
    expect([b0, b1]).toEqual([0xde, 0xad]);

    sd.writeFile('log.txt', 'hello-sd');
    expect(sd.readFile('log.txt')).toBe('hello-sd');
    expect(sd.listFiles()).toEqual(['log.txt']);
    bridge.setPinLevel('D10', true);
  });

  it('exchanges wireless packets between two nRF24L01 radios on the same channel and isolates other channels', () => {
    const air = new VirtualRfAir();
    const txRadio = new Nrf24RadioDevice('rf_tx', air);
    const rxRadio = new Nrf24RadioDevice('rf_rx', air);
    const otherRadio = new Nrf24RadioDevice('rf_other', air);

    const txBus = new SpiControllerBridge();
    const rxBus = new SpiControllerBridge();
    const otherBus = new SpiControllerBridge();
    txBus.registerDevice('CS1', txRadio);
    rxBus.registerDevice('CS2', rxRadio);
    otherBus.registerDevice('CS3', otherRadio);

    // Tune tx & rx to channel 42, other to channel 7
    txBus.transferBuffer([0x25, 42], 'CS1');
    rxBus.transferBuffer([0x25, 42], 'CS2');
    otherBus.transferBuffer([0x25, 7], 'CS3');

    expect(txBus.transferBuffer([0x05, 0xff], 'CS1')[1]).toBe(42);
    expect(rxRadio.channel).toBe(42);

    // Send 4-byte payload via W_TX_PAYLOAD (0xA0)
    txBus.transferBuffer([0xa0, 0x48, 0x49, 0x21, 0x00], 'CS1');

    expect(air.packetCount).toBe(1);
    expect(rxRadio.rxQueueLength).toBe(1);
    expect(otherRadio.rxQueueLength).toBe(0);

    // STATUS bit 6 (RX_DR) should be set on rxRadio
    const status = rxBus.transferBuffer([0xff], 'CS2')[0];
    expect((status & 0x40) !== 0).toBe(true);

    // Read RX payload via R_RX_PAYLOAD (0x61)
    const rx = rxBus.transferBuffer([0x61, 0xff, 0xff, 0xff, 0xff], 'CS2');
    expect(rx.slice(1)).toEqual([0x48, 0x49, 0x21, 0x00]);
    expect(rxRadio.rxQueueLength).toBe(0);
  });
});
