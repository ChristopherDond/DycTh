import { describe, expect, it } from 'vitest';
import { I2cControllerBridge } from '../../i2c/i2cBus';
import { Mpu6050Device } from '../../i2c/mpu6050';
import { Ssd1306Device } from '../../i2c/ssd1306';
import { VirtualMqttBroker } from '../../iot/mqttBridge';
import { Nrf24RadioDevice, SpiControllerBridge, VirtualRfAir } from '../../spi/spiBus';
import { RpiPythonRunner } from '../rpiPythonRunner';

describe('RpiPythonRunner (cooperative offline Python VM — E6)', () => {
  it('runs gpiozero LED/Button with cooperative time.sleep slicing and print output', () => {
    const code = `
from gpiozero import LED, Button
import time

led = LED(17)
btn = Button(27)
while True:
    if btn.is_pressed:
        led.on()
        print("PRESSED")
    else:
        led.off()
        print("IDLE")
    time.sleep(0.1)
`;
    const runner = new RpiPythonRunner(code);

    const s1 = runner.step(20_000, { GPIO27: { voltage: 0, high: false } }, [], []);
    expect(s1.pins.GPIO17.high).toBe(false);
    expect(s1.serialLines).toContain('IDLE');

    // Advance past 100ms sleep with button pressed
    const s2 = runner.step(100_000, { GPIO27: { voltage: 3.3, high: true } }, [], []);
    expect(s2.pins.GPIO17.high).toBe(true);
    expect(s2.serialLines).toContain('PRESSED');
  });

  it('supports RPi.GPIO PWM, smbus2 I2C (OLED + MPU6050), and spidev (nRF24)', () => {
    const code = `
import RPi.GPIO as GPIO
import smbus2
import spidev

GPIO.setmode(GPIO.BCM)
GPIO.setup(18, GPIO.OUT)
pwm = GPIO.PWM(18, 1000)
pwm.start(50)

bus = smbus2.SMBus(1)
bus.write_byte_data(0x3C, 0x00, 0xAF)
bus.write_i2c_block_data(0x3C, 0x40, [0xAA, 0x55])
who = bus.read_byte_data(0x68, 0x75)
print(f"WHO={hex(who)}")

spi = spidev.SpiDev()
spi.open(0, 0)
spi.xfer2([0x25, 33])
ch = spi.xfer2([0x05, 0xFF])[1]
print(f"RF_CH={ch}")
`;
    const runner = new RpiPythonRunner(code);
    const i2c = new I2cControllerBridge();
    const oled = new Ssd1306Device(0x3c);
    const imu = new Mpu6050Device(0x68);
    i2c.registerDevice(oled);
    i2c.registerDevice(imu);
    runner.attachI2cBridge(i2c);

    const air = new VirtualRfAir();
    const radio = new Nrf24RadioDevice('rf1', air);
    const spi = new SpiControllerBridge();
    spi.registerDevice('GPIO8', radio);
    runner.attachSpiBridge(spi);

    const res = runner.step(10_000, {}, [], []);
    expect(res.pins.GPIO18.outputActive).toBe(true);
    expect(res.pins.GPIO18.duty).toBeCloseTo(0.5, 2);
    expect(res.pins.GPIO18.freqHz).toBe(1000);
    expect(oled.displayOn).toBe(true);
    expect(oled.buffer[0]).toBe(0xaa);
    expect(oled.buffer[1]).toBe(0x55);
    expect(res.serialLines).toContain('WHO=0x68');
    expect(res.serialLines).toContain('RF_CH=33');
    expect(radio.channel).toBe(33);
  });

  it('bridges serial.Serial UART and paho.mqtt.client through VirtualMqttBroker', () => {
    const code = `
import paho.mqtt.client as mqtt
import serial
import time

ser = serial.Serial("/dev/ttyS0", 9600)

def on_msg(client, userdata, msg):
    print(f"GOT:{msg.topic}={msg.payload}")
    ser.write(msg.payload + "\\n")

client = mqtt.Client()
client.on_message = on_msg
client.connect("localhost", 1883)
client.subscribe("dycth/cmd/#")
client.publish("dycth/rpi/boot", "OK")

while True:
    if ser.in_waiting > 0:
        line = ser.readline().strip()
        print(f"SER:{line}")
    time.sleep(0.05)
`;
    const broker = new VirtualMqttBroker();
    const runner = new RpiPythonRunner(code);
    runner.attachMqttBroker(broker);
    const txBytes: number[] = [];
    runner.attachUartTxCallback((txPin, b) => {
      if (txPin === 'GPIO14') txBytes.push(b);
    });

    runner.step(10_000, {}, [], []);
    const bootEvents = broker.drainEvents();
    expect(bootEvents.some((e) => e.topicOrUrl === 'dycth/rpi/boot' && e.payload === 'OK')).toBe(true);

    // Deliver MQTT message from host + UART bytes from peer board
    broker.publishFromHost('dycth/cmd/motor', 'GO');
    for (const ch of 'PING\n') runner.receiveUartByte('GPIO15', ch.charCodeAt(0));

    const res2 = runner.step(60_000, {}, [], []);
    expect(res2.serialLines).toContain('GOT:dycth/cmd/motor=GO');
    expect(res2.serialLines).toContain('SER:PING');
    expect(String.fromCharCode(...txBytes)).toBe('GO\n');
  });

  it('imports local .py helper modules from extraFiles and guards against circular imports (E8)', () => {
    const code = `
import math_utils
from math_utils import scale_pwm

print(f"A={math_utils.FACTOR}")
print(f"B={scale_pwm(15)}")
`;
    const extraFiles = {
      'math_utils.py': `
import math_utils
FACTOR = 4
def scale_pwm(v):
    return v * FACTOR
`,
    };
    const runner = new RpiPythonRunner(code, extraFiles);
    const res = runner.step(10_000, {}, [], []);
    expect(res.serialLines).toEqual(['A=4', 'B=60']);
    expect(res.diagnostics.some((d) => d.includes('Import circular'))).toBe(true);
  });
});
