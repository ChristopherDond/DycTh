export interface RpiPythonPreset {
  id: string;
  name: string;
  code: string;
}

export const RPI_PYTHON_PRESETS: Record<string, RpiPythonPreset> = {
  blinkButton: {
    id: 'rpi-gpiozero-blink',
    name: 'Python: gpiozero LED (GPIO17) + Botão (GPIO27)',
    code: `from gpiozero import LED, Button
import time

led = LED(17)
btn = Button(27)
count = 0

while True:
    if btn.is_pressed:
        led.on()
        print("BTN PRESSED -> LED ON")
    else:
        led.toggle()
        count += 1
        print(f"Tick {count}: LED={led.value}")
    time.sleep(0.25)
`,
  },
  i2cOledImu: {
    id: 'rpi-smbus-i2c',
    name: 'Python: I2C smbus2 (OLED 0x3C + MPU6050 0x68)',
    code: `import smbus2
import time

bus = smbus2.SMBus(1)
# Liga display OLED SSD1306 (0x3C) e desenha barra
bus.write_byte_data(0x3C, 0x00, 0xAF)
bus.write_i2c_block_data(0x3C, 0x40, [0xAA, 0x55, 0xAA, 0x55, 0xFF, 0xFF])
print("OLED SSD1306 inicializado via smbus2")

while True:
    who = bus.read_byte_data(0x68, 0x75)
    accel = bus.read_i2c_block_data(0x68, 0x3B, 6)
    print(f"MPU6050 WHO_AM_I={hex(who)} raw={accel[0]},{accel[2]},{accel[4]}")
    time.sleep(0.5)
`,
  },
  spiRadio: {
    id: 'rpi-spidev-nrf24',
    name: 'Python: spidev (nRF24L01 / MicroSD SPI)',
    code: `import spidev
import time

spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 1000000

# Configura canal 42 no nRF24L01 (W_REGISTER 0x20 | 0x05)
spi.xfer2([0x25, 42])
ch = spi.xfer2([0x05, 0xFF])[1]
print(f"nRF24 canal configurado: {ch}")

seq = 0
while True:
    seq += 1
    spi.xfer2([0xA0, 65, 66, seq])
    print(f"TX RF pacote #{seq}")
    time.sleep(0.5)
`,
  },
  mqttUartGateway: {
    id: 'rpi-mqtt-uart',
    name: 'Python: Gateway MQTT + UART Serial (GPIO14/15)',
    code: `import paho.mqtt.client as mqtt
import serial
import time
from gpiozero import LED

led = LED(17)
ser = serial.Serial("/dev/ttyS0", 9600)

def on_msg(client, userdata, msg):
    print(f"MQTT RX {msg.topic}: {msg.payload}")
    if msg.payload == "ON":
        led.on()
    else:
        led.off()
    ser.write(f"CMD:{msg.payload}\\n")

client = mqtt.Client()
client.on_message = on_msg
client.connect("localhost", 1883)
client.subscribe("dycth/cmd/led")
client.publish("dycth/rpi/status", "ONLINE")

while True:
    if ser.in_waiting > 0:
        line = ser.readline().strip()
        if line != "":
            print(f"UART RX: {line}")
            client.publish("dycth/uart/rx", line)
    time.sleep(0.1)
`,
  },
};
