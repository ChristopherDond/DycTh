# Contexto Técnico — DycTh 3D (Handoff para Próximas Etapas)

Documento de referência arquitetural para agentes trabalhando nas etapas **E5–E8**. Consulte `AGENTS.md` para comandos/regras curtas e `ROADMAP.md` para status dos marcos.

---

## 1. Estado Atual Implementado (Etapas VS1–VS4 + E1–E4)

- **Commits base:** `c15a84e` (E2), `79bb646` (E3), `520a9bf` (E4) no branch `christopherdondici/feat/pbr-3d-models-and-roadmap`.
- **Suíte atual verificada:** `14` arquivos de teste / `52` testes passando (`npm test`), `npx tsc --noEmit` limpo, `npm run build` sem chunks vazios.
- **Arquitetura de execução:**
  - **UI & Estado (`src/App.tsx`):** gerencia `components: PlacedComponent[]`, `wires: WireConnection[]`, `viewMode` (`workbench | obstacles | line-track`), `STARTER_PROJECTS` / `localStorage` (`src/projects/projectStore.ts`) e envia topologia para `SimBridge`.
  - **Bridge & Worker (`src/sim/simBridge.ts` → `src/sim/simWorker.ts`):** Worker ES executa em loop (`stepFrame`) o solver elétrico (`src/sim/circuitSolver.ts`) e os runners de MCU:
    - `AvrUnoRunner` (`avr8js`, `AVRTWI` I2C, `Ws2812Decoder`, HC-SR04 echo timing)
    - `Rp2040PicoRunner` (`rp2040js`, `RPI2C` I2C, `.uf2`/`.bin`/`.hex`)
    - `Esp32WasmRunner` (`@hdevlop/esp32-wasm`, I2C hooks, `pixelsShow`, `tcpConnect` roteado para `VirtualMqttBroker` + `httpOverFetch` em `src/sim/iot/mqttBridge.ts`)
  - **Barramento I2C & Módulos (`src/sim/i2c/`):** `i2cBus.ts`, `ssd1306.ts` (`0x3C`, framebuffer 128×64), `mpu6050.ts` (`0x68`).
  - **Bancada & Cena 3D (`src/scene/`):** `SceneCanvas.tsx` (lazy), `WorkbenchScene.tsx`, `BreadboardMesh.tsx` (420 furos via `instancedMesh`), `breadboardSnap.ts`, `PartMesh3D.tsx`, `GltfPart.tsx` + malhas modulares em `src/scene/parts/`.
  - **Física Arena (`src/scene/PhysicsWorld.tsx` + `src/scene/RobotChassis.tsx`):** `Rapier3D` monta chassi diferencial + hardware real conectado (`resolveMountedRobotHardware`), raycast HC-SR04 (com servo radar `computeRadarRayLocal`), sensores IR (`lineTrack.ts`), rampas 10°, terrenos (`asphalt`, `grass`, `ice`) e curva torque-velocidade DC (`src/sim/hbridge.ts`).
  - **Compilação (`server/compilerMiddleware.ts`):** endpoint `POST /api/compile` (Vite dev) com cache SHA-256 para `arduino_uno`, `rpi_pico` e `esp32_devkit`.

---

## 2. Armadilhas Conhecidas (Não Repetir)

1. **`React.StrictMode` + Web Worker:** em desenvolvimento o React 18 monta, desmonta e remonta efeitos. `SimBridge.ensureWorker()` precisa sempre recriar workers encerrados.
2. **`Rapier3D` lifecycle (`isWorldAlive`):** cleanup assíncrono (`queueMicrotask(() => world.free())`) pode rodar antes/durante desmontagens do `RobotChassis`. Toda chamada a `world` dentro de `useFrame` ou `cleanup()` DEVE checar `isWorldAlive(world)`.
3. **Raycasting da Protoboard (`BreadboardMesh.tsx`):** os 420 furos em `instancedMesh` interceptam cliques (`onClick`) e iniciam `pendingWireStart`, enquanto `PartMesh3D` usa `onPointerDown` para seleção/arraste. Qualquer melhoria em UX (E5) precisa distinguir clique de arraste (`> 4px`) para não iniciar fios acidentalmente ao mover ou clicar na protoboard.
4. **Chunks Vite (`vite.config.ts`):** `avr8js` e `rp2040js` só existem no bundle do `simWorker.ts`; colocá-los em `build.rollupOptions.output.manualChunks` gera aviso de chunk vazio (`0 kB`).
5. **Ferramentas externas neste ambiente Windows:** `arduino-cli` e Docker/`em++` não estão no `PATH` desta máquina (testes em `server/__tests__/compilerMiddleware.test.ts` injetam executores mockados), e `git push` falha por certificado proxy (`SEC_E_UNTRUSTED_ROOT`), devendo os commits ficarem locais.

---

## 3. Especificação das Próximas Etapas (Implementar Uma Por Vez)

### Etapa E5 — UX Intuitiva, Bancada Livre & Qualidade de Vida (PRÓXIMA)
**Objetivo:** Permitir criar circuitos do zero com facilidade e corrigir o atrito atual para selecionar, mover e apagar peças (especialmente a protoboard).
- **Bancada Vazia & Gestão (`projectStore.ts`, `App.tsx`):**
  - Criar `BLANK_PROJECT` (`id: 'blank-workbench'`, `components: []`, `wires: []`) e botões na barra superior: `+ Nova Bancada`, `Limpar Bancada`, `Duplicar Projeto`, `Excluir Projeto Salvo` (`deleteSavedProject(id)`) + edição do nome do projeto.
  - Posicionamento inteligente (`findFreeSlotXZ`) para novas peças não nascerem empilhadas em cima de protoboard/MCU.
- **Seleção, Exclusão & Histórico (`useCircuitHistory.ts`, `WorkbenchScene.tsx`, `BreadboardMesh.tsx`, `SelectionToolbar.tsx`, `App.tsx`):**
  - Registrar `pointerDown` vs `pointerUp`; se distância > `4px` (ou arraste da protoboard), suprimir `onPinClick` / `pendingWireStart`. Borda plástica externa da protoboard seleciona o componente sem abrir modo de fio.
  - Atalhos globais (apenas quando foco não está em `INPUT`/`TEXTAREA`/`SELECT`): `Delete`/`Backspace` apaga peça selecionada (+ seus fios) ou fio selecionado; `R` gira `90°` mantendo snap na protoboard; `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) Undo/Redo (`useCircuitHistory` com até 50 snapshots, registrando só no fim do arraste); `Ctrl+D` duplica peça; `Escape` limpa fio pendente/captura/seleção.
  - Componente flutuante `SelectionToolbar.tsx` dentro da viewport 3D exibindo ações diretas (`Girar 90°`, `Duplicar`, `Excluir`) sempre que houver item ou fio selecionado.
- **Paleta & Painel Compacto (`ComponentPalette.tsx`, `ControlPanel.tsx`):**
  - Campo de busca/filtro na paleta e categorias recolhíveis.
  - Reorganizar `ControlPanel.tsx`: cabeçalho fixo (`Play/Pause`, `Reset`, `Som`, `Velocidade` + card do **Item Selecionado** sempre no topo) e abas abaixo (`Código` | `Lab & IoT` | `Inspetor` | `Serial`) com indicador quando houver `telemetry.faults`.
- **Verificação E5:** testes unitários em `useCircuitHistory.test.ts` e `projectStore.test.ts`; checagem visual em `vite dev` criando bancada vazia, arrastando protoboard, apagando por tecla `Delete` e barra flutuante, e restaurando com `Ctrl+Z`.

### Etapa E6 — Ecossistema Multi-Placas (Arduinos, ESP32, RPi Python) & Protocolos
**Objetivo:** Expandir para múltiplas famílias Arduino/ESP32 e Raspberry Pi programável em Python, com SPI, UART inter-placas e proteção elétrica realista.
- **Novas Placas (`components.ts`, `McuMeshes.tsx`, `avrRunner.ts`, `compilerMiddleware.ts`):**
  - `arduino_nano` (`D0–D13`, `A0–A7`, FQBN `arduino:avr:nano`, footprint opcional na protoboard).
  - `arduino_mega` (ATmega2560 no `avr8js`: `D0–D53`, `A0–A15`, 4 UARTs `TX0/RX0..TX3/RX3`, ports estendidos, FQBN `arduino:avr:mega`).
  - `rpi_pico_w` (`rp2040js` + bridge Wi-Fi virtual CYW43 conectado ao `VirtualMqttBroker`) e `esp32_s3` (pinagem S3 + presets).
- **Raspberry Pi SBC Python (`src/sim/mcu/rpiPythonRunner.ts`, `rpiPresets.ts`):**
  - Placa `rpi_sbc` (header 40 pinos `GPIO2–GPIO27`, I2C `SDA1/SCL1`, SPI `MOSI/MISO/SCLK/CE0`, `TXD/RXD`, `3V3`/`5V`/`GND`).
  - Runner cooperativo offline no `simWorker.ts` suportando subset Python real (`gpiozero`, `RPi.GPIO`, `time.sleep`, `smbus2.SMBus`, `spidev.SpiDev`, `serial.Serial`, `paho.mqtt`, `print`) fatiado por `durationUs` sem exigir boot Linux ARM64 nem CDN externo.
- **Protocolos & Energia (`src/sim/spi/spiBus.ts`, `circuitSolver.ts`, `simWorker.ts`):**
  - Barramento SPI compartilhado (`AVRSPI`, `RPSPI`, ESP32 e `spidev`) ligado a `microsd_module` (sistema de arquivos em memória) e `nrf24_radio`.
  - Ligação UART inter-placas (`TX ↔ RX` entre quaisquer MCUs conectadas na mesa) trocando bytes serialmente.
  - Fontes `battery_lipo` (`7.4V`/`11.1V`), `regulator_7805` (conversão para `5V` com limite de corrente), orçamento total em `mA` e detecção de `reverse_polarity` / sobrecarga.
- **Verificação E6:** testes `spiBus.test.ts`, `rpiPythonRunner.test.ts`, expansão de `avrIntegration.test.ts` e `circuitSolver.test.ts`.

### Etapa E7 — Física Avançada (`Rapier3D`), Robótica Articulada & Editor de Arena 3D
**Objetivo:** Suportar braços robóticos articulados manipulando objetos, motores de passo/encoders, chassi configurável e arenas editáveis salvas no projeto.
- **Atuadores & Sensores (`components.ts`, `src/sim/stepper.ts`, `circuitSolver.ts`):**
  - `stepper_nema17` + driver `a4988` (`STEP`/`DIR`/`EN`), **Encoders de quadratura** A/B acoplados às rodas alimentando interrupções na MCU.
  - `dht22` (sliders temperatura/umidade no inspetor), `lcd_16x2` (`I2C 0x27` PCF8574 com textura ao vivo) e `keypad_4x4` clicável em 3D.
- **Mecanismos Articulados no `Rapier3D` (`RobotChassis.tsx`, `src/scene/ArticulatedArmPhysics.tsx`):**
  - `robot_arm_3dof` (base/ombro/cotovelo/garra) com `RevoluteImpulseJoint` e `PrismaticImpulseJoint` dirigidos por sinais de servo reais, capaz de empurrar e segurar cubos/esferas dinâmicas.
  - Chassi configurável nas `props`: `2wd`, `4wd` ou `tracked`.
- **Editor de Arena 3D (`PhysicsWorld.tsx`, `src/components/ArenaEditorPanel.tsx`, `projectStore.ts`):**
  - Campo opcional `arenaConfig?: ArenaConfig` em `SimProject` para criar/mover/apagar obstáculos, paredes, rampas, zonas de terreno e blocos pegáveis, mais toggle experimental *"Física na Bancada"* para testar servos/braços com objetos.
- **Verificação E7:** `stepper.test.ts`, `articulatedArm.test.ts`, `robotPhysics.test.ts` estendido (4WD + encoder + manipulação sem `NaN`).

### Etapa E8 — Acabamento Visual 3D PBR, Roteamento de Fios & Ecossistema Complexo
**Objetivo:** Elevar qualidade visual PBR de placas e cabos e entregar projetos multi-placa completos.
- **Malhas PBR & `.glb` opcional (`src/scene/parts/`):**
  - Conectores USB-B/C e jack P4 realistas, pinos dourados, serigrafias `CanvasTexture` com nomes legíveis de pinos em todas as placas, guia/pipeline opcional de `.glb` Draco em `public/models/`.
- **Roteamento Inteligente de Fios (`src/scene/wireRouting.ts`, `WireMesh3D.tsx`):**
  - Cálculo de trajetória evitando colisão com AABBs de placas/protoboards (curvas elevadas e modo ortogonal 90°), mais tooltip discreto no fio selecionado.
- **Ecossistema Complexo (`CodeEditorPanel.tsx`, `projectStore.ts`):**
  - Suporte básico a múltiplos arquivos/abas por placa (`.ino`/`.h` ou módulos `.py`) e 3 projetos avançados integrando `Arduino + ESP32 + Raspberry Pi` (ex.: célula robótica 3-DOF ou gateway MQTT+UART).
- **Verificação E8:** `wireRouting.test.ts`, suíte completa e revisão visual de todas as placas e modos 3D.

---

## 4. Protocolo de Trabalho por Etapa

1. Ler `AGENTS.md`, `ROADMAP.md` e o bloco da etapa atual neste arquivo.
2. Implementar apenas a etapa solicitada com testes automatizados para toda lógica não trivial.
3. Rodar `npx tsc --noEmit && npm test && npm run build` após a última edição.
4. Atualizar a seção **Concluído** de `ROADMAP.md` e a seção **Estado Atual** deste `contexto.md` antes de commitar localmente.
