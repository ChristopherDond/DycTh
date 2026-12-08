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

---

## Próximas Etapas

### Etapa E2 — Física Melhorada, Snap na Protoboard & Robô Dinâmico (Próxima)
- [ ] **Snap automático na Protoboard (`src/scene/breadboardSnap.ts`):** ao arrastar `led`, `resistor` ou `button` sobre uma protoboard, alinhar nos furos adjacentes e criar contato elétrico automático no `circuitSolver.ts` sem precisar de fios extras.
- [ ] **Robô Dinâmico na Arena (`RobotChassis.tsx`):** ler `components` + `solvedCircuit` para montar apenas os sensores/servos realmente ligados no projeto (ex.: Servo girando o HC-SR04 como radar).
- [ ] **Terrenos & Física DC (`PhysicsWorld.tsx`):** rampas inclinadas 3D, zonas com atrito distinto (asfalto, grama, gelo) e curva de torque dependente da tensão/carga.

### Etapa E3 — Novos Módulos, Barramento I2C & Instrumentos de Lab
- [ ] **Barramento I2C unificado:** ligar `AVRTWI` (`avr8js`), `RPI2C` (`rp2040js`) e `i2cStart/Write/Read` (`@hdevlop/esp32-wasm`).
- [ ] **Novos componentes:** Display OLED SSD1306 (`0x3C`, tela 128×64 ao vivo em 3D), IMU MPU6050 (`0x68`, lendo aceleração/giro do `Rapier3D`), LDR (sensor de luz), NeoPixel/RGB, Relé 5V e módulo Ponte H avulso.
- [ ] **Instrumentos de Lab:** Mini Osciloscópio / Analisador Lógico de PWM e Multímetro virtual entre dois nós.

### Etapa E4 — Compilação Multi-Placa, IoT (MQTT) & Performance
- [ ] **Compilador expandido (`server/compilerMiddleware.ts`):** suporte a `arduino:avr:uno`, `rp2040:rp2040:rpipico` (`.uf2`/`.bin`) e build ESP32 WASM com cache SHA-256.
- [ ] **IoT Real (ESP32):** bridge HTTP/MQTT WebSocket conectada a um painel de telemetria.
- [ ] **Code-Splitting (`vite.config.ts`):** `manualChunks` + `React.lazy` para reduzir o chunk principal (< 500 kB por chunk).
