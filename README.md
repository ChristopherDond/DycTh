<div align="center">

# DycTh 3D

**Open-source 3D electronics, IoT, and robotics simulator in your browser.**

Build 3D circuits, write multi-file code (`.ino`, `.h`, `.cpp`, `.py`), and run real emulated microcontrollers in a Web Worker — zero hardware required.

[![CI](https://github.com/ChristopherDond/DycTh/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopherDond/DycTh/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6.svg)](package.json)
[![React Three Fiber](https://img.shields.io/badge/3D-React%20Three%20Fiber%20%2B%20Rapier3D-black.svg)](package.json)

**[Live Demo](https://dycth.vercel.app/)** · **[Leia em Português](README.pt-BR.md)** · **[Contributing](CONTRIBUTING.md)** · **[Roadmap](ROADMAP.md)**

<br />

<img src="docs/images/workbench-iot.png" alt="DycTh 3D Multi-Board IoT Workbench" width="900" />

</div>

---

## Highlights

- **Real CPU Emulation in Web Workers:** Run compiled firmware on **Arduino Uno**, **Nano**, **Mega 2560** (`avr8js`), **Raspberry Pi Pico / Pico W** (`rp2040js`), **ESP32 / ESP32-S3** (`@hdevlop/esp32-wasm`), and **Raspberry Pi SBC** (offline cooperative Python VM supporting `gpiozero`, `RPi.GPIO`, `smbus2`, `spidev`, `serial`, `paho.mqtt`).
- **35 Custom 3D `.glb` Components:** Boards, 420-point breadboard with snap-to-hole wiring, resistors, LEDs, buttons, 4×4 keypad, OLED SSD1306 (128×64), LCD 16×2 I2C, NeoPixel 8× WS2812, MPU6050 IMU, DHT22, HC-SR04, IR sensors, relay, L298N, A4988 + NEMA 17 stepper, servos, LiPo batteries, microSD, nRF24L01, and a 3-DOF articulated robotic arm.
- **Electrical & Thermal Simulation:** Nodal solver with short-circuit, overvoltage, LED burnout, reverse-polarity, and power-budget checks, plus an RC thermal network (`°C`, dissipation in `W`, heatsink/fan modifiers, overheating alerts).
- **3D Physics Arena (`Rapier3D`):** Lazy-loaded physics world for obstacle-avoiding (HC-SR04 raycast) and line-following (2× IR) robots, configurable 2WD/4WD/tracked chassis, terrain friction zones, ramps, and 3-DOF robotic arm object manipulation.
- **Virtual Lab & IoT:** Live Mini Oscilloscope / PWM analyzer, Virtual Multimeter, 8-channel Logic Analyzer (CSV export), built-in `VirtualMqttBroker`, and live telemetry panel.
- **Physical Hardware Bridge:** Connect real boards over **Web Serial (USB)**, **Web Bluetooth (BLE NUS)**, or bidirectional **MQTT over WSS**.
- **Built for Teaching & Sharing:** Guided interactive tutorials, challenge mode (`.dycth-challenge.json`), shareable compressed URLs (`#p=`), BOM CSV export, IndexedDB persistence with full backup/restore, light/dark themes, and WCAG 2.1 AA accessibility.

---

## Gallery

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/home.png" alt="Project Gallery Home Screen" />
      <br /><sub><b>Project Gallery</b> — My Projects, Starter &amp; Multi-Board Examples, and Tutorials</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/arena-robot.png" alt="3D Physics Arena with Obstacle-Avoiding Robot" />
      <br /><sub><b>3D Physics Arena</b> — Rapier3D obstacle avoidance with live HC-SR04 raycast</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/robotics-3dof.png" alt="3-DOF Robotic Arm Cell" />
      <br /><sub><b>3-DOF Robotics Cell</b> — Arduino Mega 2560, articulated arm, NEMA 17, and LiPo</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/workbench-iot.png" alt="Multi-Board IoT Gateway Workbench" />
      <br /><sub><b>Multi-Board IoT</b> — Raspberry Pi (Python) + ESP32 + Nano + live I2C LCD 16×2</sub>
    </td>
  </tr>
</table>

---

## Quick Start

Try it immediately at **[dycth.vercel.app](https://dycth.vercel.app/)** or run it locally:

**Requirements:** Node.js 20+ and npm.

```bash
git clone https://github.com/ChristopherDond/DycTh.git
cd DycTh
npm install
npm run dev -- --port 5174   # http://localhost:5174
```

### Available Scripts

| Script | Description |
|---|---|
| `npm run dev -- --port 5174` | Start local Vite dev server |
| `npm run typecheck` | Type-check frontend (`tsconfig.json`) and server/scripts (`tsconfig.node.json`) |
| `npm test` | Run Vitest unit & emulator integration tests |
| `npm run test:e2e` | Run Playwright E2E + `axe` accessibility tests (run `npx playwright install chromium` first) |
| `npm run build` | Type-check and build production frontend into `dist/` |
| `npm run build:server` | Compile standalone compilation service (`server/compile-service/`) into `dist-server/` |
| `npm run build:presets` | Compile AVR presets via `arduino-cli` into `src/sim/generated/presetBinaries.ts` |

### Environment Variables

None are required for `npm run dev`. For production deployments with a remote C++/Arduino compilation service (e.g., Vercel frontend + OCI ARM64 Docker container), see [`.env.example`](.env.example) and [docs/DEPLOY.md](docs/DEPLOY.md).

---

## Architecture Overview

1. **`src/App.tsx`** — Workbench state, Undo/Redo history (`useCircuitHistory`), project management, and accessible alerts.
2. **`src/catalog/`** — 35 component definitions (`components.ts`) and `.glb` asset mapping (`modelAssets.ts`). Inspect all models and pin alignments at `?inspect=1` (see [docs/ASSETS.md](docs/ASSETS.md)).
3. **`src/scene/`** — 3D PBR scene (`@react-three/fiber`), breadboard snap, Bézier/orthogonal wire routing (`wireRouting.ts`), and lazy-loaded `Rapier3D` physics (`PhysicsWorld.tsx`, `RobotChassis.tsx`, `ArticulatedArmPhysics.tsx`).
4. **`src/sim/`** — StrictMode-safe `simBridge.ts` → `simWorker.ts` with electrical solver (`circuitSolver.ts`), RC thermal model (`thermal.ts`), I2C/SPI/UART/MQTT buses, real MCU runners, and Web Serial / BLE bridges.
5. **`src/projects/`** — Zod v2 schema with v1→v2 migration (`projectSchema.ts`), IndexedDB persistence & thumbnails (`projectRepository.ts`), `#p=` share links (`shareLink.ts`), and BOM export (`bom.ts`).
6. **`server/`** — Hardened compilation core (`server/core/`), Vite dev middleware, and standalone Dockerized compile service (`server/compile-service/`) with SHA-256 caching, queueing, rate limiting, and `/capabilities`.

---

## Known Limits

- Live C++/`.ino` compilation for AVR and RP2040 requires `arduino-cli` + board cores on the compile server; unavailable boards are gracefully disabled via `/capabilities` while presets, Python scripts, and manual `.hex`/`.uf2`/`.wasm` uploads remain usable.
- ESP32-S3 remote compilation is not enabled on the default compile service (use presets or upload `.wasm`).
- Web Serial and Web Bluetooth (BLE NUS) require a Chromium-based browser over HTTPS (or `localhost`). See [docs/PHYSICAL_HTTP.md](docs/PHYSICAL_HTTP.md) for physical hardware HTTP notes.

---

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

Licensed under the [MIT License](LICENSE).
