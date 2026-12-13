import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment, Grid, Html, Lightformer, Line, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  COMPONENT_CATALOG,
  type ComponentDefinition,
  type ComponentType,
  type PlacedComponent,
} from '../catalog/components';
import { getCatalogModelMapping } from '../catalog/modelAssets';
import { useI18n } from '../i18n';
import { getComponentName } from '../i18n/content';
import {
  type ComponentInspectionReport,
  INSPECTION_TOLERANCE_MM,
  measureComponentGeometry,
} from '../scene/inspectionMetrics';
import { GltfPart, type GltfLoadStatus } from '../scene/parts/GltfPart';
import { getGlbSilkOverlay } from '../scene/parts/pcbTextures';
import { ProceduralPartBody } from '../scene/parts/ProceduralPartBody';
import type { SimTelemetry } from '../sim/simBridge';
import { DEFAULT_AMBIENT_TEMP_C } from '../sim/thermal';
import { Badge, Button, cn } from '../ui';

const ALL_TYPES = Object.keys(COMPONENT_CATALOG) as ComponentType[];

const EMPTY_INSPECTOR_TELEMETRY: SimTelemetry = {
  running: false,
  timeScale: 1,
  stalled: false,
  stalledMessage: null,
  realTimeFactor: null,
  slowSimulationWarning: false,
  lostSimTimeMs: 0,
  motors: { left: 0, right: 0 },
  faults: [],
  halted: false,
  ledStates: {},
  servoAngles: {},
  buzzerFreqs: {},
  mcuOutputs: {},
  robotBindings: {},
  hcsr04Bindings: [],
  irBindings: [],
  servoBindings: [],
  i2cBindings: [],
  neopixelBindings: [],
  spiBindings: [],
  uartLinks: [],
  powerBudget: {
    totalLoadMa: 0,
    maxSupplyMa: 0,
    overloaded: false,
  },
  rfPacketCount: 0,
  relayStates: {},
  l298nMotors: {},
  oledBuffers: {},
  lcdDisplays: {},
  stepperAngles: {},
  armAngles: {},
  neopixelColors: {},
  pwmHistory: {},
  iotLogs: [],
  mqttWsUrl: '',
  mqttWsConnected: false,
  mqttWsStatus: 'disconnected',
  mqttWsError: null,
  mqttPrefix: '',
  distanceM: null,
  serialLogs: [],
  physicalLinkKind: null,
  physicalLinkStatus: 'disconnected',
  physicalLinkError: null,
  physicalLinkMode: 'mirror',
  physicalLinkTargetMcuId: null,
  thermalStates: {},
  ambientTempC: DEFAULT_AMBIENT_TEMP_C,
  error: null,
};

function fmtMm(v: number): string {
  return `${v.toFixed(2)} mm`;
}

function fmtSignedMm(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)} mm`;
}

function InspectorCameraRig({
  def,
  resetSeq,
  controlsRef,
}: {
  def: ComponentDefinition;
  resetSeq: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();

  useEffect(() => {
    const span = Math.max(def.size[0], def.size[1], def.size[2], 0.025);
    const dist = span * 2.1;
    camera.position.set(dist * 0.75, dist * 0.85, dist * 0.95);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, def.size[1] * 0.4, 0);
      controlsRef.current.update();
    }
  }, [def, resetSeq, camera, controlsRef]);

  return null;
}

function InspectedComponentStage({
  def,
  showBoxes,
  showPinLabels,
  wireframe,
  measureSeq,
  hoveredPinId,
  onHoverPin,
  onStatusChange,
  onReport,
}: {
  def: ComponentDefinition;
  showBoxes: boolean;
  showPinLabels: boolean;
  wireframe: boolean;
  measureSeq: number;
  hoveredPinId: string | null;
  onHoverPin: (pinId: string | null) => void;
  onStatusChange: (status: GltfLoadStatus) => void;
  onReport: (report: ComponentInspectionReport) => void;
}) {
  const bodyRef = useRef<THREE.Group>(null);
  const [gltfStatus, setGltfStatus] = useState<GltfLoadStatus>(
    def.modelUrl ? 'loading' : 'procedural',
  );
  const [report, setReport] = useState<ComponentInspectionReport | null>(null);

  const syntheticComponent = useMemo<PlacedComponent>(
    () => ({
      id: `inspect_${def.type}`,
      type: def.type,
      label: def.name,
      position: [0, 0, 0],
      rotationY: 0,
    }),
    [def],
  );

  const handleStatus = useCallback(
    (s: GltfLoadStatus) => {
      setGltfStatus(s);
      onStatusChange(s);
    },
    [onStatusChange],
  );

  // Measure rendered body geometry after React commits the final body (wait for GLB to finish loading!)
  useLayoutEffect(() => {
    if (def.modelUrl && gltfStatus === 'loading') return;
    let rafId = 0;
    const runMeasure = () => {
      if (!bodyRef.current) return;
      const measured = measureComponentGeometry(bodyRef.current, def);
      setReport(measured);
      onReport(measured);
    };
    rafId = requestAnimationFrame(runMeasure);
    return () => cancelAnimationFrame(rafId);
  }, [def, gltfStatus, measureSeq, onReport]);

  // Apply optional wireframe mode to rendered materials without mutating geometry
  useEffect(() => {
    const group = bodyRef.current;
    if (!group) return;
    const prevWireframes = new Map<THREE.Material, boolean>();
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && 'wireframe' in m) {
          const std = m as THREE.MeshStandardMaterial;
          if (!prevWireframes.has(m)) prevWireframes.set(m, std.wireframe);
          std.wireframe = wireframe;
        }
      }
    });
    return () => {
      prevWireframes.forEach((orig, m) => {
        (m as THREE.MeshStandardMaterial).wireframe = orig;
      });
    };
  }, [wireframe, def, gltfStatus]);

  const pinResultById = useMemo(() => {
    const map = new Map<string, ComponentInspectionReport['pinResults'][number]>();
    for (const p of report?.pinResults ?? []) {
      map.set(p.pinId, p);
    }
    return map;
  }, [report]);

  const actualBoxArgs = useMemo<[number, number, number]>(() => {
    if (!report) return def.size;
    return [
      Math.max(0.0005, report.actualSizeMm[0] / 1000),
      Math.max(0.0005, report.actualSizeMm[1] / 1000),
      Math.max(0.0005, report.actualSizeMm[2] / 1000),
    ];
  }, [report, def.size]);

  const actualBoxCenter = useMemo<[number, number, number]>(() => {
    if (!report) return [0, def.size[1] / 2, 0];
    return [
      report.centerOffsetMm[0] / 1000,
      report.centerOffsetMm[1] / 1000,
      report.centerOffsetMm[2] / 1000,
    ];
  }, [report, def.size]);

  const glbSilk = useMemo(() => (def.modelUrl ? getGlbSilkOverlay(def) : null), [def]);

  return (
    <group>
      {/* Rendered component body (GLB if configured + available, otherwise procedural fallback) */}
      <group ref={bodyRef}>
        <GltfPart
          modelUrl={def.modelUrl}
          modelScale={def.modelScale}
          modelOffset={def.modelOffset}
          onStatusChange={handleStatus}
          fallback={
            <ProceduralPartBody
              component={syntheticComponent}
              telemetry={EMPTY_INSPECTOR_TELEMETRY}
            />
          }
        />
      </group>

      {/* Silkscreen overlay (ignored by geometric measurements) */}
      {glbSilk && gltfStatus === 'glb' && (
        <>
          <mesh
            position={[0, glbSilk.yM, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={() => null}
            userData={{ ignoreInspection: true }}
          >
            <planeGeometry args={[glbSilk.widthM, glbSilk.depthM]} />
            <meshBasicMaterial
              map={glbSilk.texture}
              transparent
              alphaTest={0.05}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>
          {glbSilk.extras?.map((extra, idx) => (
            <mesh
              key={idx}
              position={extra.position}
              rotation={extra.rotation ?? [-Math.PI / 2, 0, 0]}
              raycast={() => null}
              userData={{ ignoreInspection: true }}
            >
              <planeGeometry args={[extra.widthM, extra.depthM]} />
              <meshBasicMaterial
                map={extra.texture}
                transparent
                alphaTest={0.05}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
          ))}
        </>
      )}

      {/* Expected catalog AABB (emerald) vs Actual measured AABB (cyan) */}
      {showBoxes && (
        <>
          <mesh position={[0, def.size[1] / 2, 0]} raycast={() => null}>
            <boxGeometry args={def.size} />
            <meshBasicMaterial color="#10b981" wireframe transparent opacity={0.65} />
          </mesh>
          <mesh position={actualBoxCenter} raycast={() => null}>
            <boxGeometry args={actualBoxArgs} />
            <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.85} />
          </mesh>
        </>
      )}

      {/* Overlaid catalog pins */}
      {def.type === 'breadboard' ? (
        <BreadboardPinsOverlay pins={def.pins} pinResultById={pinResultById} />
      ) : (
        def.pins.map((pin) => {
          const result = pinResultById.get(pin.id);
          const exceeds = Boolean(result?.exceedsTolerance);
          const isHov = hoveredPinId === pin.id;
          const color = isHov ? '#38bdf8' : exceeds ? '#ef4444' : '#22c55e';
          return (
            <group key={pin.id}>
              <mesh
                position={pin.localPos}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onHoverPin(pin.id);
                }}
                onPointerOut={() => onHoverPin(null)}
              >
                <sphereGeometry args={[isHov ? 0.0022 : 0.0014, 12, 12]} />
                <meshBasicMaterial color={color} />
              </mesh>
              {exceeds && result && (
                <Line
                  points={[pin.localPos, result.nearestPoint]}
                  color="#ef4444"
                  lineWidth={2}
                />
              )}
              {(showPinLabels || isHov) && (
                <Html
                  position={[pin.localPos[0], pin.localPos[1] + 0.004, pin.localPos[2]]}
                  center
                  zIndexRange={[10, 0]}
                  style={{ pointerEvents: 'none' }}
                >
                  <div className="rounded bg-slate-950/90 border border-slate-600 px-1 py-0.5 text-[9.5px] font-mono text-slate-100 whitespace-nowrap">
                    {pin.label}
                    {result ? ` (${result.contactDistanceMm.toFixed(2)} mm)` : ''}
                  </div>
                </Html>
              )}
            </group>
          );
        })
      )}
    </group>
  );
}

function BreadboardPinsOverlay({
  pins,
  pinResultById,
}: {
  pins: ComponentDefinition['pins'];
  pinResultById: Map<string, ComponentInspectionReport['pinResults'][number]>;
}) {
  const instRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = instRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const okCol = new THREE.Color('#22c55e');
    const badCol = new THREE.Color('#ef4444');
    pins.forEach((pin, idx) => {
      dummy.position.set(...pin.localPos);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      const exceeds = Boolean(pinResultById.get(pin.id)?.exceedsTolerance);
      mesh.setColorAt(idx, exceeds ? badCol : okCol);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pins, pinResultById]);

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, pins.length]} raycast={() => null}>
      <sphereGeometry args={[0.001, 8, 8]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}

export interface ModelInspectorPageProps {
  initialType?: ComponentType;
  onExit: () => void;
}

export function ModelInspectorPage({ initialType, onExit }: ModelInspectorPageProps) {
  const { locale, isEn, toggleLocale, tr } = useI18n();
  const [selectedType, setSelectedType] = useState<ComponentType>(
    initialType && COMPONENT_CATALOG[initialType] ? initialType : 'arduino_uno',
  );
  const [search, setSearch] = useState('');
  const [showBoxes, setShowBoxes] = useState(true);
  const [showPinLabels, setShowPinLabels] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const [gltfStatus, setGltfStatus] = useState<GltfLoadStatus>('procedural');
  const [currentReport, setCurrentReport] = useState<ComponentInspectionReport | null>(null);
  const [auditReports, setAuditReports] = useState<Record<string, ComponentInspectionReport>>({});
  const [auditIndex, setAuditIndex] = useState<number | null>(null);
  const [measureSeq, setMeasureSeq] = useState(0);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);

  const selectedDef = COMPONENT_CATALOG[selectedType];
  const mapping = useMemo(() => getCatalogModelMapping(selectedType), [selectedType]);

  const filteredTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ALL_TYPES;
    return ALL_TYPES.filter((t) => {
      const d = COMPONENT_CATALOG[t];
      return (
        getComponentName(t, locale).toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q)
      );
    });
  }, [search, locale]);

  const handleReport = useCallback((report: ComponentInspectionReport) => {
    setCurrentReport(report);
    setAuditReports((prev) => ({ ...prev, [report.type]: report }));
  }, []);

  // Advance batch audit one component per measured frame
  useEffect(() => {
    if (auditIndex === null) return;
    const expectedType = ALL_TYPES[auditIndex];
    if (!expectedType) {
      setAuditIndex(null);
      return;
    }
    if (selectedType !== expectedType) {
      setSelectedType(expectedType);
      return;
    }
    const doneForCurrent = auditReports[expectedType];
    if (doneForCurrent) {
      const next = auditIndex + 1;
      if (next >= ALL_TYPES.length) {
        setAuditIndex(null);
      } else {
        setAuditIndex(next);
        setSelectedType(ALL_TYPES[next]);
      }
    }
  }, [auditIndex, selectedType, auditReports]);

  const startBatchAudit = () => {
    setAuditReports({});
    setSelectedType(ALL_TYPES[0]);
    setAuditIndex(0);
    setMeasureSeq((s) => s + 1);
  };

  const auditedList = useMemo(() => Object.values(auditReports), [auditReports]);
  const outOfToleranceCount = auditedList.filter((r) => !r.withinTolerance).length;

  const handleExportReport = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      toleranceMm: INSPECTION_TOLERANCE_MM,
      summary: {
        auditedCount: auditedList.length,
        totalCatalog: ALL_TYPES.length,
        withinToleranceCount: auditedList.length - outOfToleranceCount,
        outOfToleranceCount,
      },
      reports: auditedList,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dycth-model-inspection-report.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-surface-canvas text-text-primary overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-3 py-2 bg-surface-base border-b border-border-subtle shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm font-bold text-text-primary m-0">
            {tr('Inspeção 3D de Modelos & Pinos', '3D Model & Pin Inspector')}
          </h1>
          <Badge tone="info">
            {tr('Tolerância', 'Tolerance')} ≤ {INSPECTION_TOLERANCE_MM.toFixed(1)} mm
          </Badge>
          {auditIndex !== null && (
            <Badge tone="warning">
              {tr('Auditando', 'Auditing')} {auditIndex + 1}/{ALL_TYPES.length}...
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            variant="primary"
            onClick={startBatchAudit}
            disabled={auditIndex !== null}
          >
            {auditIndex !== null
              ? tr('Auditando...', 'Auditing...')
              : tr(`Auditar Todos (${ALL_TYPES.length})`, `Audit All (${ALL_TYPES.length})`)}
          </Button>
          <Button
            onClick={handleExportReport}
            disabled={auditedList.length === 0}
            title={tr('Exportar relatório de desvios medidos em JSON', 'Export measured deviation report as JSON')}
          >
            {tr(`Exportar JSON (${auditedList.length})`, `Export JSON (${auditedList.length})`)}
          </Button>
          <Button
            onClick={toggleLocale}
            aria-label={tr('Switch language to English', 'Mudar idioma para Português')}
            title={tr('Switch to English (EN)', 'Mudar para Português (PT-BR)')}
          >
            {isEn ? 'PT' : 'EN'}
          </Button>
          <Button onClick={onExit}>{tr('Voltar à Bancada', 'Back to Workbench')}</Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: Catalog component list */}
        <aside
          aria-label={tr('Componentes do catálogo', 'Catalog components')}
          className="w-64 shrink-0 bg-surface-base border-r border-border-subtle flex flex-col overflow-hidden"
        >
          <div className="p-2 border-b border-border-subtle flex flex-col gap-1.5">
            <label htmlFor="inspect-search" className="sr-only">
              {tr('Buscar componente para inspeção', 'Search component to inspect')}
            </label>
            <input
              id="inspect-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('Buscar componente...', 'Search component...')}
              className="w-full rounded border border-border-strong bg-surface-elevated px-2 py-1 text-xs text-text-primary"
            />
            {auditedList.length > 0 && (
              <div className="text-[11px] text-text-secondary flex items-center justify-between">
                <span>
                  {tr('Auditados', 'Audited')}: {auditedList.length}/{ALL_TYPES.length}
                </span>
                <span className={outOfToleranceCount > 0 ? 'text-red-400 font-semibold' : 'text-green-400 font-semibold'}>
                  {outOfToleranceCount} {tr('fora (> 0,5 mm)', 'out (> 0.5 mm)')}
                </span>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-1">
            {filteredTypes.map((type) => {
              const def = COMPONENT_CATALOG[type];
              const rep = auditReports[type];
              const isSelected = type === selectedType;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedType(type)}
                  className={cn(
                    'w-full text-left rounded px-2 py-1.5 text-xs border transition-colors cursor-pointer flex items-center justify-between gap-2',
                    isSelected
                      ? 'bg-sky-950/70 border-sky-500 text-text-primary'
                      : 'bg-surface-elevated/60 border-border-subtle text-text-secondary hover:bg-surface-elevated',
                  )}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-text-primary truncate">{getComponentName(type, locale)}</div>
                    <div className="text-[10px] font-mono text-text-muted truncate">
                      {type} · {def.pins.length} {tr('pinos', 'pins')}
                    </div>
                  </div>
                  {rep ? (
                    <Badge tone={rep.withinTolerance ? 'success' : 'danger'}>
                      {rep.withinTolerance
                        ? 'OK'
                        : `${rep.maxOverallDeviationMm.toFixed(1)}mm`}
                    </Badge>
                  ) : (
                    <Badge tone={def.modelUrl ? 'info' : 'neutral'}>
                      {def.modelUrl ? 'GLB' : 'Proc'}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center: 3D inspection viewport */}
        <main className="flex-1 relative flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-surface-elevated/70 border-b border-border-subtle text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoxes}
                  onChange={(e) => setShowBoxes(e.target.checked)}
                />
                <span>{tr('Box esperado (verde) vs real (ciano)', 'Expected box (green) vs actual (cyan)')}</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPinLabels}
                  onChange={(e) => setShowPinLabels(e.target.checked)}
                />
                <span>{tr('Rótulos dos pinos', 'Pin labels')}</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wireframe}
                  onChange={(e) => setWireframe(e.target.checked)}
                />
                <span>Wireframe</span>
              </label>
            </div>
            <Button size="xs" onClick={() => setCameraResetSeq((s) => s + 1)}>
              {tr('Resetar Câmera', 'Reset Camera')}
            </Button>
          </div>

          <div className="flex-1 relative" style={{ touchAction: 'none' }}>
            <Canvas shadows camera={{ position: [0.12, 0.12, 0.14], fov: 42, near: 0.001, far: 20 }}>
              <color attach="background" args={['#0b1120']} />
              <ambientLight intensity={0.55} />
              <directionalLight position={[0.3, 0.6, 0.4]} intensity={1.3} castShadow />
              <Environment resolution={256}>
                <Lightformer form="rect" intensity={2.0} position={[0, 3, 1]} rotation={[Math.PI / 2, 0, 0]} scale={[4, 2, 1]} color="#f8fafc" />
                <Lightformer form="rect" intensity={1.2} position={[-2, 1.5, -1]} rotation={[0, Math.PI / 3, 0]} scale={[3, 2, 1]} color="#bae6fd" />
              </Environment>
              <Grid
                args={[0.4, 0.4]}
                cellSize={0.005}
                cellThickness={0.5}
                cellColor="#1e293b"
                sectionSize={0.025}
                sectionThickness={1}
                sectionColor="#334155"
                fadeDistance={0.8}
                position={[0, -0.0002, 0]}
              />
              <InspectorCameraRig def={selectedDef} resetSeq={cameraResetSeq} controlsRef={orbitRef} />
              <InspectedComponentStage
                key={selectedDef.type}
                def={selectedDef}
                showBoxes={showBoxes}
                showPinLabels={showPinLabels}
                wireframe={wireframe}
                measureSeq={measureSeq}
                hoveredPinId={hoveredPinId}
                onHoverPin={setHoveredPinId}
                onStatusChange={setGltfStatus}
                onReport={handleReport}
              />
              <OrbitControls ref={orbitRef} makeDefault enableDamping dampingFactor={0.08} />
            </Canvas>
          </div>
        </main>

        {/* Right: Geometric & Pin Deviation Report */}
        <aside
          aria-label={tr('Relatório de desvios geométricos', 'Geometric deviation report')}
          tabIndex={0}
          className="w-80 shrink-0 bg-surface-base border-l border-border-subtle overflow-y-auto p-3 flex flex-col gap-3 text-xs focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold m-0">{getComponentName(selectedDef.type, locale)}</h2>
              <Badge tone={currentReport?.withinTolerance ? 'success' : 'danger'}>
                {currentReport
                  ? currentReport.withinTolerance
                    ? tr('Dentro de 0,5 mm', 'Within 0.5 mm')
                    : tr(
                        `${currentReport.deviations.length} desvio(s) > 0,5 mm`,
                        `${currentReport.deviations.length} deviation(s) > 0.5 mm`,
                      )
                  : tr('Medindo...', 'Measuring...')}
              </Badge>
            </div>
            <div className="mt-1 text-[11px] text-text-secondary flex flex-col gap-0.5 font-mono">
              <span>{tr('tipo', 'type')}: {selectedDef.type}</span>
              <span>{tr('esperado', 'expected')}: {mapping.expectedModelUrl}</span>
              <span>
                {tr('configurado', 'configured')}:{' '}
                {mapping.configuredModelUrl ?? tr('nenhum (fallback procedural)', 'none (procedural fallback)')}
              </span>
              <span>
                {tr('renderização', 'rendering')}:{' '}
                {gltfStatus === 'glb'
                  ? tr('GLB carregado', 'GLB loaded')
                  : gltfStatus === 'error'
                    ? tr('Fallback procedural (erro ao carregar .glb)', 'Procedural fallback (.glb load error)')
                    : gltfStatus === 'loading'
                      ? tr('Carregando .glb (fallback ativo)...', 'Loading .glb (fallback active)...')
                      : tr('Procedural padrão', 'Default procedural')}
              </span>
            </div>
          </div>

          {currentReport && (
            <>
              <section className="rounded border border-border-subtle bg-surface-elevated/60 p-2 flex flex-col gap-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary m-0">
                  {tr('Dimensões & Pivô (mm)', 'Dimensions & Pivot (mm)')}
                </h3>
                <div className="grid grid-cols-3 gap-1 text-[11px] font-mono">
                  <span className="text-text-muted">{tr('Eixo', 'Axis')}</span>
                  <span className="text-text-muted">{tr('Real / Catálogo', 'Actual / Catalog')}</span>
                  <span className="text-text-muted text-right">Delta</span>

                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                    const delta = currentReport.sizeDeltaMm[idx];
                    const over = Math.abs(delta) > INSPECTION_TOLERANCE_MM;
                    return (
                      <div key={axis} className="contents">
                        <span>{axis}</span>
                        <span>
                          {currentReport.actualSizeMm[idx].toFixed(2)} /{' '}
                          {currentReport.expectedSizeMm[idx].toFixed(2)}
                        </span>
                        <span className={cn('text-right', over ? 'text-red-400 font-semibold' : 'text-green-400')}>
                          {fmtSignedMm(delta)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-border-subtle pt-1.5 mt-1 flex flex-col gap-0.5 text-[11px] font-mono">
                  <div className="flex justify-between">
                    <span>{tr('Centro XZ:', 'XZ Center:')}</span>
                    <span
                      className={
                        currentReport.centerXzDeviationMm > INSPECTION_TOLERANCE_MM
                          ? 'text-red-400 font-semibold'
                          : 'text-green-400'
                      }
                    >
                      {fmtMm(currentReport.centerXzDeviationMm)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{tr('Apoio Base (Y=0):', 'Base Rest (Y=0):')}</span>
                    <span
                      className={
                        currentReport.baseYDeviationMm > INSPECTION_TOLERANCE_MM
                          ? 'text-red-400 font-semibold'
                          : 'text-green-400'
                      }
                    >
                      {fmtMm(currentReport.bboxMinMm[1])}
                    </span>
                  </div>
                  <div className="flex justify-between text-text-muted">
                    <span>{tr('Malhas / Triângulos:', 'Meshes / Triangles:')}</span>
                    <span>
                      {currentReport.meshCount} / {currentReport.triangleCount}
                    </span>
                  </div>
                </div>
              </section>

              {currentReport.deviations.length > 0 && (
                <section
                  role="alert"
                  className="rounded border border-red-500/70 bg-red-950/60 p-2 flex flex-col gap-1"
                >
                  <h3 className="text-[11px] font-semibold text-red-200 m-0">
                    {tr(
                      `Desvios acima de ${INSPECTION_TOLERANCE_MM.toFixed(1)} mm (${currentReport.deviations.length})`,
                      `Deviations over ${INSPECTION_TOLERANCE_MM.toFixed(1)} mm (${currentReport.deviations.length})`,
                    )}
                  </h3>
                  <ul
                    tabIndex={0}
                    aria-label={tr('Lista de desvios acima da tolerância', 'Out-of-tolerance deviations list')}
                    className="m-0 pl-4 text-[11px] text-red-100 flex flex-col gap-0.5 max-h-36 overflow-y-auto"
                  >
                    {currentReport.deviations.map((d, idx) => (
                      <li key={`${d.kind}-${d.label}-${idx}`}>
                        {d.label}: <strong>{fmtMm(Math.abs(d.deltaMm))}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="flex flex-col gap-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary m-0">
                  {tr('Pinos do Catálogo', 'Catalog Pins')} ({currentReport.pinResults.length})
                </h3>
                <div
                  tabIndex={0}
                  aria-label={tr('Lista de pinos do componente', 'Component pin list')}
                  className="max-h-64 overflow-y-auto rounded border border-border-subtle divide-y divide-border-subtle"
                >
                  {currentReport.pinResults.map((p) => (
                    <div
                      key={p.pinId}
                      onMouseEnter={() => setHoveredPinId(p.pinId)}
                      onMouseLeave={() => setHoveredPinId(null)}
                      className={cn(
                        'px-2 py-1 flex items-center justify-between gap-2 text-[11px] font-mono',
                        hoveredPinId === p.pinId ? 'bg-sky-950/50' : 'bg-surface-elevated/40',
                      )}
                    >
                      <span className="truncate" title={p.label}>
                        {p.label}
                      </span>
                      <span
                        className={cn(
                          'shrink-0',
                          p.exceedsTolerance ? 'text-red-400 font-semibold' : 'text-green-400',
                        )}
                      >
                        {fmtMm(p.contactDistanceMm)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
