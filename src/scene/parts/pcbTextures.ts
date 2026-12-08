import * as THREE from 'three';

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
