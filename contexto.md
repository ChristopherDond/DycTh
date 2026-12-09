# Contexto Técnico — DycTh 3D (Handoff para Próximas Etapas)

Documento de referência arquitetural consolidado após a conclusão de todas as etapas **VS1–VS4 + E1–E8**. Consulte `AGENTS.md` para comandos/regras curtas e `ROADMAP.md` para o histórico de marcos.

---

## 1. Estado Atual Implementado (Etapas VS1–VS4 + E1–E8 Concluídas)

- **Commits base:** `c15a84e` (E2), `79bb646` (E3), `520a9bf` (E4), `ea3ff8f` (E5), `55d066d` (E6), `9e9ef25` (E7) + E8 no branch `christopherdondici/feat/pbr-3d-models-and-roadmap`.
- **Suíte atual verificada:** `20` arquivos de teste / `77` testes passando (`npm test`), `npx tsc --noEmit` limpo, `npm run build` sem chunks vazios.
- **Arquitetura de execução:**
  - **UI & Estado (`src/App.tsx`, `src/hooks/useCircuitHistory.ts`):** gerencia `components`, `wires` (com `routeStyle?: 'curved' | 'orthogonal'` e recoloração), `arenaConfig?` e `workbenchPhysics` com histórico Undo/Redo (`50` snapshots), `BLANK_PROJECT` / `STARTER_PROJECTS` (6) / `ADVANCED_PROJECTS` (3 multi-placa) / `localStorage`, `SelectionToolbar.tsx`, atalhos globais, busca/categorias + miniaturas SVG (`ComponentIcon.tsx`) em `ComponentPalette.tsx`, `ArenaEditorPanel.tsx`, editor multi-arquivo (`CodeEditorPanel.tsx`) e abas compactas em `ControlPanel.tsx`.
  - **Bridge & Worker (`src/sim/simBridge.ts` → `src/sim/simWorker.ts`):** Worker ES executa o solver elétrico (`src/sim/circuitSolver.ts`), `stepper.ts` e os runners de 8 placas:
    - `AvrUnoRunner` (`avr8js`: `arduino_uno`, `arduino_nano` com `A6/A7`, `arduino_mega` ATmega2560 com `D0–D53`/`A0–A15`/4 UARTs, `AVRTWI`, `AVRSPI`, `Ws2812Decoder`, HC-SR04)
    - `Rp2040PicoRunner` (`rp2040js`: `rpi_pico` e `rpi_pico_w` com ponte CYW43 → `VirtualMqttBroker`, `RPI2C`, `RPSPI`, `RPUART`)
    - `Esp32WasmRunner` (`@hdevlop/esp32-wasm`: `esp32_devkit` e `esp32_s3`, I2C/SPI/UART/TCP/NeoPixel hooks)
    - `RpiPythonRunner` (`src/sim/mcu/rpiPythonRunner.ts` + `rpiPresets.ts`: VM Python cooperativa offline com imports locais `.py` em `props.files`)
  - **Barramentos I2C & SPI (`src/sim/i2c/`, `src/sim/spi/spiBus.ts`):** `ssd1306.ts` (`0x3C`), `lcd1602.ts` (`0x27`), `mpu6050.ts` (`0x68`), `SpiControllerBridge`, `MicroSdSpiDevice`, `Nrf24RadioDevice` + `VirtualRfAir`.
  - **Bancada & Cena 3D (`src/scene/`):** `SceneCanvas.tsx` (presets de câmera `Perspectiva`/`Topo 2D`), `WorkbenchScene.tsx`, `wireRouting.ts` + `WireMesh3D.tsx` (desvio de AABBs, modo 90°, tooltip 3D e disposal WebGL), `BreadboardMesh.tsx`, `breadboardSnap.ts`, `PartMesh3D.tsx`, `GltfPart.tsx` (`public/models/README.md`) + malhas PBR e serigrafias `CanvasTexture` completas em `src/scene/parts/`.
  - **Física Arena & Bancada (`PhysicsWorld.tsx`, `RobotChassis.tsx`, `ArticulatedArmPhysics.tsx`):** `Rapier3D` com `ArenaConfig` editável, chassi `2wd`/`4wd`/`tracked` com encoders de quadratura A/B, braço articulado `robot_arm_3dof` e *"Física na Bancada"*.
  - **Compilação (`server/compilerMiddleware.ts`):** endpoint `POST /api/compile` multi-placa e multi-arquivo (`.ino` + `.h`/`.cpp` sanitizados) com cache SHA-256.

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

### Etapa E8 — Acabamento Visual 3D PBR, Roteamento de Fios & Ecossistema Complexo (CONCLUÍDA)
- Implementadas serigrafias `CanvasTexture` completas para todas as placas (`Nano`, `Mega`, `Pico W`, `ESP32-S3`, `RPi SBC`), pipeline Draco `.glb` em `public/models/README.md`, roteamento inteligente de fios (`wireRouting.ts` com modo `Curvo` elevado e `Ortogonal 90°`, tooltip 3D, recoloração e disposal WebGL), presets de câmera (`Perspectiva` / `Topo 2D`), editor multi-arquivo (`.ino`/`.h`/`.py` com sanitização no compilador e imports locais na VM Python) e 3 projetos avançados multi-placa (`ADVANCED_PROJECTS`).

---

## 4. Protocolo de Trabalho por Etapa

1. Ler `AGENTS.md`, `ROADMAP.md` e o bloco da etapa atual neste arquivo.
2. Implementar apenas a etapa solicitada com testes automatizados para toda lógica não trivial.
3. Rodar `npx tsc --noEmit && npm test && npm run build` após a última edição.
4. Atualizar a seção **Concluído** de `ROADMAP.md` e a seção **Estado Atual** deste `contexto.md` antes de commitar localmente.
