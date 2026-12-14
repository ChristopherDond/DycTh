import * as THREE from 'three';
import type { ComponentDefinition, ComponentType } from '../../catalog/components';

const cache = new Map<string, THREE.CanvasTexture>();
const silkSpecCache = new Map<ComponentType, GlbSilkOverlaySpec>();

function makeTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

export function getUnoSilkTexture(): THREE.CanvasTexture {
  return makeTexture('uno-pcb', 1024, 680, (ctx, w, h) => {
    // Classic Arduino teal-blue solder mask
    ctx.fillStyle = '#006f8c';
    ctx.fillRect(0, 0, w, h);

    // Subtle darker PCB traces
    ctx.strokeStyle = '#005b73';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      const x = 135 + i * 56;
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, 220);
      ctx.lineTo(520, 340);
      ctx.stroke();
    }

    // Silkscreen border & branding
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px monospace';
    ctx.fillText('UNO', 520, 200);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('ARDUINO COMPATIBLE', 515, 232);
    ctx.font = 'bold 18px monospace';
    ctx.fillText('DIGITAL (PWM~)', 320, 96);
    ctx.fillText('POWER', 220, 560);
    ctx.fillText('ANALOG IN', 620, 560);

    // Top pin numbers (GND, 13..0)
    const topLabels = ['GND', '13', '12', '~11', '~10', '~9', '8', '7', '~6', '~5', '4', '~3', '2', 'TX1', 'RX0'];
    ctx.font = 'bold 17px monospace';
    topLabels.forEach((lbl, i) => {
      const x = 68 + i * 58;
      ctx.save();
      ctx.translate(x, 62);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(lbl, -36, 5);
      ctx.restore();
    });

    // Bottom labels
    const botLabels = [
      { x: 245, t: '3V3' },
      { x: 305, t: '5V' },
      { x: 365, t: 'GND' },
      { x: 560, t: 'A0' },
      { x: 622, t: 'A1' },
      { x: 684, t: 'A2' },
      { x: 746, t: 'A3' },
      { x: 808, t: 'A4' },
      { x: 870, t: 'A5' },
    ];
    botLabels.forEach(({ x, t }) => {
      ctx.fillText(t, x - 14, 620);
    });

    // LED markers
    ctx.font = 'bold 16px monospace';
    ctx.fillText('L', 330, 155);
    ctx.fillText('ON', 855, 420);
  });
}

export function getPicoSilkTexture(): THREE.CanvasTexture {
  return makeTexture('pico-pcb', 1024, 380, (ctx, w, h) => {
    ctx.fillStyle = '#0f6a3b';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#0b522e';
    ctx.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const x = 140 + i * 50;
      ctx.beginPath();
      ctx.moveTo(x, 38);
      ctx.lineTo(512, 190);
      ctx.lineTo(x, h - 38);
      ctx.stroke();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Raspberry Pi Pico', 575, 198);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('BOOTSEL', 240, 232);
    ctx.fillText('LED', 182, 95);

    ctx.font = 'bold 14px monospace';
    for (let i = 0; i < 16; i++) {
      ctx.fillText(`GP${i}`, 132 + i * 50, 56);
    }
    ctx.fillText('GND', 935, 56);

    for (let i = 0; i < 13; i++) {
      ctx.fillText(`${16 + i}`, 136 + i * 50, h - 42);
    }
    ctx.fillText('3V3', 790, h - 42);
    ctx.fillText('VBUS', 862, h - 42);
    ctx.fillText('GND', 935, h - 42);
  });
}

export function getEsp32SilkTexture(): THREE.CanvasTexture {
  return makeTexture('esp32-pcb', 1024, 420, (ctx, w, h) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(140 + i * 58, 40);
      ctx.lineTo(520, 210);
      ctx.stroke();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('ESP32 DEVKIT V1', 210, 215);
    ctx.font = 'bold 15px monospace';
    ctx.fillText('EN', 110, 115);
    ctx.fillText('BOOT', 110, 320);

    const topPins = ['2', '4', '5', '12', '13', '14', '15', '16', '17', '18', '19', '21', '3V3', 'GND'];
    ctx.font = 'bold 14px monospace';
    topPins.forEach((p, i) => ctx.fillText(p, 138 + i * 58, 56));

    const botPins = ['22', '23', '25', '26', '27', '32', '33', '34', '35', 'VIN', 'GND'];
    botPins.forEach((p, i) => ctx.fillText(p, 138 + i * 64, h - 42));
  });
}

export function getEsp32ShieldTexture(): THREE.CanvasTexture {
  return makeTexture('esp32-shield', 512, 384, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#cbd5e1');
    grad.addColorStop(0.5, '#e2e8f0');
    grad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('ESP-WROOM-32', 110, 175);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Wi-Fi + BLE MCU', 155, 225);
  });
}

export function getBreadboardTopTexture(): THREE.CanvasTexture {
  return makeTexture('breadboard-top', 1024, 420, (ctx, w, h) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, h);

    // Subtle plastic bevel lines
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Top & bottom rail stripes
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(40, 22, w - 80, 5);
    ctx.fillRect(40, h - 72, w - 80, 5);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(40, 68, w - 80, 5);
    ctx.fillRect(40, h - 27, w - 80, 5);

    // Plus / Minus signs
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = '#dc2626';
    ctx.fillText('+', 18, 35);
    ctx.fillText('+', 18, h - 62);
    ctx.fillStyle = '#2563eb';
    ctx.fillText('-', 18, 74);
    ctx.fillText('-', 18, h - 20);

    // Row letters
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 14px monospace';
    ['a', 'b', 'c', 'd', 'e'].forEach((r, idx) => {
      ctx.fillText(r, 16, 108 + idx * 20);
    });
    ['f', 'g', 'h', 'i', 'j'].forEach((r, idx) => {
      ctx.fillText(r, 16, 232 + idx * 20);
    });

    // Column numbers 1, 5, 10, 15, 20, 25, 30
    ctx.font = 'bold 14px monospace';
    [1, 5, 10, 15, 20, 25, 30].forEach((c) => {
      const x = 44 + ((c - 1) / 29) * (w - 96);
      ctx.fillText(String(c), x, 92);
      ctx.fillText(String(c), x, h - 82);
    });
  });
}

export function getHcsr04Texture(): THREE.CanvasTexture {
  return makeTexture('hcsr04-pcb', 512, 240, (ctx, w, h) => {
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('HC-SR04', 195, 48);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('VCC   TRIG   ECHO   GND', 110, h - 20);
  });
}

export function getNanoSilkTexture(): THREE.CanvasTexture {
  return makeTexture('nano-pcb', 1024, 320, (ctx, w, h) => {
    ctx.fillStyle = '#006f8c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('ARDUINO NANO', 390, 170);

    const top = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RX0', 'TX1'];
    const bot = ['D13', '3V3', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'GND'];
    ctx.font = 'bold 16px monospace';
    top.forEach((lbl, i) => ctx.fillText(lbl, 66 + i * 68, 52));
    bot.forEach((lbl, i) => ctx.fillText(lbl, 66 + i * 68, h - 36));
  });
}

export function getMegaSilkTexture(): THREE.CanvasTexture {
  return makeTexture('mega-pcb', 1024, 560, (ctx, w, h) => {
    ctx.fillStyle = '#005f7a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#004d63';
    ctx.lineWidth = 3;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.moveTo(120 + i * 42, 48);
      ctx.lineTo(540, 280);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('MEGA 2560', 310, 240);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('PWM D13..D2  |  UART 0-3  |  I2C 20/21', 150, 86);
    ctx.fillText('POWER (3V3 / 5V / GND)    ANALOG IN (A0..A15)', 120, h - 68);
    ctx.save();
    ctx.translate(935, 340);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('DIGITAL D22..D53 (SPI 50-53)', 0, 0);
    ctx.restore();

    const top = ['13', '12', '11', '10', '9', '8', '7', '6', '5', '4', '3', '2', 'TX0', 'RX0', 'TX3', 'RX3', 'TX2', 'RX2', 'TX1', 'RX1', 'SDA', 'SCL'];
    ctx.font = 'bold 12px monospace';
    top.forEach((lbl, i) => ctx.fillText(lbl, 92 + i * 38, 48));
    ctx.fillText('3V3  5V  GND', 90, h - 34);
    for (let a = 0; a < 16; a++) {
      ctx.fillText(`A${a}`, 275 + a * 39, h - 34);
    }
  });
}

export function getPicoWSilkTexture(): THREE.CanvasTexture {
  return makeTexture('picow-pcb', 1024, 380, (ctx, w, h) => {
    ctx.fillStyle = '#0f6a3b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('Raspberry Pi Pico W', 475, 198);
    ctx.font = 'bold 14px monospace';
    ctx.fillText('CYW43 Wi-Fi', 685, 232);
    for (let i = 0; i < 16; i++) {
      ctx.fillText(`GP${i}`, 132 + i * 50, 56);
    }
    ctx.fillText('GND', 935, 56);
    for (let i = 0; i < 13; i++) {
      ctx.fillText(`${16 + i}`, 136 + i * 50, h - 42);
    }
    ctx.fillText('3V3', 790, h - 42);
    ctx.fillText('VBUS', 862, h - 42);
    ctx.fillText('GND', 935, h - 42);
  });
}

export function getEsp32S3SilkTexture(): THREE.CanvasTexture {
  return makeTexture('esp32-s3-pcb', 1024, 420, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('ESP32-S3 DevKitC', 170, 218);
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#c084fc';
    ctx.fillText('RGB G48', 278, 255);

    ctx.fillStyle = '#e2e8f0';
    const top = ['1', '2', '4', '5', '6', '7', 'SDA', 'SCL', 'CS', 'MOSI', 'SCK', 'MISO', '14', '3V3', 'GND'];
    const bot = ['15', '16', '17', '18', '21', '35', '36', '37', '38', '39', 'TX', 'RX', '48', '5V', 'GND'];
    top.forEach((p, i) => ctx.fillText(p, 108 + i * 56, 52));
    bot.forEach((p, i) => ctx.fillText(p, 108 + i * 56, h - 38));
  });
}

export function getEsp32S3ShieldTexture(): THREE.CanvasTexture {
  return makeTexture('esp32-s3-shield', 512, 384, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#e2e8f0');
    grad.addColorStop(0.5, '#f8fafc');
    grad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 30px monospace';
    ctx.fillText('ESP32-S3-WROOM', 110, 175);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Dual-Core Wi-Fi + BLE 5', 130, 225);
  });
}

export function getRpiSbcSilkTexture(): THREE.CanvasTexture {
  return makeTexture('rpi-sbc-pcb', 1024, 660, (ctx, w, h) => {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#166534';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(120 + i * 48, 120);
      ctx.lineTo(420, 340);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Raspberry Pi SBC', 290, 500);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('Python GPIO · I2C1 · SPI0 · UART0', 280, 534);
    ctx.fillText('40-PIN GPIO HEADER (3V3/5V · SDA1/SCL1 · MOSI/MISO/SCLK · TXD/RXD)', 88, 154);
    ctx.fillText('USB-C', 110, 610);
    ctx.fillText('HDMI', 300, 610);
  });
}

const GLB_SILK_Y_BY_TYPE: Partial<Record<ComponentType, number>> = {
  arduino_uno: 0.00634,
  arduino_nano: 0.00524,
  arduino_mega: 0.00634,
  rpi_pico: 0.00444,
  rpi_pico_w: 0.00444,
  esp32_devkit: 0.00484,
  esp32_s3: 0.00484,
  rpi_sbc: 0.00484,
  breadboard: 0.00604,
  led: 0.00966,
  resistor: 0.00515,
  button: 0.00786,
  potentiometer: 0.00628,
  buzzer: 0.01406,
  servo: 0.00786,
  hcsr04: 0.00636,
  ir_sensor: 0.00628,
  robot_chassis: 0.01126,
  battery_5v: 0.01806,
  battery_lipo: 0.01606,
  regulator_7805: 0.00628,
  microsd_module: 0.00226,
  nrf24_radio: 0.00226,
  oled_ssd1306: 0.00246,
  mpu6050: 0.00226,
  ldr: 0.00226,
  neopixel: 0.00226,
  relay_5v: 0.00246,
  l298n_module: 0.00246,
  stepper_nema17: 0.00966,
  a4988: 0.00226,
  dht22: 0.02156,
  lcd_16x2: 0.00246,
  keypad_4x4: 0.00806,
  robot_arm_3dof: 0.00426,
};

function shortPinLabel(id: string, label: string): string {
  if (id === 'GND_TOP' || id === 'GND_R') return 'GND';
  if (label.startsWith('VBUS')) return 'VBUS';
  if (label.startsWith('VIN')) return 'VIN';
  if (id === 'SHOULDER') return 'OMBRO';
  if (id === 'ELBOW') return 'COTOV';
  if (id === 'GRIP') return 'GARRA';
  if (id === 'WIPER') return 'SIG';
  if (/^GPIO(\d+)$/.test(id)) return `GP${id.slice(4)}`;
  const paren = /^([A-Za-z0-9_+-]+)\s*\(/.exec(label);
  return paren ? paren[1] : label;
}

function pinSilkColor(id: string, role: string, darkBg = true): string {
  const up = id.toUpperCase();
  if (
    role === 'power_5v' ||
    role === 'power_3v3' ||
    role === 'power_vbat' ||
    up === 'VCC' ||
    up === 'VDD' ||
    up === 'VMOT' ||
    up === 'POS' ||
    up === 'A'
  ) {
    return darkBg ? '#fca5a5' : '#b91c1c';
  }
  if (role === 'gnd' || up === 'GND' || up === 'NEG' || up === 'K') {
    return darkBg ? '#cbd5e1' : '#1e293b';
  }
  if (
    role === 'pwm' ||
    up === 'SDA' ||
    up === 'SCL' ||
    up === 'SIG' ||
    up === 'WIPER' ||
    up === 'STEP' ||
    up === 'DIR' ||
    up === 'ENA' ||
    up === 'ENB' ||
    up === 'TRIG' ||
    up === 'ECHO' ||
    up === 'DATA' ||
    up === 'DIN'
  ) {
    return darkBg ? '#fde047' : '#92400e';
  }
  return darkBg ? '#f8fafc' : '#0f172a';
}

export interface GlbSilkPlane {
  texture: THREE.CanvasTexture;
  widthM: number;
  depthM: number;
  position: [number, number, number];
  rotation?: [number, number, number];
}

export interface GlbSilkOverlaySpec {
  texture: THREE.CanvasTexture;
  widthM: number;
  depthM: number;
  yM: number;
  /** Optional supplemental silkscreen planes (e.g. vertical PCB faces or raised module housings) */
  extras?: GlbSilkPlane[];
}

const E2_TYPES = new Set<ComponentType>([
  'led',
  'resistor',
  'button',
  'potentiometer',
  'buzzer',
  'servo',
  'hcsr04',
  'ir_sensor',
  'robot_chassis',
  'battery_5v',
  'battery_lipo',
  'regulator_7805',
  'microsd_module',
  'nrf24_radio',
  'oled_ssd1306',
  'mpu6050',
  'ldr',
  'neopixel',
  'relay_5v',
  'l298n_module',
  'stepper_nema17',
  'a4988',
  'dht22',
  'lcd_16x2',
  'keypad_4x4',
  'robot_arm_3dof',
]);

function buildE2SilkOverlay(def: ComponentDefinition, yM: number): GlbSilkOverlaySpec {
  const [wM, , dM] = def.size;
  const pxPerM = 16000; // ~16 px/mm for crisp small-module labels
  const widthPx = Math.max(384, Math.min(1536, Math.round(wM * pxPerM)));
  const heightPx = Math.max(256, Math.min(1536, Math.round(dM * pxPerM)));

  const makePlane = (
    keySuffix: string,
    pwM: number,
    pdM: number,
    position: [number, number, number],
    rotation: [number, number, number] | undefined,
    drawFn: (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      toPx: (xM: number, zM: number) => [number, number],
    ) => void,
  ): GlbSilkPlane => {
    const pw = Math.max(256, Math.min(1024, Math.round(pwM * pxPerM)));
    const ph = Math.max(128, Math.min(1024, Math.round(pdM * pxPerM)));
    const tex = makeTexture(`glb-silk-${def.type}-${keySuffix}`, pw, ph, (ctx, w, h) => {
      const toPx = (xM: number, zM: number): [number, number] => [
        ((xM + pwM / 2) / pwM) * w,
        ((zM + pdM / 2) / pdM) * h,
      ];
      drawFn(ctx, w, h, toPx);
    });
    return { texture: tex, widthM: pwM, depthM: pdM, position, rotation };
  };

  const extras: GlbSilkPlane[] = [];

  const texture = makeTexture(`glb-silk-${def.type}`, widthPx, heightPx, (ctx, w, h) => {
    const toPx = (xM: number, zM: number): [number, number] => [
      ((xM + wM / 2) / wM) * w,
      ((zM + dM / 2) / dM) * h,
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawLabel = (
      text: string,
      xM: number,
      zM: number,
      fontPx: number,
      color: string,
      opts?: { rot?: number; align?: CanvasTextAlign; badge?: string },
    ) => {
      const [px, py] = toPx(xM, zM);
      ctx.save();
      ctx.translate(px, py);
      if (opts?.rot) ctx.rotate(opts.rot);
      ctx.font = `bold ${fontPx}px monospace`;
      ctx.textAlign = opts?.align ?? 'center';
      ctx.textBaseline = 'middle';
      if (opts?.badge) {
        const m = ctx.measureText(text);
        const bw = m.width + fontPx * 0.45;
        const bh = fontPx * 1.18;
        const bx =
          ctx.textAlign === 'left' ? -fontPx * 0.2 : ctx.textAlign === 'right' ? -bw + fontPx * 0.2 : -bw / 2;
        ctx.fillStyle = opts.badge;
        ctx.fillRect(bx, -bh / 2, bw, bh);
      }
      ctx.fillStyle = color;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };

    switch (def.type) {
      case 'led':
        drawLabel('+', -0.0061, 0, 26, '#ffffff');
        drawLabel('-', 0.0059, 0, 28, '#e2e8f0');
        break;

      case 'resistor':
        drawLabel('P1', -0.0096, -0.0022, 18, '#f8fafc', { badge: 'rgba(15,23,42,0.72)' });
        drawLabel('P2', 0.0096, -0.0022, 18, '#f8fafc', { badge: 'rgba(15,23,42,0.72)' });
        break;

      case 'button':
        drawLabel('A', -0.0064, 0, 28, '#0f172a');
        drawLabel('B', 0.0064, 0, 28, '#0f172a');
        drawLabel('SW', 0, -0.0064, 20, '#334155');
        break;

      case 'potentiometer':
        drawLabel('VCC', -0.007, 0.0108, 22, '#fca5a5');
        drawLabel('SIG', 0, 0.0108, 22, '#fde047');
        drawLabel('GND', 0.007, 0.0108, 22, '#cbd5e1');
        break;

      case 'buzzer':
        drawLabel('+', -0.0066, 0.0042, 32, '#fca5a5');
        drawLabel('-', 0.0066, 0.0042, 32, '#cbd5e1');
        drawLabel('PIEZO', 0, -0.0068, 20, '#e2e8f0');
        extras.push(
          makePlane('pins', 0.022, 0.005, [0, 0.00628, 0.010], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 26px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#fca5a5';
            c2.fillText('+', ...tp(-0.006, 0));
            c2.fillStyle = '#cbd5e1';
            c2.fillText('-', ...tp(0.006, 0));
          }),
        );
        break;

      case 'servo':
        extras.push(
          makePlane('pins', 0.016, 0.0036, [0, 0.00792, 0.0096], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 20px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#fca5a5';
            c2.fillText('VCC', ...tp(-0.0056, 0));
            c2.fillStyle = '#cbd5e1';
            c2.fillText('GND', ...tp(0, 0));
            c2.fillStyle = '#fde047';
            c2.fillText('SIG', ...tp(0.0056, 0));
          }),
          makePlane('top', 0.025, 0.014, [0, 0.01786, -0.0033], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 20px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#e0f2fe';
            c2.fillText('SG90', ...tp(-0.0094, 0.0042));
          }),
        );
        break;

      case 'hcsr04':
        extras.push(
          makePlane('back', 0.043, 0.020, [0, 0.011, 0.00368], [0, 0, 0], (c2, _w2, _h2, tp) => {
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.font = 'bold 28px monospace';
            c2.fillStyle = '#ffffff';
            c2.fillText('HC-SR04', ...tp(0, -0.0072));
            c2.font = 'bold 24px monospace';
            c2.fillStyle = '#fca5a5';
            c2.fillText('VCC', ...tp(-0.012, 0.0024));
            c2.fillStyle = '#fde047';
            c2.fillText('TRIG', ...tp(-0.004, 0.0024));
            c2.fillText('ECHO', ...tp(0.004, 0.0024));
            c2.fillStyle = '#cbd5e1';
            c2.fillText('GND', ...tp(0.012, 0.0024));
          }),
          makePlane('front', 0.043, 0.020, [0, 0.011, 0.00152], [0, Math.PI, 0], (c2, _w2, _h2, tp) => {
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.font = 'bold 26px monospace';
            c2.fillStyle = '#ffffff';
            c2.fillText('T', ...tp(0.012, 0.0082));
            c2.fillText('R', ...tp(-0.012, 0.0082));
            c2.font = 'bold 20px monospace';
            c2.fillText('HC-SR04', ...tp(0, 0.0076));
          }),
        );
        break;

      case 'ir_sensor':
        drawLabel('VCC', -0.006, -0.0111, 20, '#fca5a5');
        drawLabel('GND', 0, -0.0111, 20, '#cbd5e1');
        drawLabel('OUT', 0.006, -0.0111, 20, '#fde047');
        extras.push(
          makePlane('pcb', 0.020, 0.022, [0, 0.00366, 0.0015], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 20px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#f8fafc';
            c2.fillText('IR TCRT', ...tp(0, 0.0045));
          }),
        );
        break;

      case 'robot_chassis':
        for (const pin of def.pins) {
          const isEnc = pin.id.startsWith('ENC_');
          const lbl = shortPinLabel(pin.id, pin.label);
          const col = pinSilkColor(pin.id, pin.role, true);
          drawLabel(lbl, pin.localPos[0], isEnc ? 0.0366 : -0.0345, 22, col, {
            rot: -Math.PI / 2,
            align: isEnc ? 'left' : 'right',
          });
        }
        drawLabel('L298N DRIVE', 0, -0.014, 24, '#ffffff');
        drawLabel('ENCODERS', 0, 0.0475, 20, '#e0f2fe');
        break;

      case 'battery_5v':
        drawLabel('+5V DC', 0.008, -0.0035, 34, '#0f172a');
        drawLabel('1000mA', 0.008, 0.0035, 24, '#1e293b');
        drawLabel('+', -0.010, 0.0095, 34, '#fca5a5');
        drawLabel('-', 0.010, 0.0095, 34, '#cbd5e1');
        drawLabel('ON', -0.015, -0.0095, 18, '#86efac');
        break;

      case 'battery_lipo':
        drawLabel('LiPo 2S/3S', 0, -0.0046, 30, '#0f172a');
        drawLabel('2000mA MAX', 0, 0.0005, 22, '#1e293b');
        drawLabel('+VBAT', -0.012, 0.011, 24, '#fca5a5');
        drawLabel('BAL', 0, 0.011, 18, '#f8fafc');
        drawLabel('GND', 0.012, 0.011, 24, '#cbd5e1');
        break;

      case 'regulator_7805':
        drawLabel('IN', -0.006, 0.0038, 18, '#fca5a5');
        drawLabel('GND', 0, 0.0038, 17, '#cbd5e1');
        drawLabel('OUT', 0.006, 0.0038, 17, '#fde047');
        extras.push(
          makePlane('ic', 0.011, 0.0085, [0, 0.010, 0.00285], [0, 0, 0], (c2, _w2, _h2, tp) => {
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#e2e8f0';
            c2.font = 'bold 28px monospace';
            c2.fillText('7805', ...tp(0, -0.0014));
            c2.font = 'bold 20px monospace';
            c2.fillText('+5V 1A', ...tp(0, 0.0018));
          }),
        );
        break;

      case 'microsd_module':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], 0.008, 16, pinSilkColor(pin.id, pin.role), {
            rot: -Math.PI / 2,
            align: 'left',
          });
        }
        extras.push(
          makePlane('cage', 0.015, 0.014, [0, 0.00548, -0.003], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 24px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#1e293b';
            c2.fillText('uSD', ...tp(0, 0.0049));
          }),
        );
        break;

      case 'nrf24_radio':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], 0.0068, 14, pinSilkColor(pin.id, pin.role), {
            rot: -Math.PI / 2,
            align: 'left',
          });
        }
        drawLabel('nRF24L01', -0.002, -0.0074, 20, '#e2e8f0');
        break;

      case 'oled_ssd1306':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], -0.0094, 22, pinSilkColor(pin.id, pin.role));
        }
        drawLabel('0.96" OLED', 0, 0.0146, 18, '#e0f2fe');
        break;

      case 'mpu6050':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], 0.0044, 17, pinSilkColor(pin.id, pin.role));
        }
        drawLabel('MPU6050', 0, -0.0064, 20, '#ffffff');
        break;

      case 'ldr':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], -0.0068, 22, pinSilkColor(pin.id, pin.role));
        }
        drawLabel('LDR', -0.0068, 0.0085, 22, '#e0f2fe');
        break;

      case 'neopixel':
        drawLabel('VCC', -0.006, 0.0166, 15, '#fca5a5');
        drawLabel('GND', 0, 0.0166, 15, '#cbd5e1');
        drawLabel('DIN', 0.006, 0.0166, 15, '#fde047');
        break;

      case 'relay_5v':
        for (const pin of def.pins) {
          const isLeft = pin.localPos[0] < 0;
          drawLabel(
            shortPinLabel(pin.id, pin.label),
            isLeft ? -0.0136 : 0.0103,
            pin.localPos[2],
            isLeft ? 15 : 16,
            pinSilkColor(pin.id, pin.role),
            isLeft ? { rot: -Math.PI / 2, align: 'center' } : { align: 'center' },
          );
        }
        extras.push(
          makePlane('cube', 0.018, 0.015, [-0.002, 0.02006, 0], undefined, (c2, _w2, _h2, tp) => {
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#ffffff';
            c2.font = 'bold 26px monospace';
            c2.fillText('5V RELAY', ...tp(0, -0.0025));
            c2.font = 'bold 20px monospace';
            c2.fillText('10A 250VAC', ...tp(0, 0.0025));
          }),
        );
        break;

      case 'l298n_module':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), pin.localPos[0], -0.0184, 16, pinSilkColor(pin.id, pin.role), {
            rot: -Math.PI / 2,
            align: 'right',
          });
        }
        drawLabel('OUT1', -0.0162, -0.0025, 16, '#ffffff', { align: 'left' });
        drawLabel('OUT2', -0.0162, 0.0035, 16, '#ffffff', { align: 'left' });
        drawLabel('OUT3', 0.0162, -0.0025, 16, '#ffffff', { align: 'right' });
        drawLabel('OUT4', 0.0162, 0.0035, 16, '#ffffff', { align: 'right' });
        extras.push(
          makePlane('pwr-top', 0.018, 0.0028, [0, 0.01228, 0.0218], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 22px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#fca5a5';
            c2.fillText('12V', ...tp(-0.0058, 0));
            c2.fillStyle = '#cbd5e1';
            c2.fillText('GND', ...tp(0, 0));
            c2.fillStyle = '#fde047';
            c2.fillText('5V', ...tp(0.0058, 0));
          }),
          makePlane('pwr-front', 0.018, 0.0034, [0, 0.0105, 0.02308], [0, 0, 0], (c2, _w2, _h2, tp) => {
            c2.font = 'bold 24px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#fca5a5';
            c2.fillText('12V', ...tp(-0.0058, 0));
            c2.fillStyle = '#cbd5e1';
            c2.fillText('GND', ...tp(0, 0));
            c2.fillStyle = '#fde047';
            c2.fillText('5V', ...tp(0.0058, 0));
          }),
        );
        break;

      case 'stepper_nema17':
        extras.push(
          makePlane('jst-front', 0.024, 0.0046, [0, 0.0122, 0.021], [0, 0, 0], (c2, _w2, _h2, tp) => {
            c2.font = 'bold 28px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#fca5a5';
            c2.fillText('A+', ...tp(-0.009, 0));
            c2.fillStyle = '#e2e8f0';
            c2.fillText('A-', ...tp(-0.003, 0));
            c2.fillStyle = '#93c5fd';
            c2.fillText('B+', ...tp(0.003, 0));
            c2.fillStyle = '#e2e8f0';
            c2.fillText('B-', ...tp(0.009, 0));
          }),
          makePlane('top', 0.039, 0.039, [0, 0.03106, 0], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 21px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#0f172a';
            c2.fillText('NEMA 17', ...tp(0, -0.0164));
            c2.font = 'bold 18px monospace';
            c2.fillText('1.8°/STEP', ...tp(0, 0.0164));
          }),
        );
        break;

      case 'a4988':
        for (const pin of def.pins) {
          const lbl = shortPinLabel(pin.id, pin.label);
          const col = pinSilkColor(pin.id, pin.role);
          if (pin.localPos[2] > 0.0075) {
            drawLabel(lbl, pin.localPos[0], 0.0058, 15, col);
          } else if (pin.localPos[0] < 0) {
            drawLabel(lbl, -0.0074, pin.localPos[2], 14, col, { align: 'left' });
          } else {
            drawLabel(lbl, 0.0074, pin.localPos[2], 14, col, { align: 'right' });
          }
        }
        break;

      case 'dht22':
        drawLabel('DHT22', 0, -0.0014, 24, '#0f172a');
        drawLabel('VCC', -0.0052, 0.0032, 16, '#b91c1c');
        drawLabel('DAT', 0, 0.0032, 16, '#92400e');
        drawLabel('GND', 0.0052, 0.0032, 16, '#0f172a');
        extras.push(
          makePlane('front', 0.019, 0.0036, [0, 0.0031, 0.00542], [0, 0, 0], (c2, _w2, _h2, tp) => {
            c2.font = 'bold 22px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            c2.fillStyle = '#b91c1c';
            c2.fillText('VCC', ...tp(-0.005, 0));
            c2.fillStyle = '#92400e';
            c2.fillText('DAT', ...tp(0, 0));
            c2.fillStyle = '#0f172a';
            c2.fillText('GND', ...tp(0.005, 0));
          }),
        );
        break;

      case 'lcd_16x2':
        for (const pin of def.pins) {
          drawLabel(shortPinLabel(pin.id, pin.label), -0.0362, pin.localPos[2], 18, pinSilkColor(pin.id, pin.role), {
            align: 'left',
          });
        }
        drawLabel('LCD 16x2 I2C (0x27)', 0.0025, 0.0156, 22, '#f8fafc');
        break;

      case 'keypad_4x4': {
        const grid = [
          ['1', '2', '3', 'A'],
          ['4', '5', '6', 'B'],
          ['7', '8', '9', 'C'],
          ['*', '0', '#', 'D'],
        ];
        grid.forEach((row, r) => {
          row.forEach((lbl, c) => {
            drawLabel(lbl, -0.021 + c * 0.014, -0.023 + r * 0.014, 62, '#ffffff');
          });
        });
        extras.push(
          makePlane('pins', 0.042, 0.004, [0, 0.00686, 0.0346], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 20px monospace';
            c2.textAlign = 'center';
            c2.textBaseline = 'middle';
            for (const pin of def.pins) {
              c2.fillStyle = pin.id.startsWith('R') ? '#fde047' : '#e0f2fe';
              c2.fillText(pin.id, ...tp(pin.localPos[0], 0));
            }
          }),
        );
        break;
      }

      case 'robot_arm_3dof':
        extras.push(
          makePlane('pins-rim', 0.042, 0.012, [0, 0.01112, 0.0272], undefined, (c2, _w2, _h2, tp) => {
            c2.font = 'bold 19px monospace';
            c2.textBaseline = 'middle';
            for (const pin of def.pins) {
              const [px, py] = tp(pin.localPos[0], 0.0045);
              c2.save();
              c2.translate(px, py);
              c2.rotate(-Math.PI / 2);
              c2.textAlign = 'left';
              c2.fillStyle = pinSilkColor(pin.id, pin.role);
              c2.fillText(shortPinLabel(pin.id, pin.label), 0, 0);
              c2.restore();
            }
          }),
        );
        break;

      default:
        break;
    }
  });

  return { texture, widthM: wM, depthM: dM, yM, extras: extras.length > 0 ? extras : undefined };
}

/**
 * Generates a transparent CanvasTexture PCB silkscreen aligned 1:1 with `def.pins`
 * so every port, pin name (GND, 5V, VCC, SDA, SCL, TRIG, ECHO, OUT, IN1..IN4, ENA/ENB, STEP/DIR, + / -)
 * stays crisp and readable on top of `.glb` hardware models at zero extra triangle cost.
 */
export function getGlbSilkOverlay(def: ComponentDefinition): GlbSilkOverlaySpec | null {
  const cachedSpec = silkSpecCache.get(def.type);
  if (cachedSpec) return cachedSpec;

  const yM = GLB_SILK_Y_BY_TYPE[def.type];
  if (yM === undefined) {
    // Phase B & generic components: crisp top-surface silkscreen aligned 1:1 with def.pins
    const [wM, hM, dM] = def.size;
    const widthPx = Math.max(384, Math.min(1024, Math.round(wM * 14000)));
    const heightPx = Math.max(256, Math.min(1024, Math.round(dM * 14000)));
    const texture = makeTexture(`glb-silk-${def.type}`, widthPx, heightPx, (ctx, w, h) => {
      const toPx = (xM: number, zM: number): [number, number] => [
        ((xM + wM / 2) / wM) * w,
        ((zM + dM / 2) / dM) * h,
      ];
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.max(16, Math.min(28, Math.round(Math.min(w, h) * 0.1)))}px monospace`;
      ctx.fillText(def.type.toUpperCase().replace(/_/g, ' ').slice(0, 16), w / 2, h / 2);
      ctx.font = `bold ${Math.max(12, Math.min(18, Math.round(Math.min(w, h) * 0.065)))}px monospace`;
      for (const pin of def.pins) {
        const [px, pz] = toPx(pin.localPos[0], pin.localPos[2]);
        ctx.fillText(shortPinLabel(pin.id, pin.label), Math.max(24, Math.min(w - 24, px)), Math.max(14, Math.min(h - 14, pz)));
      }
    });
    const spec: GlbSilkOverlaySpec = { texture, widthM: wM, depthM: dM, yM: hM + 0.00018 };
    silkSpecCache.set(def.type, spec);
    return spec;
  }

  if (E2_TYPES.has(def.type)) {
    const spec = buildE2SilkOverlay(def, yM);
    silkSpecCache.set(def.type, spec);
    return spec;
  }

  const [wM, , dM] = def.size;
  const pxPerM = 12000; // ~12 px/mm
  const widthPx = Math.max(512, Math.round(wM * pxPerM));
  const heightPx = Math.max(256, Math.round(dM * pxPerM));

  const texture = makeTexture(`glb-silk-${def.type}`, widthPx, heightPx, (ctx, w, h) => {
    const toPx = (xM: number, zM: number): [number, number] => [
      ((xM + wM / 2) / wM) * w,
      ((zM + dM / 2) / dM) * h,
    ];

    if (def.type === 'breadboard') {
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a';
      for (let c = 1; c <= 30; c++) {
        const xM = -0.0725 + (c - 1) * 0.005;
        const [px, pyTop] = toPx(xM, -0.0176);
        const [, pyBot] = toPx(xM, 0.0204);
        if (c === 1 || c % 5 === 0) {
          ctx.fillText(String(c), px, pyTop);
          ctx.fillText(String(c), px, pyBot);
        }
      }
      const rows = [
        { l: 'a', z: -0.0144 },
        { l: 'b', z: -0.0112 },
        { l: 'c', z: -0.008 },
        { l: 'd', z: -0.0048 },
        { l: 'e', z: -0.0016 },
        { l: 'f', z: 0.0048 },
        { l: 'g', z: 0.008 },
        { l: 'h', z: 0.0112 },
        { l: 'i', z: 0.0144 },
        { l: 'j', z: 0.0176 },
      ];
      ctx.font = 'bold 16px monospace';
      rows.forEach((r) => {
        const [lx, ly] = toPx(-0.0768, r.z);
        const [rx] = toPx(0.0768, r.z);
        ctx.fillText(r.l, lx, ly);
        ctx.fillText(r.l, rx, ly);
      });
      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = '#dc2626';
      ctx.fillText('+', ...toPx(-0.0772, -0.028));
      ctx.fillText('+', ...toPx(-0.0772, 0.023));
      ctx.fillStyle = '#2563eb';
      ctx.fillText('-', ...toPx(-0.0772, -0.023));
      ctx.fillText('-', ...toPx(-0.0772, 0.028));
      return;
    }

    // Subtle silkscreen border
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    const compact = dM < 0.034;
    const pinFontPx =
      def.type === 'arduino_nano' || def.type === 'esp32_devkit' || def.type === 'esp32_s3'
        ? 13
        : def.type === 'rpi_pico' || def.type === 'rpi_pico_w' || def.type === 'rpi_sbc'
          ? 14
          : compact
            ? 16
            : 20;
    ctx.font = `bold ${pinFontPx}px monospace`;
    ctx.textBaseline = 'middle';

    // Draw every pin label aligned to its exact catalog header position without overlapping ICs/shields
    for (const pin of def.pins) {
      const [px, py] = toPx(pin.localPos[0], pin.localPos[2]);
      const lbl = shortPinLabel(pin.id, pin.label);
      ctx.fillStyle =
        pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'power_vbat'
          ? '#fca5a5'
          : pin.role === 'gnd'
            ? '#cbd5e1'
            : pin.role === 'pwm'
              ? '#fde047'
              : '#f8fafc';

      const isRightHeader = def.type === 'arduino_mega' && pin.localPos[0] > 0.04;
      if (isRightHeader) {
        const isOuterCol = pin.localPos[0] > 0.0465;
        ctx.save();
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'right';
        // Separate dual-row right header into two non-overlapping tabular columns (inner + outer)
        ctx.fillText(lbl, isOuterCol ? px - 92 : px - 14, py);
        ctx.restore();
        continue;
      }

      if (def.type === 'rpi_sbc') {
        const isOuterRow = pin.localPos[2] < -0.022;
        const [, pyBot] = toPx(pin.localPos[0], -0.0205);
        // Place both 40-pin header rows cleanly below the inner pin strip in two staggered bands
        ctx.save();
        ctx.font = 'bold 13px monospace';
        ctx.translate(px, pyBot + (isOuterRow ? 62 : 18));
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.fillText(lbl, 0, 0);
        ctx.restore();
        continue;
      }

      const isTopEdge = pin.localPos[2] < 0;
      const inwardDist =
        def.type === 'esp32_s3'
          ? 16
          : def.type === 'esp32_devkit'
            ? 18
            : def.type === 'arduino_nano'
              ? 20
              : def.type === 'rpi_pico' || def.type === 'rpi_pico_w'
                ? 21
                : 32;
      const inwardOffsetPx = isTopEdge ? inwardDist : -inwardDist;
      const xNudgePx = def.type === 'arduino_uno' && pin.id === 'GND_TOP' ? 14 : 0;

      ctx.save();
      ctx.translate(px + xNudgePx, py + inwardOffsetPx);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = isTopEdge ? 'right' : 'left';
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    }

    // Board section & port captions (positioned in open solder-mask areas, clear of ICs/connectors)
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 17px monospace';
    if (def.type === 'arduino_uno') {
      ctx.fillText('DIGITAL (PWM~)', ...toPx(-0.008, -0.0135));
      ctx.fillText('POWER', ...toPx(-0.013, 0.015));
      ctx.fillText('ANALOG IN', ...toPx(0.017, 0.0135));
      ctx.fillText('USB', ...toPx(-0.022, -0.002));
      ctx.fillText('RST', ...toPx(-0.029, -0.0135));
      ctx.fillText('ON', ...toPx(0.030, 0.0115));
    } else if (def.type === 'arduino_mega') {
      ctx.fillText('DIGITAL / PWM~ / COMM', ...toPx(-0.011, -0.0135));
      ctx.fillText('POWER', ...toPx(-0.031, 0.0155));
      ctx.fillText('ANALOG IN', ...toPx(0.008, 0.0135));
      ctx.fillText('RST', ...toPx(-0.041, -0.014));
    } else if (def.type === 'rpi_sbc') {
      ctx.fillText('GPIO 40-PIN', ...toPx(-0.004, -0.0075));
      ctx.save();
      ctx.translate(...toPx(0.0225, -0.008));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('ETH', 0, 0);
      ctx.restore();
      ctx.save();
      ctx.translate(...toPx(0.0225, 0.012));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('USB-A', 0, 0);
      ctx.restore();
      ctx.fillText('USB-C', ...toPx(-0.034, 0.0215));
      ctx.fillText('HDMI', ...toPx(-0.008, 0.0215));
    } else if (def.type === 'rpi_pico' || def.type === 'rpi_pico_w') {
      ctx.fillText('BOOTSEL', ...toPx(-0.017, 0.0045));
      ctx.fillText('USB', ...toPx(-0.025, 0.0));
    } else if (def.type === 'esp32_devkit' || def.type === 'esp32_s3') {
      ctx.fillText('EN', ...toPx(-0.025, -0.003));
      ctx.fillText('BOOT', ...toPx(-0.025, 0.003));
    }
  });

  const spec: GlbSilkOverlaySpec = { texture, widthM: wM, depthM: dM, yM };
  silkSpecCache.set(def.type, spec);
  return spec;
}
