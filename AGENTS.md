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

## Context & Roadmap
- Architecture, known pitfalls, and stage specs (`E5`–`E8`): see `contexto.md`.
- Milestones and completion status: see `ROADMAP.md`.

## Critical Invariants
- Keep `src/sim/simBridge.ts` safe under React 18 `<StrictMode>` (`ensureWorker()` recreates terminated workers).
- Guard `Rapier3D` disposal and frame callbacks with `isWorldAlive(world)` (`src/scene/PhysicsWorld.tsx`, `src/scene/RobotChassis.tsx`).
- Keep `.dycth.json` project parsing backward-compatible (`arenaConfig` and new props remain optional).
- Never place worker-only packages (`avr8js`, `rp2040js`) in main `vite.config.ts` `manualChunks` (emits empty `0 kB` chunks).
- Implement one stage at a time (`E5` -> `E6` -> `E7` -> `E8`); after finishing a stage, verify with `npx tsc --noEmit && npm test && npm run build` and update `contexto.md` and `ROADMAP.md`.
