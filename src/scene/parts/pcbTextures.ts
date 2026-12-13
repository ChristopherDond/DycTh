import * as THREE from 'three';
import type { ComponentDefinition, ComponentType } from '../../catalog/components';

const cache = new Map<string, THREE.CanvasTexture>();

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
};

function shortPinLabel(id: string, label: string): string {
  if (id === 'GND_TOP' || id === 'GND_R') return 'GND';
  if (label.startsWith('VBUS')) return 'VBUS';
  if (label.startsWith('VIN')) return 'VIN';
  const paren = /^([A-Za-z0-9_+]+)\s*\(/.exec(label);
  return paren ? paren[1] : label;
}

export interface GlbSilkOverlaySpec {
  texture: THREE.CanvasTexture;
  widthM: number;
  depthM: number;
  yM: number;
}

/**
 * Generates a transparent CanvasTexture PCB silkscreen aligned 1:1 with `def.pins`
 * so every port, pin name (GND, 5V, D0..D13, A0..A5, GP0..28, + / -, 1..30)
 * stays crisp and readable on top of `.glb` hardware models at zero extra triangle cost.
 */
export function getGlbSilkOverlay(def: ComponentDefinition): GlbSilkOverlaySpec | null {
  const yM = GLB_SILK_Y_BY_TYPE[def.type];
  if (yM === undefined) return null;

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
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1e293b';
      for (let c = 1; c <= 30; c++) {
        const xM = -0.0725 + (c - 1) * 0.005;
        const [px, pyTop] = toPx(xM, -0.0174);
        const [, pyBot] = toPx(xM, 0.0205);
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
      ctx.font = 'bold 12px monospace';
      rows.forEach((r) => {
        const [lx, ly] = toPx(-0.0768, r.z);
        const [rx] = toPx(0.0768, r.z);
        ctx.fillText(r.l, lx, ly);
        ctx.fillText(r.l, rx, ly);
      });
      ctx.font = 'bold 16px monospace';
      ctx.fillStyle = '#dc2626';
      ctx.fillText('+', ...toPx(-0.0772, -0.028));
      ctx.fillText('+', ...toPx(-0.0772, 0.023));
      ctx.fillStyle = '#2563eb';
      ctx.fillText('-', ...toPx(-0.0772, -0.023));
      ctx.fillText('-', ...toPx(-0.0772, 0.028));
      return;
    }

    // Subtle silkscreen border
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    const compact = dM < 0.034;
    ctx.font = compact ? 'bold 12px monospace' : 'bold 17px monospace';
    ctx.textBaseline = 'middle';

    // Draw every pin label aligned to its exact catalog header position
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
        ctx.textAlign = 'right';
        ctx.fillText(lbl, px - 26, py);
        continue;
      }

      const isTopEdge = pin.localPos[2] < 0;
      const isShieldBoard = def.type === 'esp32_devkit' || def.type === 'esp32_s3';
      const inwardOffsetPx =
        def.type === 'rpi_sbc'
          ? pin.localPos[2] < -0.022
            ? -24
            : 26
          : isShieldBoard
            ? isTopEdge
              ? 24
              : -24
            : isTopEdge
              ? 34
              : -34;
      if (def.type === 'rpi_sbc' && pin.localPos[2] < -0.022) {
        // Outer row of 40-pin RPi header sits near top border
        ctx.save();
        ctx.translate(px, py - 18);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'left';
        ctx.fillText(lbl, 0, 0);
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(px, py + inwardOffsetPx);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = isTopEdge ? 'right' : 'left';
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    }

    // Board section & port captions
    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.textAlign = 'center';
    ctx.font = 'bold 14px monospace';
    if (def.type === 'arduino_uno') {
      ctx.fillText('DIGITAL (PWM~)', ...toPx(-0.008, -0.0135));
      ctx.fillText('POWER', ...toPx(-0.018, 0.0125));
      ctx.fillText('ANALOG IN', ...toPx(0.017, 0.0125));
      ctx.fillText('USB', ...toPx(-0.0345, -0.001));
      ctx.fillText('RST', ...toPx(-0.037, -0.0145));
      ctx.fillText('ON', ...toPx(0.030, 0.0115));
    } else if (def.type === 'arduino_mega') {
      ctx.fillText('DIGITAL / PWM~ / COMM', ...toPx(-0.008, -0.0135));
      ctx.fillText('POWER', ...toPx(-0.038, 0.0125));
      ctx.fillText('ANALOG IN', ...toPx(0.008, 0.0125));
      ctx.fillText('RST', ...toPx(-0.047, -0.014));
    } else if (def.type === 'rpi_sbc') {
      ctx.fillText('GPIO 40-PIN', ...toPx(-0.005, -0.012));
      ctx.fillText('ETH', ...toPx(0.037, -0.008));
      ctx.fillText('USB-A', ...toPx(0.037, 0.010));
      ctx.fillText('USB-C', ...toPx(-0.034, 0.0235));
      ctx.fillText('HDMI', ...toPx(-0.008, 0.0235));
    } else if (def.type === 'rpi_pico' || def.type === 'rpi_pico_w') {
      ctx.fillText('BOOTSEL', ...toPx(-0.017, -0.006));
      ctx.fillText('USB', ...toPx(-0.031, 0.0));
    } else if (def.type === 'esp32_devkit' || def.type === 'esp32_s3') {
      ctx.fillText('EN', ...toPx(-0.025, -0.003));
      ctx.fillText('BOOT', ...toPx(-0.025, 0.003));
    }
  });

  return { texture, widthM: wM, depthM: dM, yM };
}
