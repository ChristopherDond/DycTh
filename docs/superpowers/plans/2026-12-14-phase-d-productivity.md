# Phase D (Interface, Productivity & Workflow — D1–D6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver all six Phase D productivity features (real-time Serial Plotter, Pin Hover X-Ray, synchronized 2D Schematic with SVG/PNG export, 3D Notes & Wire Labels, Command Palette + Box Select + Wire Auto-Organize, and lazy-loaded Visual Blocks `.ino` generator) with full PT-BR/EN i18n, WCAG 2.1 AA accessibility, and zero new runtime dependencies.

**Architecture:** Each milestone starts with a pure, side-effect-free TypeScript core verified via TDD (`vitest run`), followed by focused React/R3F integration using existing `src/ui/` primitives, `useI18n()`, and lazy-loading (`React.lazy`) for heavy/optional views (`SchematicModal`, `BlocksEditorPanel`). Project persistence stays 100% backward-compatible with Zod v2 (`schemaVersion: 2`) by keeping all new fields optional.

**Tech Stack:** React 18, TypeScript 5.6, Three.js / React Three Fiber / Drei, Tailwind CSS v4, Zod v4, Vitest, Vite 6.

**Spec:** `dycth_roadmap_implementacaoV3.md` (Fase D, D1–D6) and `AGENTS.md`.

## Global Constraints

- Preserve PT-BR and EN strings everywhere via `useI18n()` / `tr(pt, en)`.
- Preserve WCAG 2.1 AA contrast, keyboard navigation, `aria-label` / `aria-pressed` / `role` attributes, and `:focus-visible`.
- Keep `.dycth.json` 100% backward-compatible (Zod v2, v1→v2 lossless migration, all new fields optional).
- Keep `src/sim/simBridge.ts` safe under React 18 `<StrictMode>`.
- Keep `@dimforge/rapier3d-compat` lazy-loaded only when `shouldLoadPhysics` is true, and never add worker-only packages (`avr8js`, `rp2040js`, `@hdevlop/esp32-wasm`) to `vite.config.ts` `manualChunks`.
- Keep `src/sim/compileClient.ts` zero-network in production without `VITE_COMPILE_API_URL`.
- Follow Ponytail discipline: minimum complete code, zero unnecessary abstractions or new dependencies, tests for all non-trivial pure logic.
- Follow TDD strictly for every pure core: write failing test → verify RED → write minimal implementation → verify GREEN → run `npm run typecheck && npm test` → local commit per milestone.

## Review Focus

1. **Malformed or mixed Serial Plotter lines (D1):** Non-numeric banners, `\r\n`, `NaN`/`Infinity`, or mixed `key:val` and plain numbers must never throw, pollute channels, or produce invalid SVG coordinates (`NaN`).
2. **Disconnected / floating / breadboard / sabotaged pins on hover (D2):** Hovering floating breadboard holes, broken-wire pins, or unpowered sensors must report `FLOATING` / `null` voltage cleanly without throwing or triggering heavy re-solves when not hovering.
3. **2D Schematic on degenerate or breadboard-chained circuits (D3):** Empty circuits, single unconnected boards, or multi-hop breadboard nets must produce valid non-empty SVG dimensions with zero `NaN` coordinates and escaped XML labels.
4. **Legacy `.dycth.json` & orphaned 3D note anchors (D4):** Legacy v1/v2 projects without `notes` or `wire.label` must load identically; a note whose `anchorComponentId` was deleted must gracefully fall back to its stored world `position` (and Undo/Redo must restore notes).
5. **Box-select bounds & multi-delete / wire-organize Undo atomicity (D5):** Dragging a multi-selected group must clamp every part to workbench bounds without collapsing their relative formation; deleting a group or organizing wires must create a single Undo/Redo snapshot and clean up dangling wires; `Ctrl+K` must not fire while typing inside inputs except to toggle safely.
6. **Blocks codegen safety & board pin mapping (D6):** Arbitrary user strings or invalid variable names in blocks must be sanitized before emitting C++ `.ino` code (preventing broken syntax/quotes), and Arduino Uno vs ESP32 pin IDs (`D13`, `A0`, `G2`) must emit valid board pin expressions.

---

### Task 1: D1 — Real-Time Serial Plotter

**Files:**
- Create: `src/sim/serialPlotter.ts`
- Test: `src/sim/__tests__/serialPlotter.test.ts`
- Create: `src/components/control-panel/SerialPlotterView.tsx`
- Modify: `src/components/control-panel/SerialTab.tsx`

**Interfaces:**
- Produces (`src/sim/serialPlotter.ts`):
  - `export interface PlotterSample { index: number; values: Record<string, number>; }`
  - `export interface PlotterSeriesData { channels: string[]; samples: PlotterSample[]; minY: number; maxY: number; }`
  - `export const PLOTTER_COLORS: readonly string[]`
  - `export function parsePlotterLine(line: string): Record<string, number> | null`
  - `export function extractPlotterSeries(lines: string[], maxSamples?: number): PlotterSeriesData`
  - `export function serializePlotterCsv(channels: string[], samples: PlotterSample[], visibleChannels?: ReadonlySet<string>): string`

- [ ] **Step 1: Write failing tests in `src/sim/__tests__/serialPlotter.test.ts`**
  Cover: comma-separated numbers (`10, 20, 30` → `Ch1..Ch3`), space/tab-separated numbers (`-1.5 2.25`), Arduino IDE `key:value` format (`temp:24.5,hum:60.2`, `ax:0.1 ay:-0.2`), ignoring non-numeric text / `NaN` / `Infinity` / empty lines, `extractPlotterSeries` channel ordering + `maxSamples` window + flat-line auto-scale padding, and `serializePlotterCsv` respecting `visibleChannels` and escaping headers.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/sim/__tests__/serialPlotter.test.ts` (must fail: module missing).
- [ ] **Step 3: Implement `src/sim/serialPlotter.ts`**
  Minimal pure parser, bounded series extractor, auto-scaler, and CSV serializer.
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/sim/__tests__/serialPlotter.test.ts` (all pass).
- [ ] **Step 5: Build `SerialPlotterView.tsx` and integrate Monitor/Plotter sub-tabs in `SerialTab.tsx`**
  Default sub-tab stays `'monitor'` (preserving existing `serialTab.test.tsx`). Mount `SerialPlotterView` only when sub-tab === `'plotter'` (zero CPU/memory cost when closed). Include auto-scale axis labels, Freeze/Resume toggle (captures frozen snapshot of `serialLogs`), channel visibility toggle buttons (`aria-pressed`), and CSV export download. Full PT-BR/EN via `useI18n()`.
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(serial): add real-time Serial Plotter with CSV export (D1)`

---

### Task 2: D2 — Pin Hover X-Ray Tooltip

**Files:**
- Create: `src/sim/pinXray.ts`
- Test: `src/sim/__tests__/pinXray.test.ts`
- Modify: `src/scene/parts/BreadboardMesh.tsx`
- Modify: `src/scene/parts/ProceduralPartBody.tsx`
- Modify: `src/scene/PartMesh3D.tsx`
- Modify: `src/scene/WorkbenchScene.tsx`
- Modify: `src/scene/SceneCanvas.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `buildCircuitGraph` from `src/sim/solver/graph.ts`, `SimTelemetry` from `src/sim/simBridge.ts`, `COMPONENT_CATALOG` from `src/catalog/components.ts`.
- Produces (`src/sim/pinXray.ts`):
  - `export interface PinHoverTarget { componentId: string; pinId: string; }`
  - `export type PinLogicState = 'HIGH' | 'LOW' | 'PWM' | 'FLOATING';`
  - `export interface PinXrayInfo { componentId: string; componentLabel: string; pinId: string; pinLabel: string; role: PinRole; voltageV: number | null; currentMa: number | null; logicState: PinLogicState; pwmDutyPct: number | null; activeFunction: string | null; }`
  - `export function computePinXray(target: PinHoverTarget, components: PlacedComponent[], wires: WireConnection[], telemetry: SimTelemetry, sabotageFaults?: SabotageFault[]): PinXrayInfo | null`

- [ ] **Step 1: Write failing tests in `src/sim/__tests__/pinXray.test.ts`**
  Cover: powered LED/resistor circuit (voltage `V`, estimated `mA`, `HIGH`/`LOW` state), MCU PWM output pin (`PWM` + `dutyPct` + `activeFunction: 'PWM'`), floating unconnected breadboard hole (`voltageV: null`, `logicState: 'FLOATING'`), active bindings detection (I2C SDA/SCL, SPI CS/MOSI/MISO/SCK, UART TX/RX, ADC `A0`, Servo), and sabotaged broken wire returning floating state.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/sim/__tests__/pinXray.test.ts` (must fail: module missing).
- [ ] **Step 3: Implement `src/sim/pinXray.ts`**
  Reuse `buildCircuitGraph(components, wires, telemetry.mcuOutputs, true, sabotageFaults)`. Derive voltage, estimated mA (LED state, resistor `|ΔV|/R`, or thermal power/V), logic state (`HIGH`/`LOW`/`PWM`/`FLOATING`), and active bus/peripheral function from `telemetry` bindings + pin metadata.
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/sim/__tests__/pinXray.test.ts` (all pass).
- [ ] **Step 5: Wire `onHoverPinTarget` through 3D meshes and render compact X-Ray tooltip in `App.tsx`**
  Pass optional `onHoverPinTarget?: (target: PinHoverTarget | null) => void` alongside existing `onHoverPin` across `BreadboardMesh`, `ProceduralPartBody`, `PartMesh3D`, `WorkbenchScene`, and `SceneCanvas`. In `App.tsx`, compute `pinXray` via `useMemo` only when `hoverPinTarget !== null` and render a compact high-contrast tooltip showing Pin/Component, active function badge, `V`, `mA` (when present), and logic state (`HIGH` / `LOW` / `PWM %` / `Flutuante` / `Floating`).
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(workbench): add pin hover X-Ray electrical tooltip (D2)`

---

### Task 3: D3 — Synchronized 2D Schematic Viewer (SVG/PNG Export)

**Files:**
- Create: `src/projects/schematic2d.ts`
- Test: `src/projects/__tests__/schematic2d.test.ts`
- Create: `src/components/SchematicModal.tsx` (lazy-loaded)
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `UnionFind`, `getBreadboardBusKey` from `src/sim/solver/graph.ts`, `COMPONENT_CATALOG` from `src/catalog/components.ts`.
- Produces (`src/projects/schematic2d.ts`):
  - `export interface SchematicPin { pinId: string; label: string; x: number; y: number; side: 'left' | 'right'; }`
  - `export interface SchematicNode { componentId: string; type: ComponentType; label: string; symbolKind: 'mcu' | 'resistor' | 'led' | 'capacitor' | 'power' | 'button' | 'ic' | 'generic'; x: number; y: number; width: number; height: number; pins: SchematicPin[]; }`
  - `export interface SchematicNetRoute { netId: string; name: string; color: string; segments: Array<[[number, number], [number, number]]>; junctions: Array<[number, number]>; }`
  - `export interface SchematicDiagram { width: number; height: number; nodes: SchematicNode[]; routes: SchematicNetRoute[]; }`
  - `export function buildSchematic2D(components: PlacedComponent[], wires: WireConnection[]): SchematicDiagram`
  - `export function renderSchematicSvg(diagram: SchematicDiagram, options?: { title?: string; theme?: 'light' | 'dark' }): string`

- [ ] **Step 1: Write failing tests in `src/projects/__tests__/schematic2d.test.ts`**
  Cover: empty circuit safe output (`width > 0`, `height > 0`, valid `<svg>`), Uno + Breadboard + Resistor + LED resolving breadboard strip nets into orthogonal segments connecting non-breadboard symbols, multi-branch net creating junction dots, XML escaping of special chars (`<`, `&`, `"`), and zero `NaN` values in SVG output.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/projects/__tests__/schematic2d.test.ts` (must fail).
- [ ] **Step 3: Implement `src/projects/schematic2d.ts`**
  Netlist extraction via `UnionFind` + `getBreadboardBusKey` (plus `findBreadboardPinContacts` for snapped components), grid placement grouped by category, orthogonal channel routing with trunk + stub segments and junction detection, and standalone vector SVG renderer with clean symbol glyphs (resistor zigzag, LED diode + arrows, power rail, IC/MCU blocks).
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/projects/__tests__/schematic2d.test.ts` (all pass).
- [ ] **Step 5: Create lazy-loaded `src/components/SchematicModal.tsx` and wire trigger in `App.tsx`**
  Lazy-import `SchematicModal` with `React.lazy`. Include light/dark schematic preview toggle (default light for reports/printing), zoom controls, **Export SVG** (`image/svg+xml` blob download), and **Export PNG** (2× offscreen `<canvas>` render). Add `"Esquemático 2D"` / `"2D Schematic"` button to `App.tsx` header toolbar.
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(schematic): add synchronized 2D schematic viewer with SVG/PNG export (D3)`

---

### Task 4: D4 — 3D Annotations (Sticky Notes) & Wire Bus Labels

**Files:**
- Create: `src/projects/annotations.ts`
- Test: `src/projects/__tests__/annotations.test.ts`
- Create: `src/scene/Note3DMesh.tsx`
- Modify: `src/catalog/components.ts` (`WireConnection.label?: string`)
- Modify: `src/projects/projectStore.ts` (`Note3D`, `SimProject.notes?: Note3D[]`)
- Modify: `src/projects/projectSchema.ts` (optional `wire.label` & `project.notes`)
- Modify: `src/hooks/useCircuitHistory.ts` (optional `notes` in `CircuitSnapshot`)
- Modify: `src/hooks/useProjectManager.ts` (load/save/export `notes`)
- Modify: `src/scene/WireMesh3D.tsx` (render `wire.label` pill)
- Modify: `src/scene/WorkbenchScene.tsx` & `src/scene/SceneCanvas.tsx` (render & edit `notes`)
- Modify: `src/components/control-panel/SelectedItemCards.tsx` & `src/components/SelectionToolbar.tsx` (wire label input)
- Modify: `src/App.tsx` (`+ Nota 3D` action & state wiring)

**Interfaces:**
- Produces (`src/projects/annotations.ts`):
  - `export const NOTE_COLORS: readonly string[]`
  - `export function createNote3D(params: { id: string; text: string; position: [number, number, number]; color?: string; anchorComponentId?: string }): Note3D`
  - `export function resolveNoteWorldPosition(note: Note3D, components: PlacedComponent[]): [number, number, number]`
  - `export function sanitizeWireLabel(raw: string): string | undefined`

- [ ] **Step 1: Write failing tests in `src/projects/__tests__/annotations.test.ts`**
  Cover: `resolveNoteWorldPosition` anchored to existing component (floats above component top), orphaned `anchorComponentId` falling back to `note.position`, `sanitizeWireLabel` trimming/clamping to 48 chars & returning `undefined` on blank, Zod v2 `validateProject` accepting projects with `notes` and `wire.label`, rejecting duplicate note IDs or oversized note text, and preserving v1→v2 backward compatibility without `notes`/`label`.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/projects/__tests__/annotations.test.ts` (must fail).
- [ ] **Step 3: Implement `annotations.ts`, update types and `projectSchema.ts`**
  Add `label?: string` to `WireConnection`, `Note3D` + `notes?: Note3D[]` to `SimProject`, optional schema fields in `projectSchema.ts`, and `notes?: Note3D[]` in `CircuitSnapshot`.
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/projects/__tests__/annotations.test.ts src/projects/__tests__/projectSchema.test.ts` (all pass).
- [ ] **Step 5: Implement `Note3DMesh.tsx`, wire label badge in `WireMesh3D.tsx`, and UI editors**
  Render floating 3D notes (editable text + color + delete, non-blocking stem `raycast={() => null}`), render `wire.label` badge above wire midpoint, add wire label input in `SelectedWireCard` and `SelectionToolbar`, add `Nota 3D` / `3D Note` button on workbench (anchors to selected component if any), and wire Undo/Redo + persistence in `useProjectManager.ts` and `App.tsx`.
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(workbench): add 3D sticky notes and optional wire bus labels (D4)`

---

### Task 5: D5 — Command Palette (`Ctrl+K`), Box Select & Wire Auto-Organize

**Files:**
- Create: `src/scene/workbenchSelection.ts`
- Test: `src/scene/__tests__/workbenchOrganization.test.ts`
- Modify: `src/catalog/components.ts` (`WireConnection.routeLane?: number`)
- Modify: `src/projects/projectSchema.ts` (`routeLane` optional int `-8..8`)
- Modify: `src/scene/wireRouting.ts` (`organizeWireRoutes` + `laneOffset` support in `computeWireRoute`)
- Modify: `src/scene/WireMesh3D.tsx` (pass `wire.routeLane`)
- Create: `src/components/CommandPalette.tsx`
- Modify: `src/hooks/useGlobalShortcuts.ts` (`Ctrl+K` / `Cmd+K`, multi-delete)
- Modify: `src/components/ShortcutsDialog.tsx`
- Modify: `src/components/SelectionToolbar.tsx` (multi-selection count + Organize Wires + Delete group)
- Modify: `src/scene/WorkbenchScene.tsx` & `src/scene/SceneCanvas.tsx` (multi-select highlight, group drag, Shift+drag / Box Select marquee, external camera preset trigger)
- Modify: `src/App.tsx`

**Interfaces:**
- Produces (`src/scene/wireRouting.ts`):
  - `export function organizeWireRoutes(wires: WireConnection[], components: PlacedComponent[], targetWireIds?: ReadonlySet<string>): { wires: WireConnection[]; updatedCount: number }`
- Produces (`src/scene/workbenchSelection.ts`):
  - `export interface ScreenRect { x1: number; y1: number; x2: number; y2: number; }`
  - `export interface PaletteEntry { id: string; label: string; keywords?: string; category: 'component' | 'action'; }`
  - `export function findComponentsInScreenRect(rect: ScreenRect, components: PlacedComponent[], projectToScreen: (pos: [number, number, number]) => { x: number; y: number } | null): string[]`
  - `export function translateSelectedComponents(components: PlacedComponent[], selectedIds: ReadonlySet<string>, deltaX: number, deltaZ: number, snap?: number): PlacedComponent[]`
  - `export function deleteSelectedComponents(components: PlacedComponent[], wires: WireConnection[], selectedIds: ReadonlySet<string>): { components: PlacedComponent[]; wires: WireConnection[] }`
  - `export function filterCommandPaletteEntries<T extends PaletteEntry>(entries: readonly T[], query: string): T[]`

- [ ] **Step 1: Write failing tests in `src/scene/__tests__/workbenchOrganization.test.ts`**
  Cover: `organizeWireRoutes` selecting obstacle-clearing orthogonal style and distinct `routeLane` offsets for parallel wires (both full-circuit and `targetWireIds` subset), `findComponentsInScreenRect` normalizing inverted drag coordinates, `translateSelectedComponents` moving group while preserving relative spacing against workbench boundary clamping, `deleteSelectedComponents` removing all selected components and attached wires atomically, and `filterCommandPaletteEntries` matching diacritic-insensitive PT-BR/EN names and action keywords.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/scene/__tests__/workbenchOrganization.test.ts` (must fail).
- [ ] **Step 3: Implement `workbenchSelection.ts` and extend `wireRouting.ts` / `projectSchema.ts`**
  Keep `computeWireRoute` backward-compatible (optional `laneOffset = 0` parameter) and add `organizeWireRoutes`.
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/scene/__tests__/workbenchOrganization.test.ts src/scene/__tests__/wireRouting.test.ts` (all pass).
- [ ] **Step 5: Build `CommandPalette.tsx`, wire Box Select, Group Move/Delete, and "Organizar fios" in UI**
  - `CommandPalette.tsx`: accessible modal dialog (`Ctrl+K`) listing all 69 catalog parts + quick workbench actions (Run/Pause, Reset, Perspective/Top 2D camera, 2D Schematic, Add 3D Note, Organize Wires, Box Select toggle, Theme, Shortcuts).
  - Box Select marquee in `SceneCanvas.tsx` (triggered by `Shift + drag` on workbench or `"Seleção em caixa"` / `"Box select"` toggle button), projecting components via Three camera without breaking `OrbitControls` or pin wiring.
  - Multi-select state `selectedComponentIds: string[]` in `App.tsx`, group drag in `WorkbenchScene.tsx` with single Undo/Redo batch, group delete in `useGlobalShortcuts.ts` & `SelectionToolbar.tsx`, and `"Organizar fios"` / `"Organize wires"` action in `SelectionToolbar` and workbench controls.
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(workbench): add Command Palette, box select and wire auto-organize (D5)`

---

### Task 6: D6 — Optional Visual Blocks Mode (Lazy-Loaded `.ino` Codegen)

**Files:**
- Create: `src/sim/blocks/inoBlockCodegen.ts`
- Test: `src/sim/__tests__/inoBlockCodegen.test.ts`
- Create: `src/components/BlocksEditorPanel.tsx` (lazy-loaded)
- Modify: `src/components/control-panel/CodeTab.tsx`

**Interfaces:**
- Consumes: `McuBoardType` from `src/sim/mcu/types.ts`.
- Produces (`src/sim/blocks/inoBlockCodegen.ts`):
  - `export type BlockNode = ...` (discriminated union: `pin_mode`, `digital_write`, `digital_read`, `analog_read`, `analog_write`, `delay`, `serial_begin`, `serial_println`, `if_else`, `repeat`)
  - `export interface BlockProgram { setup: BlockNode[]; loop: BlockNode[]; }`
  - `export function normalizePinForIno(pin: string, board: McuBoardType): string`
  - `export function createDefaultBlockProgram(board: McuBoardType): BlockProgram`
  - `export function generateInoFromBlocks(program: BlockProgram, board: McuBoardType): string`

- [ ] **Step 1: Write failing tests in `src/sim/__tests__/inoBlockCodegen.test.ts`**
  Cover: default Blink program generation for `arduino_uno` (`pinMode(13, OUTPUT)`, `digitalWrite(13, HIGH)`, `delay(500)`), ESP32 pin normalization (`G2` → `2`, `G34` → `34`), `digitalRead` + `analogRead` variable declarations, `analogWrite`, `Serial.println` string escaping + auto-inserting `Serial.begin(9600)` when absent, nested `if / else` and `repeat` (`for (int i = 0; i < N; i++)`), and identifier/value sanitization against invalid C++ tokens.
- [ ] **Step 2: Verify RED**
  Run: `npx vitest run src/sim/__tests__/inoBlockCodegen.test.ts` (must fail).
- [ ] **Step 3: Implement `src/sim/blocks/inoBlockCodegen.ts`**
  Pure deterministic `.ino` code generator supporting Uno/Nano/Mega/ESP32/Pico boards.
- [ ] **Step 4: Verify GREEN**
  Run: `npx vitest run src/sim/__tests__/inoBlockCodegen.test.ts` (all pass).
- [ ] **Step 5: Build lazy-loaded `src/components/BlocksEditorPanel.tsx` and wire mode toggle in `CodeTab.tsx`**
  In `CodeTab.tsx` (for non-Python `.ino` boards), add an optional mode switcher: `Código` / `Blocos` (`Code` / `Blocks`), lazy-loading `BlocksEditorPanel` via `React.lazy` inside `<Suspense>`. Inside `BlocksEditorPanel`, render Setup & Loop block stacks with add-block palette, inline parameter inputs, reorder/delete, nested `if/else` & `repeat` children, and live synchronization calling `onUpdateComponent` / `onLiveUpdate` so `CodeEditorPanel` reflects the generated `.ino` in real time alongside the blocks. Keep `CodeEditorPanel` compile capability & zero-network logic completely intact.
- [ ] **Step 6: Verify full suite & commit**
  Run: `npm run typecheck && npm test`
  Commit: `feat(editor): add lazy-loaded visual Blocks mode with live .ino codegen (D6)`

---

### Final Verification & Release (`v1.6.0`)

- [ ] Run full verification gate: `npm run typecheck && npm test && npm run build && npm run build:server`.
- [ ] Verify Vite build chunks: confirm `physics-rapier` remains lazy, `BlocksEditorPanel` and `SchematicModal` are split into async chunks, and zero empty `0 kB` chunks exist.
- [ ] Update `ROADMAP.md`, `contexto.md`, and mark `[x]` on D1–D6 in `dycth_roadmap_implementacaoV3.md`.
- [ ] Commit documentation updates, then bump version `1.5.1` → `1.6.0` in `package.json` and `package-lock.json`, commit `chore(release): bump version to 1.6.0`, and create annotated tag `v1.6.0` (local only, no `git push`).
