import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import { COMPONENT_CATALOG, getPinWorldPos, PlacedComponent } from '../catalog/components';
import type { PinHoverTarget } from '../sim/pinXray';
import type { SimBridge, SimTelemetry } from '../sim/simBridge';
import { BreadboardMesh } from './parts/BreadboardMesh';
import { applyGlbDynamicState, GlbDynamicOverlay } from './parts/GlbDynamicLayer';
import { GltfPart, type GltfLoadStatus } from './parts/GltfPart';
import { getGlbSilkOverlay } from './parts/pcbTextures';
import { SmokePuff } from './parts/PassiveMeshes';
import { ProceduralPartBody } from './parts/ProceduralPartBody';

interface PartMesh3DProps {
  component: PlacedComponent;
  telemetry: SimTelemetry;
  bridge?: SimBridge;
  selected: boolean;
  highlighted?: boolean;
  highlightedPinId?: string;
  activeWirePinId?: string;
  wiringActive: boolean;
  draggingActive?: boolean;
  onSelect: (id: string, shiftKey?: boolean) => void;
  onStartDrag: (id: string, clientX: number, clientY: number) => void;
  onPinPointerDown?: (componentId: string, pinId: string, clientX: number, clientY: number) => void;
  onPinPointerUp?: (componentId: string, pinId: string) => void;
  onButtonPress: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
  onHoverPin: (text: string | null) => void;
  onHoverPinWorld?: (pos: [number, number, number] | null) => void;
  onHoverPinTarget?: (target: PinHoverTarget | null) => void;
}

export function PartMesh3D({
  component,
  telemetry,
  bridge,
  selected,
  highlighted = false,
  highlightedPinId,
  activeWirePinId,
  wiringActive,
  draggingActive,
  onSelect,
  onStartDrag,
  onPinPointerDown,
  onPinPointerUp,
  onButtonPress,
  onKeypadPress,
  onHoverPin,
  onHoverPinWorld,
  onHoverPinTarget,
}: PartMesh3DProps) {
  const def = COMPONENT_CATALOG[component.type];
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const [gltfStatus, setGltfStatus] = useState<GltfLoadStatus>(def.modelUrl ? 'loading' : 'procedural');
  const glbSceneRef = useRef<THREE.Object3D | null>(null);
  const isCoarsePointer = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    [],
  );

  const handleGlbSceneReady = useCallback(
    (scene: THREE.Object3D) => {
      glbSceneRef.current = scene;
      applyGlbDynamicState(scene, component, telemetry);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial sync on scene mount; reactive effect below updates on state changes
    [],
  );

  useEffect(() => {
    if (glbSceneRef.current && gltfStatus === 'glb') {
      applyGlbDynamicState(glbSceneRef.current, component, telemetry);
    }
  }, [component, telemetry, gltfStatus]);

  const hasFault = telemetry.faults.some((f) => f.componentId === component.id);
  const thermal = telemetry.thermalStates?.[component.id];
  const heatRatio = useMemo(() => {
    if (!thermal) return 0;
    const warmStart = Math.max(40, (telemetry.ambientTempC ?? 25) + 10);
    const span = Math.max(15, thermal.tMaxC - warmStart);
    return Math.max(0, Math.min(1, (thermal.tempC - warmStart) / span));
  }, [thermal, telemetry.ambientTempC]);
  const heatColor = heatRatio >= 0.9 || thermal?.overheating ? '#ef4444' : heatRatio >= 0.55 ? '#f97316' : '#f59e0b';
  const handleBodyPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.intersections.some((hit) => Boolean(hit.object.userData?.isPinTarget))) return;
    e.stopPropagation();
    onSelect(component.id, e.shiftKey);
    if (!wiringActive && e.button === 0 && !e.shiftKey) {
      onStartDrag(component.id, e.clientX, e.clientY);
    }
  };

  const outlineColor = useMemo(
    () => (highlighted ? '#f59e0b' : selected ? '#38bdf8' : undefined),
    [highlighted, selected],
  );
  const glbSilk = useMemo(
    () => (def.modelUrl ? getGlbSilkOverlay(def) : null),
    [def],
  );

  return (
    <group
      position={component.position}
      rotation={[0, component.rotationY, 0]}
      onPointerDown={handleBodyPointerDown}
      onClick={(e) => {
        if (e.intersections.some((hit) => Boolean(hit.object.userData?.isPinTarget))) return;
        e.stopPropagation();
      }}
    >
      <GltfPart
        modelUrl={def.modelUrl}
        modelScale={def.modelScale}
        modelOffset={def.modelOffset}
        onStatusChange={setGltfStatus}
        onSceneReady={handleGlbSceneReady}
        fallback={
          <ProceduralPartBody
            component={component}
            telemetry={telemetry}
            bridge={bridge}
            draggingActive={draggingActive}
            activeWirePinId={activeWirePinId}
            onPinPointerDown={onPinPointerDown}
            onPinPointerUp={onPinPointerUp}
            onHoverPin={onHoverPin}
            onHoverPinWorld={onHoverPinWorld}
            onHoverPinTarget={onHoverPinTarget}
            onButtonPress={onButtonPress}
            onKeypadPress={onKeypadPress}
          />
        }
      />

      {/* Dynamic overlays for loaded GLBs (live OLED/LCD displays, clickable button/keypad, LED halo/smoke) */}
      {gltfStatus === 'glb' && (
        <GlbDynamicOverlay
          component={component}
          telemetry={telemetry}
          bridge={bridge}
          onButtonPress={onButtonPress}
          onKeypadPress={onKeypadPress}
        />
      )}

      {/* Keep 420 clickable breadboard holes active even when breadboard.glb replaces the visual body */}
      {component.type === 'breadboard' && Boolean(def.modelUrl) && (
        <BreadboardMesh
          compId={component.id}
          holesOnly
          draggingActive={draggingActive}
          activeWirePinId={activeWirePinId}
          onPinPointerDown={onPinPointerDown}
          onPinPointerUp={onPinPointerUp}
          onHoverPin={onHoverPin}
          onHoverHole={(pinId) => {
            onHoverPinWorld?.(pinId ? getPinWorldPos(component, pinId) : null);
            onHoverPinTarget?.(pinId ? { componentId: component.id, pinId } : null);
          }}
        />
      )}

      {/* Crisp PCB silkscreen pin/port labels aligned to catalog coordinates */}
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

      {heatRatio > 0.04 && (
        <mesh position={[0, def.size[1] * 0.5 + 0.002, 0]} raycast={() => null}>
          <boxGeometry args={[def.size[0] * 1.06, Math.max(0.006, def.size[1] * 1.08), def.size[2] * 1.06]} />
          <meshBasicMaterial
            color={heatColor}
            transparent
            opacity={0.12 + heatRatio * 0.28}
            depthWrite={false}
          />
        </mesh>
      )}

      {hasFault && <SmokePuff />}

      {/* Selection ring (non-raycasted so it never blocks nearby holes/pins) */}
      {outlineColor && (
        <mesh position={[0, 0.0015, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry
            args={[
              Math.max(def.size[0], def.size[2]) * 0.52,
              Math.max(def.size[0], def.size[2]) * 0.56,
              32,
            ]}
          />
          <meshBasicMaterial color={outlineColor} />
        </mesh>
      )}

      {/* Clickable Gold/Color Pin Sockets (non-breadboard; breadboard uses instanced mesh) */}
      {component.type !== 'breadboard' &&
        def.pins.map((pin) => {
          const isHov = hoveredPin === pin.id;
          const isPinHighlighted = highlightedPinId === pin.id;
          const isWireOrigin = activeWirePinId === pin.id;
          const color = isWireOrigin
            ? '#22c55e'
            : pin.role === 'power_5v' || pin.role === 'power_3v3' || pin.role === 'power_vbat'
              ? '#ef4444'
              : pin.role === 'gnd'
                ? '#334155'
                : isPinHighlighted
                  ? '#f59e0b'
                  : isHov
                    ? '#38bdf8'
                    : '#fbbf24';
          const visualRadius = isWireOrigin
            ? 0.0026
            : isPinHighlighted || isCoarsePointer
              ? 0.0028
              : isHov
                ? 0.0024
                : 0.0017;
          const hitRadius = isPinHighlighted || wiringActive || isCoarsePointer ? 0.0036 : 0.003;
          return (
            <group key={pin.id} position={pin.localPos}>
              {/* Invisible generous hit target; pointerDown/pointerUp only (no onClick double-fire) */}
              <mesh
                userData={{ isPinTarget: true }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || draggingActive) return;
                  e.stopPropagation();
                  onPinPointerDown?.(component.id, pin.id, e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (e.button !== 0 || draggingActive) return;
                  e.stopPropagation();
                  onPinPointerUp?.(component.id, pin.id);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                onPointerOver={(e) => {
                  if (draggingActive) return;
                  e.stopPropagation();
                  setHoveredPin(pin.id);
                  onHoverPin(`${component.label}: ${pin.label}`);
                  onHoverPinWorld?.(getPinWorldPos(component, pin.id));
                  onHoverPinTarget?.({ componentId: component.id, pinId: pin.id });
                }}
                onPointerOut={() => {
                  setHoveredPin(null);
                  onHoverPin(null);
                  onHoverPinWorld?.(null);
                  onHoverPinTarget?.(null);
                }}
              >
                <sphereGeometry args={[hitRadius, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              {def.modelUrl ? (
                (isHov || isPinHighlighted || isWireOrigin || wiringActive || isCoarsePointer) && (
                  <mesh
                    position={[0, 0.0005, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    raycast={() => null}
                  >
                    <ringGeometry
                      args={[
                        isHov || isPinHighlighted || isWireOrigin ? 0.0011 : 0.0008,
                        isHov || isPinHighlighted || isWireOrigin ? 0.0021 : 0.0014,
                        16,
                      ]}
                    />
                    <meshBasicMaterial
                      color={color}
                      transparent
                      opacity={isHov || isPinHighlighted || isWireOrigin ? 0.95 : 0.45}
                    />
                  </mesh>
                )
              ) : (
                <mesh raycast={() => null}>
                  <sphereGeometry args={[visualRadius, 10, 10]} />
                  <meshStandardMaterial
                    color={color}
                    metalness={0.65}
                    roughness={0.25}
                    emissive={isWireOrigin ? '#22c55e' : isPinHighlighted ? '#f59e0b' : isHov ? '#38bdf8' : '#000000'}
                    emissiveIntensity={isWireOrigin || isPinHighlighted ? 1.4 : 0.8}
                  />
                </mesh>
              )}
            </group>
          );
        })}

      {selected && !wiringActive && (
        <Html
          position={[0, def.size[1] + 0.022, 0]}
          center
          distanceFactor={0.6}
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.92)',
              color: '#e2e8f0',
              border: '1px solid #38bdf8',
              borderRadius: 4,
              padding: '2px 6px',
              fontSize: 10,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {component.label}
          </div>
        </Html>
      )}
    </group>
  );
}
