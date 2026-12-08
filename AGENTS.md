# Agent Instructions

## Package Manager
Use **npm**: `npm install`, `npm run dev -- --port 5174`, `npm test`, `npm run build`

## File-Scoped Commands
| Task | Command |
|------|---------|
| Typecheck | `npx tsc --noEmit` |
| Single test | `npx vitest run src/sim/__tests__/circuitSolver.test.ts` |
| Full tests | `npm test` |
| Build | `npm run build` |

## Commit Attribution
AI commits MUST include:
```
Co-Authored-By: Gemini 4 Hydrogen <noreply@example.com>
```

## Architecture & Conventions
- `src/catalog/components.ts`: Declarative component manifest (pins, roles, optional `.glb` `modelUrl`, `breadboardFootprint`).
- `src/sim/circuitSolver.ts`: Union-Find netlist, short/overvoltage/LED-overcurrent solver, dynamic pin bindings.
- `src/sim/mcu/`: Real firmware runners (`avrRunner.ts`, `rp2040Runner.ts`, `esp32Runner.ts`) stepped inside `src/sim/simWorker.ts`.
- `src/scene/parts/`: Modular PBR meshes, `CanvasTexture` PCB silkscreens, and `GltfPart.tsx` Draco `.glb` wrapper with procedural fallback.
- `src/scene/RobotChassis.tsx` & `src/scene/PhysicsWorld.tsx`: `Rapier3D` arena physics (`MotorModel.AccelerationBased` + `isWorldAlive` guard).
- `src/projects/projectStore.ts`: 6 starter projects + `localStorage` and `.dycth.json` export/import.
- `server/compilerMiddleware.ts`: Vite dev endpoint `POST /api/compile` (`arduino-cli`).
- Keep `src/sim/simBridge.ts` safe under React 18 `<StrictMode>` (`ensureWorker()` recreates terminated workers).
- See `ROADMAP.md` for completed milestones and upcoming stages (`E2`–`E4`).
