# Contributing to DycTh 3D

Thanks for your interest in contributing! DycTh 3D is an open-source 3D electronics, IoT, and robotics simulator running in the browser.

## Getting Started

Requirements: **Node.js 20+** and **npm**.

```bash
git clone https://github.com/ChristopherDond/DycTh.git
cd DycTh
npm install
npm run dev -- --port 5174
```

To run the Playwright E2E suite locally, install Chromium once:

```bash
npx playwright install chromium
```

## Before Opening a Pull Request

1. Keep changes focused — one feature or bugfix per PR.
2. Add or update unit/integration tests for non-trivial logic (`src/sim/`, `src/projects/`, `server/`).
3. Run the full verification suite locally:

```bash
npm run typecheck
npm run build:server
npm test
npm run build
```

If you changed UI flows, 3D scene behavior, or accessibility, also run:

```bash
npm run test:e2e
```

4. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (e.g. `feat: add ultrasonic sensor preset`, `fix: guard Rapier disposal`).

## Adding or Inspecting 3D Models

- Component definitions live in `src/catalog/components.ts` and asset mappings in `src/catalog/modelAssets.ts`.
- You can inspect all 35 `.glb` models, pin alignments, and AABB bounds in the browser at `http://localhost:5174/?inspect=1`.
- See [docs/ASSETS.md](docs/ASSETS.md) for the `.glb` geometry and alignment conventions.

## Code of Conduct

Be respectful, constructive, and welcoming to learners, educators, and contributors of all skill levels.
