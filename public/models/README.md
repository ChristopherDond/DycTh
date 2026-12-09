# Optional Draco `.glb` 3D Models (`public/models/`)

Every component in `src/catalog/components.ts` renders a high-detail procedural PBR mesh by default, and transparently supports optional external `.glb` models via `src/scene/parts/GltfPart.tsx`.

## Conventions
- **Units:** 1 unit = 1 meter (`Y` up, `+Z` forward, bottom seated at `y = 0`).
- **Origin:** Centered on `(X, Z) = (0, 0)` matching `ComponentDefinition.size` so pin coordinates (`pins[].localPos`) align automatically.
- **Compression:** Compress assets with Draco before placing them in `public/models/` (recommended target `< 150 KB` per part):
  ```bash
  npx @gltf-transform/cli draco input.glb public/models/arduino_uno.glb
  ```
- **Enabling a model:** Set `modelUrl: '/models/arduino_uno.glb'` (and optional `modelScale` / `modelOffset`) on the entry in `src/catalog/components.ts`. If the file is absent or fails to load, `GltfPart` automatically falls back to the procedural PBR mesh.
