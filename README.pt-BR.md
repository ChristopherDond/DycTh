<div align="center">

# DycTh 3D

**Simulador 3D open-source de eletrônica, IoT e robótica no navegador.**

Monte circuitos na bancada 3D, escreva código multi-arquivo (`.ino`, `.h`, `.cpp`, `.py`) e execute em microcontroladores reais emulados no Web Worker — sem precisar de hardware.

[![CI](https://github.com/ChristopherDond/DycTh/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopherDond/DycTh/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6.svg)](package.json)
[![React Three Fiber](https://img.shields.io/badge/3D-React%20Three%20Fiber%20%2B%20Rapier3D-black.svg)](package.json)

**[Demo Online](https://dycth.vercel.app/)** · **[Read in English](README.md)** · **[Como Contribuir](CONTRIBUTING.md)** · **[Roadmap](ROADMAP.md)**

<br />

<img src="docs/images/workbench-iot.png" alt="Bancada 3D Multi-Placa IoT no DycTh 3D" width="900" />

</div>

---

## Destaques

- **Emulação Real de CPUs no Web Worker:** Rode firmware compilado em **Arduino Uno**, **Nano**, **Mega 2560** (`avr8js`), **Raspberry Pi Pico / Pico W** (`rp2040js`), **ESP32 / ESP32-S3** (`@hdevlop/esp32-wasm`) e **Raspberry Pi SBC** (VM Python cooperativa offline com `gpiozero`, `RPi.GPIO`, `smbus2`, `spidev`, `serial` e `paho.mqtt`).
- **35 Componentes 3D `.glb` Customizados:** Placas MCU/SBC, protoboard de 420 pontos com encaixe automático, resistores, LEDs, botões, teclado 4×4, OLED SSD1306 (128×64), LCD 16×2 I2C, anel NeoPixel 8× WS2812, IMU MPU6050, DHT22, HC-SR04, sensores IR, relé, L298N, A4988 + motor NEMA 17, servos, bateria LiPo, microSD, rádio nRF24L01 e braço robótico articulado 3-DOF.
- **Solver Elétrico e Modelo Térmico:** Detecção de curto-circuito, sobretensão, queima de LED sem resistor, polaridade invertida e orçamento de corrente (`mA`), além de rede térmica RC (`°C`, potência em `W`, dissipador/ventilador e alerta de superaquecimento).
- **Arena Física 3D (`Rapier3D`):** Carregamento sob demanda para robôs desviadores de obstáculos (`HC-SR04` com raycast) e seguidores de linha (`2× IR`), chassi configurável (`2WD`, `4WD`, esteira), zonas de atrito, rampas e manipulação de objetos com braço robótico 3-DOF.
- **Instrumentos de Lab & IoT:** Mini Osciloscópio / Analisador PWM, Multímetro Virtual, Analisador Lógico de 8 canais (export CSV), `VirtualMqttBroker` embutido e painel de telemetria ao vivo.
- **Ponte com Hardware Físico:** Conecte placas reais via **Web Serial (USB)**, **Web Bluetooth (BLE NUS)** ou **MQTT bidirecional (WSS)**.
- **Feito para Ensino e Compartilhamento:** Tutoriais guiados interativos, modo desafio (`.dycth-challenge.json`), links compartilháveis (`#p=`), exportação de BOM (`.csv`), persistência em IndexedDB com backup/restauração completa, temas claro/escuro e acessibilidade WCAG 2.1 AA.

---

## Galeria

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/home.png" alt="Tela Inicial Meus Projetos" />
      <br /><sub><b>Tela Inicial ("Meus projetos")</b> — Projetos salvos, exemplos e tutoriais</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/arena-robot.png" alt="Arena Física 3D com Robô Desviador de Obstáculos" />
      <br /><sub><b>Arena Física 3D</b> — Desvio de obstáculos com Rapier3D e raycast HC-SR04</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/robotics-3dof.png" alt="Célula Robótica 3-DOF" />
      <br /><sub><b>Célula Robótica 3-DOF</b> — Arduino Mega 2560, braço articulado, NEMA 17 e LiPo</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/workbench-iot.png" alt="Gateway IoT Multi-Placa" />
      <br /><sub><b>Gateway IoT Multi-Placa</b> — Raspberry Pi (Python) + ESP32 + Nano + LCD 16×2 I2C</sub>
    </td>
  </tr>
</table>

---

## Como rodar

Acesse direto em **[dycth.vercel.app](https://dycth.vercel.app/)** ou rode localmente:

**Requisitos:** Node.js 20+ e npm.

```bash
git clone https://github.com/ChristopherDond/DycTh.git
cd DycTh
npm install
npm run dev -- --port 5174   # http://localhost:5174
```

### Scripts disponíveis

| Script | O que faz |
|---|---|
| `npm run dev -- --port 5174` | Sobe o servidor de desenvolvimento Vite |
| `npm run typecheck` | `tsc` do front (`tsconfig.json`) e de `server/`, `scripts/` e configs (`tsconfig.node.json`) |
| `npm test` | Vitest (unitários, integração com emuladores e testes do serviço de compilação) |
| `npm run test:e2e` | Playwright + auditoria `axe` (antes, rode `npx playwright install chromium`) |
| `npm run build` | typecheck + `vite build` em `dist/` |
| `npm run build:server` | Compila o serviço standalone `server/compile-service/` em `dist-server/` |
| `npm run build:presets` | Compila os presets AVR via `arduino-cli` em `src/sim/generated/presetBinaries.ts` |

### Variáveis de ambiente

Nenhuma é obrigatória no `npm run dev`. Para deploy com serviço de compilação remoto (Vercel + VM OCI ARM64), veja [`.env.example`](.env.example) e [docs/DEPLOY.md](docs/DEPLOY.md).

---

## Arquitetura resumida

1. **`src/App.tsx`** — Estado da bancada, histórico Undo/Redo (`useCircuitHistory`), projetos e alertas acessíveis.
2. **`src/catalog/`** — Catálogo dos 35 componentes (`components.ts`) e mapeamento `.glb` (`modelAssets.ts`). Você pode auditar os modelos em `?inspect=1` (veja [docs/ASSETS.md](docs/ASSETS.md)).
3. **`src/scene/`** — Cena 3D PBR (`@react-three/fiber`), snap na protoboard, roteamento de fios (`wireRouting.ts`) e arena física `Rapier3D` sob demanda (`PhysicsWorld.tsx`, `RobotChassis.tsx`, `ArticulatedArmPhysics.tsx`).
4. **`src/sim/`** — Ponte `simBridge.ts` → `simWorker.ts` segura para StrictMode com solver elétrico (`circuitSolver.ts`), modelo térmico (`thermal.ts`), barramentos I2C/SPI/UART/MQTT, runners reais e pontes Web Serial / BLE.
5. **`src/projects/`** — Schema Zod v2 + migração v1→v2 (`projectSchema.ts`), IndexedDB + miniaturas (`projectRepository.ts`), links `#p=` (`shareLink.ts`) e BOM (`bom.ts`).
6. **`server/`** — Compilação segura (`server/core/`), middleware Vite e serviço standalone Dockerizado (`server/compile-service/`) com cache SHA-256, fila, rate limit e `/capabilities`.

---

## Limites conhecidos

- Compilação local/remota de AVR e RP2040 depende de `arduino-cli` + cores instalados no servidor; placas indisponíveis ficam desabilitadas via `/capabilities` (presets, scripts Python e upload manual `.hex`/`.uf2`/`.wasm` continuam funcionando).
- Compilação remota de `ESP32-S3` não está ativa no serviço padrão (use presets ou carregue `.wasm`).
- Web Serial e Web Bluetooth (BLE NUS) exigem navegador baseado em Chromium via HTTPS (ou `localhost`). Veja [docs/PHYSICAL_HTTP.md](docs/PHYSICAL_HTTP.md) para detalhes sobre HTTP com hardware físico.

---

## Contribuição e Licença

Contribuições são muito bem-vindas! Veja [CONTRIBUTING.md](CONTRIBUTING.md) antes de abrir um Pull Request.

Distribuído sob a [Licença MIT](LICENSE).
