# Contexto Técnico — DycTh 3D (Handoff para Próximas Etapas)

Documento de referência arquitetural para agentes trabalhando na etapa **E8**. Consulte `AGENTS.md` para comandos/regras curtas e `ROADMAP.md` para status dos marcos.

---

## 1. Estado Atual Implementado (Etapas VS1–VS4 + E1–E7)

- **Commits base:** `c15a84e` (E2), `79bb646` (E3), `520a9bf` (E4), `ea3ff8f` (E5), `55d066d` (E6) + E7 no branch `christopherdondici/feat/pbr-3d-models-and-roadmap`.
- **Suíte atual verificada:** `19` arquivos de teste / `73` testes passando (`npm test`), `npx tsc --noEmit` limpo, `npm run build` sem chunks vazios.
- **Arquitetura de execução:**
  - **UI & Estado (`src/App.tsx`, `src/hooks/useCircuitHistory.ts`):** gerencia `components: PlacedComponent[]`, `wires: WireConnection[]`, `arenaConfig?: ArenaConfig` e `workbenchPhysics` com histórico Undo/Redo (`50` snapshots, batch de arraste), `viewMode` (`workbench | obstacles | line-track`), `BLANK_PROJECT` / `STARTER_PROJECTS` / `localStorage` (`src/projects/projectStore.ts`), `SelectionToolbar.tsx`, atalhos globais, busca/categorias recolhíveis + miniaturas SVG (`ComponentIcon.tsx`) em `ComponentPalette.tsx`, `ArenaEditorPanel.tsx` e abas compactas em `ControlPanel.tsx` (`Código` | `Lab & IoT` | `Inspetor` | `Serial`).
  - **Bridge & Worker (`src/sim/simBridge.ts` → `src/sim/simWorker.ts`):** Worker ES executa em loop (`stepFrame`) o solver elétrico (`src/sim/circuitSolver.ts` — incluindo `battery_lipo`, `regulator_7805`, `reverse_polarity`, `powerBudget`, `spiBindings`, `uartLinks`, `stepperBindings`, `dht22Bindings`, `armAngles` e matriz `keypad_4x4`), `stepper.ts` (`advanceA4988Stepper`, `sampleQuadratureEncoder`) e os runners de MCU:
    - `AvrUnoRunner` (`avr8js`: `arduino_uno`, `arduino_nano` com `A6/A7`, `arduino_mega` ATmega2560 com `D0–D53`/`A0–A15`/4 UARTs, `AVRTWI`, `AVRSPI`, `Ws2812Decoder`, HC-SR04)
    - `Rp2040PicoRunner` (`rp2040js`: `rpi_pico` e `rpi_pico_w` com ponte CYW43 → `VirtualMqttBroker`, `RPI2C`, `RPSPI`, `RPUART`, `.uf2`/`.bin`/`.hex`)
    - `Esp32WasmRunner` (`@hdevlop/esp32-wasm`: `esp32_devkit` e `esp32_s3`, I2C/SPI/UART hooks, `pixelsShow`, `tcpConnect` → `VirtualMqttBroker` + `httpOverFetch`)
    - `RpiPythonRunner` (`src/sim/mcu/rpiPythonRunner.ts` + `rpiPresets.ts`: VM Python cooperativa offline para `rpi_sbc`)
  - **Barramentos I2C & SPI (`src/sim/i2c/`, `src/sim/spi/spiBus.ts`):** `i2cBus.ts`, `ssd1306.ts` (`0x3C`), `lcd1602.ts` (`0x27`), `mpu6050.ts` (`0x68`), `SpiControllerBridge`, `MicroSdSpiDevice` e `Nrf24RadioDevice` + `VirtualRfAir`.
  - **Bancada & Cena 3D (`src/scene/`):** `SceneCanvas.tsx` (lazy), `WorkbenchScene.tsx`, `BreadboardMesh.tsx`, `breadboardSnap.ts`, `PartMesh3D.tsx`, `GltfPart.tsx` + malhas PBR em `src/scene/parts/` (`McuMeshes.tsx`, `ModulesE3Meshes.tsx`, `ModulesE6Meshes.tsx`, `ModulesE7Meshes.tsx`).
  - **Física Arena & Bancada (`PhysicsWorld.tsx`, `RobotChassis.tsx`, `ArticulatedArmPhysics.tsx`):** `Rapier3D` com `ArenaConfig` editável (`obstacles`, `terrains`, `ramps`, `grabbables`), chassi `2wd`/`4wd`/`tracked` com encoders de quadratura A/B nas rodas, braço articulado `robot_arm_3dof` (`RevoluteImpulseJoint` + `PrismaticImpulseJoint`) e toggle experimental *"Física na Bancada"*.
  - **Compilação (`server/compilerMiddleware.ts`):** endpoint `POST /api/compile` (Vite dev) com cache SHA-256 para `arduino_uno`, `arduino_nano`, `arduino_mega`, `rpi_pico`, `rpi_pico_w`, `esp32_devkit` e `esp32_s3`.

---

## 2. Armadilhas Conhecidas (Não Repetir)

1. **`React.StrictMode` + Web Worker:** em desenvolvimento o React 18 monta, desmonta e remonta efeitos. `SimBridge.ensureWorker()` precisa sempre recriar workers encerrados.
2. **`Rapier3D` lifecycle (`isWorldAlive`):** cleanup assíncrono (`queueMicrotask(() => world.free())`) pode rodar antes/durante desmontagens do `RobotChassis`. Toda chamada a `world` dentro de `useFrame` ou `cleanup()` DEVE checar `isWorldAlive(world)`.
3. **Raycasting da Protoboard (`BreadboardMesh.tsx`):** os 420 furos em `instancedMesh` interceptam cliques (`onClick`), enquanto `PartMesh3D` + `WorkbenchScene` usam `onPointerDown` + limiar `> 4px` para arraste. Mantenha a supressão de `onPinClick` após arraste (`suppressClickRef` / `e.delta > 4`) e `e.stopPropagation()` no `onClick` de `PartMesh3D` para preservar seleção limpa sem fios acidentais.
4. **Chunks Vite (`vite.config.ts`):** `avr8js` e `rp2040js` só existem no bundle do `simWorker.ts`; colocá-los em `build.rollupOptions.output.manualChunks` gera aviso de chunk vazio (`0 kB`).
5. **Ferramentas externas neste ambiente Windows:** `arduino-cli` e Docker/`em++` não estão no `PATH` desta máquina (testes em `server/__tests__/compilerMiddleware.test.ts` injetam executores mockados), e `git push` falha por certificado proxy (`SEC_E_UNTRUSTED_ROOT`), devendo os commits ficarem locais.

---

## 3. Especificação das Próximas Etapas (Implementar Uma Por Vez)

### Etapa E5 — UX Intuitiva, Bancada Livre & Qualidade de Vida (CONCLUÍDA)
- Implementada com `BLANK_PROJECT`, `deleteSavedProject`, `duplicateProject`, `findFreeSlotXZ`, `useCircuitHistory`, distinção clique vs. arraste (`> 4px`), `SelectionToolbar.tsx`, atalhos globais, busca/categorias recolhíveis em `ComponentPalette.tsx` e abas com indicador de falhas em `ControlPanel.tsx`.

### Etapa E6 — Ecossistema Multi-Placas (Arduinos, ESP32, RPi Python) & Protocolos (CONCLUÍDA)
- Implementadas as placas `arduino_nano`, `arduino_mega`, `rpi_pico_w`, `esp32_s3` e `rpi_sbc` (com VM Python cooperativa `rpiPythonRunner.ts` + `rpiPresets.ts`), barramento SPI compartilhado (`spiBus.ts` com `microsd_module` e `nrf24_radio`), ponte UART inter-placas (`TX ↔ RX`), fontes `battery_lipo` (`7.4V`/`11.1V`) + `regulator_7805`, orçamento `mA` e detecção de `reverse_polarity`/`power_overload`.

### Etapa E7 — Física Avançada (`Rapier3D`), Robótica Articulada & Editor de Arena 3D (CONCLUÍDA)
- Implementados `stepper_nema17` + `a4988` (`stepper.ts`), encoders de quadratura A/B nas rodas, `dht22`, `lcd_16x2` (`0x27`), `keypad_4x4` clicável em 3D, `robot_arm_3dof` (`ArticulatedArmPhysics.tsx`), chassi configurável (`2wd`/`4wd`/`tracked`), `ArenaEditorPanel.tsx` + `arenaConfig?: ArenaConfig` opcional, toggle experimental *"Física na Bancada"* e miniaturas SVG (`ComponentIcon.tsx`) na paleta.

### Etapa E8 — Acabamento Visual 3D PBR, Roteamento de Fios & Ecossistema Complexo (PRÓXIMA)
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
