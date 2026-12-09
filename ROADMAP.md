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
- **Etapa E5 (UX Intuitiva, Bancada Livre & Qualidade de Vida):**
  - Bancada livre & gestão de projetos (`projectStore.ts` + `App.tsx`): `BLANK_PROJECT` (`blank-workbench`), `+ Nova Bancada`, `Limpar Bancada`, `Duplicar`, `Excluir Projeto` (`deleteSavedProject`), edição inline do nome e posicionamento inteligente sem sobreposição (`findFreeSlotXZ`).
  - Seleção, arraste 3D & histórico (`useCircuitHistory.ts`, `WorkbenchScene.tsx`, `BreadboardMesh.tsx`, `PartMesh3D.tsx`, `SelectionToolbar.tsx`): distinção clique vs. arraste (`> 4px`) na protoboard e peças evitando fios acidentais, barra flutuante 3D (`Girar 90°`, `Duplicar`, `Excluir`) e atalhos globais (`Delete`/`Backspace`, `R`, `Ctrl+Z`/`Ctrl+Y`/`Ctrl+Shift+Z`, `Ctrl+D`, `Escape`) com até 50 snapshots.
  - Paleta & painel organizados (`ComponentPalette.tsx`, `ControlPanel.tsx`): busca com normalização de acentos e categorias recolhíveis na paleta; cabeçalho fixo com card do item selecionado no topo e abas compactas (`Código`, `Lab & IoT`, `Inspetor`, `Serial`) com indicador de `telemetry.faults`.
- **Etapa E6 (Ecossistema Multi-Placas & Protocolos SPI/UART/Energia):**
  - 5 novas placas (`components.ts`, `McuMeshes.tsx`, `avrRunner.ts`, `rp2040Runner.ts`, `esp32Runner.ts`, `compilerMiddleware.ts`): `arduino_nano` (`A6`/`A7` + encaixe na protoboard), `arduino_mega` (ATmega2560 `D0–D53`, `A0–A15`, 4 UARTs `USART0–3`), `rpi_pico_w` (CYW43 virtual ligado ao `VirtualMqttBroker`), `esp32_s3` (pinagem S3) e `rpi_sbc` (header 40 pinos).
  - VM Python cooperativa offline (`src/sim/mcu/rpiPythonRunner.ts` + `rpiPresets.ts`) no `simWorker.ts` suportando `gpiozero`, `RPi.GPIO`, `time.sleep`, `smbus2`, `spidev`, `serial`, `paho.mqtt` e `print`.
  - Protocolos & Energia (`src/sim/spi/spiBus.ts`, `circuitSolver.ts`, `simWorker.ts`, `ModulesE6Meshes.tsx`): barramento SPI compartilhado (`AVRSPI`, `RPSPI`, ESP32, `spidev`) com `microsd_module` e `nrf24_radio` (`VirtualRfAir`), ponte UART inter-placas `TX ↔ RX`, `battery_lipo` (`7.4V`/`11.1V`), `regulator_7805` (`5V` / `1000 mA`), orçamento de corrente em `mA` (`powerBudget`) e detecção de `reverse_polarity` / `power_overload`.
- **Etapa E7 (Física Avançada `Rapier3D`, Robótica Articulada, Editor de Arena & Ícones na Paleta):**
  - Atuadores & sensores (`src/sim/stepper.ts`, `src/sim/i2c/lcd1602.ts`, `circuitSolver.ts`, `ModulesE7Meshes.tsx`): `stepper_nema17` + driver `a4988` (`STEP`/`DIR`/`EN`), encoders de quadratura A/B nas rodas (`ENC_LA/LB/RA/RB`), `dht22` (sliders temperatura/umidade), `lcd_16x2` (`I2C 0x27` PCF8574 com textura ao vivo) e `keypad_4x4` clicável em 3D.
  - Robótica articulada & tração (`ArticulatedArmPhysics.tsx`, `RobotChassis.tsx`): `robot_arm_3dof` com `RevoluteImpulseJoint` (base/ombro/cotovelo) e `PrismaticImpulseJoint` (garra) interagindo com cubos/esferas dinâmicas, e chassi configurável (`2wd`, `4wd` e `tracked`).
  - Editor de Arena 3D & Paleta Visual (`PhysicsWorld.tsx`, `ArenaEditorPanel.tsx`, `projectStore.ts`, `ComponentIcon.tsx`, `ComponentPalette.tsx`): `arenaConfig?: ArenaConfig` opcional no `.dycth.json`, toggle experimental *"Física na Bancada"* e miniaturas SVG customizadas para todos os componentes na paleta.
- **Etapa E8 (Acabamento Visual 3D PBR, Roteamento de Fios & Ecossistema Multi-Placa):**
  - Detalhamento PBR & assets (`pcbTextures.ts`, `McuMeshes.tsx`, `public/models/README.md`): serigrafias `CanvasTexture` com nomes legíveis de pinos em todas as placas (`Nano`, `Mega`, `Pico W`, `ESP32-S3`, `RPi SBC`), cavidades metálicas USB-C/Mini-USB/USB-B, pinos dourados no header 40 pinos e guia do pipeline Draco `.glb`.
  - Roteamento inteligente de fios 3D (`src/scene/wireRouting.ts`, `WireMesh3D.tsx`, `WorkbenchScene.tsx`, `SceneCanvas.tsx`): desvio de AABBs rotacionadas em modo `Curvo` elevado e `Ortogonal 90°`, tooltip 3D com comprimento em `mm`, edição de cor/estilo no fio selecionado, disposal WebGL de `TubeGeometry` e presets de câmera (`Perspectiva` / `Topo 2D`).
  - Ecossistema multi-placa & multi-arquivo (`CodeEditorPanel.tsx`, `compilerMiddleware.ts`, `rpiPythonRunner.ts`, `projectStore.ts`): abas multi-arquivo (`.ino`/`.h`/`.cpp` com validação de path + cache SHA-256; módulos `.py` locais na VM Python) e 3 projetos avançados multi-placa (`Gateway IoT RPi+ESP32+Nano`, `Célula Robótica 3-DOF Mega+Braço+NEMA17+LiPo`, `Rede RF 2.4GHz RPi+PicoW+nRF24+MicroSD`).

---

## Status do Roadmap
Todas as etapas planejadas (**VS1–VS4** e **E1–E8**) foram concluídas e verificadas (`20` arquivos / `77` testes passando, `tsc` limpo e `vite build` sem chunks vazios).
