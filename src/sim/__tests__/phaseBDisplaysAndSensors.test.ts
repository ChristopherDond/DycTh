import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { solveCircuit } from '../circuitSolver';
import {
  buildDs18b20Scratchpad,
  getNeoPixelLedCount,
  Hx711Device,
  quantizeDht11,
  Tm1637Decoder,
} from '../digitalLogic';
import { Bme280Device } from '../i2c/bme280';
import { Lcd1602Device } from '../i2c/lcd1602';
import { Ili9341SpiDevice, Max7219SpiDevice, Mfrc522SpiDevice } from '../spi/phaseBSpiDevices';

const mkComp = (
  id: string,
  type: PlacedComponent['type'],
  props?: PlacedComponent['props'],
): PlacedComponent => ({
  id,
  type,
  label: id,
  position: [0, 0, 0],
  rotationY: 0,
  props,
});

const mkWire = (
  id: string,
  fromComponentId: string,
  fromPinId: string,
  toComponentId: string,
  toPinId: string,
): WireConnection => ({
  id,
  fromComponentId,
  fromPinId,
  toComponentId,
  toPinId,
  color: '#38bdf8',
});

describe('Phase B1 & B2: Displays, Addressable LEDs & Kit/IoT Sensors', () => {
  it('B1: NeoPixel layouts, MAX7219 daisy-chain SPI, TM1637 2-wire, LCD 20x4, and ILI9341 color TFT', () => {
    expect(getNeoPixelLedCount('single')).toBe(1);
    expect(getNeoPixelLedCount('ring_12')).toBe(12);
    expect(getNeoPixelLedCount('ring_16')).toBe(16);
    expect(getNeoPixelLedCount('strip_8')).toBe(8);
    expect(getNeoPixelLedCount('matrix_4x4')).toBe(16);

    // MAX7219 SPI + daisy-chain passthrough
    const m1 = new Max7219SpiDevice('m1');
    const m2 = new Max7219SpiDevice('m2');
    m1.attachDownstream(m2);
    m1.setChipSelect(true);
    // First pair goes to downstream m2 (row 1 = 0xAA), second pair stays in m1 (row 1 = 0x55)
    m1.transferByte(0x01);
    m1.transferByte(0xaa);
    m1.transferByte(0x01);
    m1.transferByte(0x55);
    m1.setChipSelect(false);
    expect(m1.getState().rows[0]).toBe(0x55);
    expect(m2.getState().rows[0]).toBe(0xaa);

    // TM1637 2-wire protocol decoding
    const tm = new Tm1637Decoder();
    const sendByte = (val: number) => {
      for (let bit = 0; bit < 8; bit++) {
        const d = ((val >> bit) & 1) !== 0;
        tm.step(false, d);
        tm.step(true, d);
      }
      // ACK clock
      tm.step(false, false);
      tm.step(true, false);
    };
    tm.step(true, true);
    tm.step(true, false); // START
    sendByte(0xc0); // Address 0
    sendByte(0x3f); // '0'
    sendByte(0x06); // '1'
    tm.step(false, false);
    tm.step(true, false);
    tm.step(true, true); // STOP
    expect(tm.getState().digits.slice(0, 2)).toEqual([0x3f, 0x06]);

    // LCD 20x4 I2C
    const lcd20 = new Lcd1602Device(0x27, 20, 4);
    lcd20.setLines('Line 1', 'Line 2', 'Line 3', 'Line 4');
    const st20 = lcd20.getState();
    expect(st20.rows).toBe(4);
    expect(st20.cols).toBe(20);
    expect(st20.lines.map((l) => l.trim())).toEqual(['Line 1', 'Line 2', 'Line 3', 'Line 4']);

    // ILI9341 color SPI TFT RGB565 pixel write
    const tft = new Ili9341SpiDevice('tft1');
    tft.setDataCommand(false);
    tft.transferByte(0x2a); // CASET
    tft.setDataCommand(true);
    [0, 0, 0, 20].forEach((b) => tft.transferByte(b));
    tft.setDataCommand(false);
    tft.transferByte(0x2b); // PASET
    tft.setDataCommand(true);
    [0, 0, 0, 20].forEach((b) => tft.transferByte(b));
    tft.setDataCommand(false);
    tft.transferByte(0x2c); // RAMWR
    tft.setDataCommand(true);
    // Pure red RGB565 = 0xF800
    tft.transferByte(0xf8);
    tft.transferByte(0x00);
    const tftState = tft.getState();
    expect(tftState.rgb[0]).toBe(248);
    expect(tftState.rgb[1]).toBe(0);
    expect(tftState.rgb[2]).toBe(0);
  });

  it('B1: solves 7-segment 1-digit and 4-digit multiplexed displays in circuitSolver', () => {
    const comps: PlacedComponent[] = [
      mkComp('bat', 'battery_5v'),
      mkComp('seg1', 'seven_seg_1'),
      mkComp('seg4', 'seven_seg_4'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'bat', 'GND', 'seg1', 'COM'),
      mkWire('w2', 'bat', 'VCC', 'seg1', 'A'),
      mkWire('w3', 'bat', 'VCC', 'seg1', 'B'),
      mkWire('w4', 'bat', 'VCC', 'seg4', 'G'),
      mkWire('w5', 'bat', 'GND', 'seg4', 'D2'),
    ];
    const solved = solveCircuit(comps, wires);
    expect(solved.sevenSegStates?.seg1).toEqual([0b00000011]); // A + B lit
    expect(solved.sevenSegStates?.seg4).toEqual([0, 0b01000000, 0, 0]); // G lit only on digit 2
  });

  it('B2: DHT11, DS18B20 One-Wire, BME280 I2C, PIR, MQ-2, Soil Moisture, RFID MFRC522 SPI, and HX711', () => {
    // DHT11 integer quantization
    expect(quantizeDht11(26.7, 88.4)).toEqual({ temperatureC: 27, humidityPct: 88 });
    expect(quantizeDht11(75, 10)).toEqual({ temperatureC: 50, humidityPct: 20 });

    // DS18B20 scratchpad 12-bit + CRC-8
    const pad = buildDs18b20Scratchpad(25.5);
    expect(pad).toHaveLength(9);
    const raw16 = pad[0] | (pad[1] << 8);
    expect(raw16 / 16).toBeCloseTo(25.5, 4);

    // BME280 I2C Chip ID (0xD0 = 0x60) & measurement burst
    const bme = new Bme280Device(0x76);
    bme.setEnvironment(28, 1005, 65);
    bme.start(false);
    bme.writeByte(0xd0);
    bme.start(true);
    expect(bme.readByte(false)).toBe(0x60);
    bme.stop();

    // RFID MFRC522 SPI version & virtual tag UID
    const rfid = new Mfrc522SpiDevice('rfid1');
    rfid.setVirtualTag(true, 'AA BB CC DD');
    rfid.setChipSelect(true);
    rfid.transferByte((0x37 << 1) | 0x80);
    expect(rfid.transferByte(0x00)).toBe(0x92);
    rfid.setChipSelect(false);
    rfid.setChipSelect(true);
    rfid.transferByte((0x09 << 1) | 0x80); // FIFODataReg
    const uid = [
      rfid.transferByte((0x09 << 1) | 0x80),
      rfid.transferByte((0x09 << 1) | 0x80),
      rfid.transferByte((0x09 << 1) | 0x80),
      rfid.transferByte(0x00),
    ];
    expect(uid).toEqual([0xaa, 0xbb, 0xcc, 0xdd]);

    // HX711 24-bit clock-out
    const hx = new Hx711Device();
    hx.setWeightGrams(100);
    let readVal = 0;
    for (let i = 0; i < 24; i++) {
      hx.step(false);
      const bit = hx.step(true);
      readVal = (readVal << 1) | (bit ? 1 : 0);
    }
    expect(readVal).toBe(hx.getRawCounts());
    expect(readVal).toBe(42000);

    // PIR, MQ-2, Soil Moisture, BME280 & DHT11 integrated in circuitSolver
    const comps: PlacedComponent[] = [
      mkComp('uno', 'arduino_uno'),
      mkComp('pir', 'pir_sensor', { motionDetected: true }),
      mkComp('mq2', 'mq2_gas', { gasPpm: 500 }),
      mkComp('soil', 'soil_moisture', { soilMoisturePct: 20, soilSensorMode: 'capacitive' }),
      mkComp('dht', 'dht11', { temperatureC: 23.6, humidityPct: 61.2 }),
      mkComp('bme', 'bme280', { temperatureC: 25, pressureHpa: 1010, humidityPct: 55 }),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'uno', '5V', 'pir', 'VCC'),
      mkWire('w2', 'uno', 'GND', 'pir', 'GND'),
      mkWire('w3', 'pir', 'OUT', 'uno', 'D2'),
      mkWire('w4', 'uno', '5V', 'mq2', 'VCC'),
      mkWire('w5', 'uno', 'GND', 'mq2', 'GND'),
      mkWire('w6', 'mq2', 'AO', 'uno', 'A0'),
      mkWire('w7', 'mq2', 'DO', 'uno', 'D3'),
      mkWire('w8', 'uno', '5V', 'soil', 'VCC'),
      mkWire('w9', 'uno', 'GND', 'soil', 'GND'),
      mkWire('w10', 'soil', 'AO', 'uno', 'A1'),
      mkWire('w11', 'uno', '5V', 'dht', 'VCC'),
      mkWire('w12', 'uno', 'GND', 'dht', 'GND'),
      mkWire('w13', 'dht', 'DATA', 'uno', 'D4'),
      mkWire('w14', 'uno', '5V', 'bme', 'VCC'),
      mkWire('w15', 'uno', 'GND', 'bme', 'GND'),
      mkWire('w16', 'bme', 'SDA', 'uno', 'A4'),
      mkWire('w17', 'bme', 'SCL', 'uno', 'A5'),
    ];
    const solved = solveCircuit(comps, wires);
    expect(solved.mcuInputs.uno.D2.high).toBe(true);
    expect(solved.mcuInputs.uno.A0.voltage).toBeCloseTo(2.5, 2);
    expect(solved.mcuInputs.uno.D3.high).toBe(true);
    expect(solved.mcuInputs.uno.A1.voltage).toBeCloseTo(4.0, 2); // capacitive: 1 - 0.2 = 0.8 * 5V
    expect(solved.dht22Bindings[0]).toMatchObject({ sensorId: 'dht', temperatureC: 24, humidityPct: 61, powered: true });
    expect(solved.i2cBindings).toContainEqual(
      expect.objectContaining({ deviceId: 'bme', deviceType: 'bme280', address: 0x76, powered: true }),
    );
  });
});
