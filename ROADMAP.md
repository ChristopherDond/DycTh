# DycTh 3D — Roadmap de Evolução

Simulador 3D de IoT e Robótica estilo Tinkercad 3D no navegador (`React Three Fiber` + `Rapier3D` + `avr8js` + `rp2040js` + `@hdevlop/esp32-wasm`).

## Concluído
- **VS1–VS4 (Core Tinkercad 3D + Arena Física):**
  - 3 placas reais no Web Worker: Arduino Uno (`avr8js`), Raspberry Pi Pico (`rp2040js`) e ESP32 DevKit (`@hdevlop/esp32-wasm`).
  - Solver elétrico (`circuitSolver.ts`): protoboard 300 pts, detecção de curto-circuito, sobretensão (`5V` em pino `3.3V`), corrente em série e queima de LED sem resistor (`>35mA`).
  - Bancada 3D interativa com fios jumper em curva Bézier, botões, potenciômetros, servo SG90 (`0°–180°`), buzzer Web Audio, HC-SR04 e IR TCRT5000.
  - Arena Física `Rapier3D` (Obstáculos HC-SR04 + Seguidor de Linha 2× IR), 6 projetos prontos e persistência (`localStorage` + `.dycth.json`).
- **Etapa E1 (Modelos 3D PBR & Iluminação de Estúdio):**
  - `src/scene/parts/` modularizado com `RoundedBox`, serigrafias PCB em `CanvasTexture` (`pcbTextures.ts`), `<Environment>` (`Lightformer`) + `<ContactShadows>`.
  - Suporte nativo a modelos `.glb` + Draco (`GltfPart.tsx`) com fallback automático para os meshes procedurais.
- **Etapa E2 (Física Melhorada, Snap na Protoboard & Robô Dinâmico):**
  - Snap automático na protoboard (`src/scene/breadboardSnap.ts` + `WorkbenchScene.tsx` + `circuitSolver.ts`) para `led`, `resistor` e `button` (horizontal e 90° cruzando o canal DIP) com contato elétrico automático sem fios extras.
  - Robô dinâmico (`RobotChassis.tsx` + `simWorker.ts` + `simBridge.ts`): monta a placa MCU (`Uno`, `Pico` ou `ESP32`), sensores (`HC-SR04`, `IR`) e `Servo` ativos no circuito, incluindo torre de radar giratória (`Servo + HC-SR04`) com raycast sincronizado.
  - Terrenos e física DC (`PhysicsWorld.tsx` + `hbridge.ts` + `SceneCanvas.tsx` + `ControlPanel.tsx`): ponte de rampas 3D de 10°, zonas de atrito distinto (`asfalto`, `grama`, `gelo`) e curva torque-velocidade dependente de tensão e carga (`payloadMassKg`).

---

## Próximas Etapas

### Etapa E3 — Novos Módulos, Barramento I2C & Instrumentos de Lab (Próxima)
- [ ] **Barramento I2C unificado:** ligar `AVRTWI` (`avr8js`), `RPI2C` (`rp2040js`) e `i2cStart/Write/Read` (`@hdevlop/esp32-wasm`).
- [ ] **Novos componentes:** Display OLED SSD1306 (`0x3C`, tela 128×64 ao vivo em 3D), IMU MPU6050 (`0x68`, lendo aceleração/giro do `Rapier3D`), LDR (sensor de luz), NeoPixel/RGB, Relé 5V e módulo Ponte H avulso.
- [ ] **Instrumentos de Lab:** Mini Osciloscópio / Analisador Lógico de PWM e Multímetro virtual entre dois nós.

### Etapa E4 — Compilação Multi-Placa, IoT (MQTT) & Performance
- [ ] **Compilador expandido (`server/compilerMiddleware.ts`):** suporte a `arduino:avr:uno`, `rp2040:rp2040:rpipico` (`.uf2`/`.bin`) e build ESP32 WASM com cache SHA-256.
- [ ] **IoT Real (ESP32):** bridge HTTP/MQTT WebSocket conectada a um painel de telemetria.
- [ ] **Code-Splitting (`vite.config.ts`):** `manualChunks` + `React.lazy` para reduzir o chunk principal (< 500 kB por chunk).
