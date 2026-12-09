# DycTh 3D

Simulador 3D de eletrônica, IoT e robótica no navegador (estilo Tinkercad 3D). Monte circuitos na bancada 3D, escreva código multi-arquivo (`.ino`/`.h`/`.cpp`/`.py`) e execute em CPUs reais emuladas no Web Worker, sem hardware.

**Público-alvo:** alunos iniciantes (ensino técnico/superior) e professores.

## Como rodar

Requisitos: Node 20+ e npm.

```bash
npm install
npm run dev -- --port 5174   # http://localhost:5174
```

| Script | O que faz |
|---|---|
| `npm run typecheck` | `tsc` do front (`tsconfig.json`) e de `server/`, `scripts/` e configs (`tsconfig.node.json`) |
| `npm test` | Vitest (unitários, integração com emuladores e testes do serviço de compilação) |
| `npm run test:e2e` | Playwright (builda, sobe `vite preview` e testa no Chromium). Antes, rode `npx playwright install chromium` |
| `npm run build` | typecheck + `vite build` em `dist/` |
| `npm run build:server` | compila o serviço standalone `server/compile-service/` em `dist-server/` |
| `npm run build:presets` | compila os presets AVR via `arduino-cli` em `src/sim/generated/presetBinaries.ts` |

## Variáveis de ambiente

Nenhuma é obrigatória no `npm run dev`. Para deploy com serviço de compilação remoto (Vercel + VM OCI ARM64), veja `.env.example` e [docs/DEPLOY.md](docs/DEPLOY.md).

## Arquitetura

1. `src/App.tsx`: estado da bancada, histórico Undo/Redo (`useCircuitHistory`), projetos (`projectStore`/`projectRepository`) e alertas acessíveis.
2. `src/catalog/components.ts`: catálogo completo de placas (`Uno`, `Nano`, `Mega`, `Pico`, `Pico W`, `ESP32`, `ESP32-S3`, `RPi SBC`), módulos I2C/SPI, atuadores e sensores.
3. `src/scene/`: cena 3D PBR (`@react-three/fiber`), snap na protoboard, roteamento de fios (`wireRouting.ts`), arena física `Rapier3D` (`PhysicsWorld.tsx`, `RobotChassis.tsx`, `ArticulatedArmPhysics.tsx`).
4. `src/sim/simBridge.ts` → `src/sim/simWorker.ts`: ponte segura para StrictMode e Web Worker com solver elétrico (`circuitSolver.ts`), barramentos I2C/SPI/UART/MQTT e runners reais (`avr8js`, `rp2040js`, `@hdevlop/esp32-wasm`, `rpiPythonRunner.ts`).
5. `src/projects/`: schema Zod v2 + migração v1→v2 (`projectSchema.ts`), persistência assíncrona IndexedDB + cache de binários por `binaryHash` (`projectRepository.ts`).
6. `server/core/` + `server/compilerMiddleware.ts` + `server/compile-service/`: compilação segura com sanitização de `#include`/arquivos extras/`stderr`, cache SHA-256 com eviction, fila, rate limit, CORS por allowlist e `/capabilities`.

## Limites conhecidos

- Compilação local/remota de AVR e RP2040 depende de `arduino-cli` + cores instalados no servidor; placas sem core disponível aparecem desabilitadas via `/capabilities`.
- Compilação ESP32 WASM não está ativa no serviço de compilação padrão (use presets ou carregue `.wasm`).
- Presets sem artefato compilado usam binários manuais (`binarySource: 'handwritten'`), indicados na UI.

## Como contribuir

1. Uma mudança por vez, com testes para toda lógica não trivial.
2. Antes de abrir PR: `npm run typecheck && npm run build:server && npm test && npm run build`.
3. Commits no formato Conventional Commits.
