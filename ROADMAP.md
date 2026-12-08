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
- **Etapa E3 (Novos Módulos, Barramento I2C & Instrumentos de Lab):**
  - Barramento I2C unificado (`src/sim/i2c/i2cBus.ts`) acoplado a `AVRTWI` (`avr8js`), `RPI2C` (`rp2040js`) e `i2cStart/Write/Read/Stop` (`@hdevlop/esp32-wasm`).
  - 6 novos módulos 3D (`src/scene/parts/ModulesE3Meshes.tsx`): Display OLED SSD1306 (`0x3C`, tela 128×64 ao vivo), IMU MPU6050 (`0x68`, aceleração/giro do `Rapier3D`), Sensor de Luz LDR, Anel NeoPixel 8× WS2812 (`pixelsShow` + decodificador `Ws2812Decoder`), Relé 5V SPDT com comutação real (`COM ↔ NO/NC`) e Módulo Ponte H L298N avulso.
  - Instrumentos de Lab (`LabInstrumentsPanel.tsx`): Mini Osciloscópio / Analisador PWM e Multímetro Virtual entre dois nós (`Tensão DC`, `Continuidade` e `Resistência`).
- **Etapa E4 (Compilação Multi-Placa, IoT MQTT/HTTP & Performance):**
  - Compilador multi-placa (`server/compilerMiddleware.ts` + `CodeEditorPanel.tsx`) com suporte a `arduino:avr:uno`, `rp2040:rp2040:rpipico` (`.uf2`/`.bin`), `@hdevlop/esp32-wasm` (`.wasm`) e cache em disco SHA-256.
  - Bridge IoT para ESP32 (`src/sim/iot/mqttBridge.ts` + `IotTelemetryPanel.tsx`): `VirtualMqttBroker` local embutido sobre `Esp32Socket`, `httpOverFetch`, relay WebSocket opcional (`wss://...`) e painel de telemetria ao vivo.
  - Code-Splitting (`vite.config.ts` `manualChunks` + `React.lazy` em `SceneCanvas`, `LabInstrumentsPanel` e `IotTelemetryPanel`).

---

## Próximas Etapas (Visão E5–E7 — Plataforma Completa Arduino / ESP32 / Raspberry Pi)

### Etapa E5 — Ecossistema Multi-Placas & Protocolos de Campo (Próxima)
- [ ] **Novas placas Arduino, ESP32 e Raspberry Pi:** Arduino Mega 2560 (54 GPIOs + 4 UARTs), Arduino Nano / Pro Mini, ESP32-S3 / C3, Raspberry Pi Pico W (Wi-Fi CYW43) e Raspberry Pi SBC (bridge Python GPIO/I2C/SPI para projetos de visão/automação).
- [ ] **Barramentos SPI & UART Inter-Placas:** `AVRSPI` / `RPSPI` / `spiTransfer` (cartão SD, displays TFT ILI9341, RF nRF24L01/LoRa) e ligação TX↔RX real entre múltiplas MCUs na mesma bancada.
- [ ] **Energia & Proteções realistas:** reguladores 7805/AMS1117, baterias LiPo 7.4V/11.1V, consumo total em mA e fusível térmico/diodo de proteção.

### Etapa E6 — Mecânica Articulada, Física Avançada & Atuadores Industriais
- [ ] **Mecanismos articulados no `Rapier3D`:** braços robóticos multi-DOF acoplados a múltiplos Servos/Steppers, garra com colisão e pega de objetos na arena, juntas prismáticas/dobradiças e esteira rolante.
- [ ] **Atuadores e sensores avançados:** Motor de Passo (`NEMA 17` + driver `A4988`/`TMC2209`), Encoder rotativo/quadratura acoplado às rodas, sensor DHT22 (temperatura/umidade ambiente configurável), teclado matricial 4×4 e matriz de LEDs / LCD 16×2.
- [ ] **Editor de Arena 3D:** posicionar obstáculos, rampas, paredes, alvos e zonas de terreno customizáveis salvos no `.dycth.json`.

### Etapa E7 — Modelos 3D Premium, UX de Bancada & Colaboração
- [ ] **Pacote de ativos `.glb` Draco de alta fidelidade:** malhas detalhadas para placas, módulos, motores e chassis mantendo fallback procedural instantâneo.
- [ ] **Produtividade na Bancada 3D:** desfazer/refazer (`Ctrl+Z`/`Ctrl+Y`), roteamento ortogonal/automático de fios, atalhos de teclado, editor de código com autocomplete/exemplos integrados e importação de bibliotecas Arduino.
- [ ] **Compartilhamento & Modo Aula:** exportação/importação de templates de desafio (circuito inicial + critérios de validação automática).
