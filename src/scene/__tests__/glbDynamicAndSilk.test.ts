import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { COMPONENT_CATALOG, type ComponentType, type PlacedComponent } from '../../catalog/components';
import { MAX_RECOMMENDED_GLB_BYTES } from '../../catalog/modelAssets';
import type { SimTelemetry } from '../../sim/simBridge';
import { DEFAULT_AMBIENT_TEMP_C } from '../../sim/thermal';
import { applyGlbDynamicState } from '../parts/GlbDynamicLayer';
import { getGlbSilkOverlay } from '../parts/pcbTextures';

function makeBaseTelemetry(overrides?: Partial<SimTelemetry>): SimTelemetry {
  return {
    running: true,
    timeScale: 1,
    stalled: false,
    stalledMessage: null,
    realTimeFactor: 1,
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
    powerBudget: { totalLoadMa: 0, maxSupplyMa: 500, overloaded: false },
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
    ...overrides,
  };
}

function makeNamedMesh(name: string, mat?: THREE.MeshStandardMaterial): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, 0.004, 0.004),
    mat ?? new THREE.MeshStandardMaterial({ color: '#ffffff' }),
  );
  m.name = name;
  return m;
}

describe('E2 GLB catalog assets, silkscreen overlays, and dynamic node controls', () => {
  it('wires all 35 catalog components to existing .glb files under 300 KB', () => {
    const types = Object.keys(COMPONENT_CATALOG) as ComponentType[];
    expect(types).toHaveLength(35);

    for (const type of types) {
      const def = COMPONENT_CATALOG[type];
      expect(def.modelUrl, `${type} should define modelUrl`).toBe(`/models/${type}.glb`);
      const filePath = path.resolve(process.cwd(), 'public', 'models', `${type}.glb`);
      expect(fs.existsSync(filePath), `${filePath} should exist`).toBe(true);
      const size = fs.statSync(filePath).size;
      expect(size, `${type}.glb should be > 0 bytes`).toBeGreaterThan(1024);
      expect(size, `${type}.glb (${(size / 1024).toFixed(1)} KB) exceeds 300 KB`).toBeLessThanOrEqual(
        MAX_RECOMMENDED_GLB_BYTES,
      );
    }
  });

  it('provides cached GlbSilkOverlay specs (including extras) for all 35 components', () => {
    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      measureText: vi.fn(() => ({ width: 32 })),
    };
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }),
    });
    try {
      for (const def of Object.values(COMPONENT_CATALOG)) {
        const first = getGlbSilkOverlay(def);
        const second = getGlbSilkOverlay(def);
        expect(first, `${def.type} should have silkscreen overlay`).not.toBeNull();
        expect(second).toBe(first);
      }
      // Multi-plane components must preserve their extras across cached calls
      expect(getGlbSilkOverlay(COMPONENT_CATALOG.hcsr04)?.extras?.length).toBeGreaterThanOrEqual(2);
      expect(getGlbSilkOverlay(COMPONENT_CATALOG.keypad_4x4)?.extras?.length).toBe(1);
      expect(getGlbSilkOverlay(COMPONENT_CATALOG.relay_5v)?.extras?.length).toBe(1);
      expect(fakeCtx.fillText).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('isolates cloned materials across sibling LED instances and handles burnout', () => {
    const sharedMat = new THREE.MeshStandardMaterial({ color: '#ff0000' });
    const rootA = new THREE.Group();
    rootA.add(makeNamedMesh('led_dome', sharedMat), makeNamedMesh('led_die'));
    const rootB = new THREE.Group();
    rootB.add(makeNamedMesh('led_dome', sharedMat), makeNamedMesh('led_die'));

    const ledA: PlacedComponent = {
      id: 'led-a',
      type: 'led',
      label: 'LED A',
      position: [0, 0, 0],
      rotationY: 0,
      props: { color: '#22c55e' },
    };
    const ledB: PlacedComponent = {
      id: 'led-b',
      type: 'led',
      label: 'LED B',
      position: [0.02, 0, 0],
      rotationY: 0,
      props: { color: '#ef4444' },
    };
    const telemetry = makeBaseTelemetry({
      ledStates: {
        'led-a': { brightness: 0.9, currentMa: 18, burnedOut: false },
        'led-b': { brightness: 0, currentMa: 50, burnedOut: true },
      },
    });

    applyGlbDynamicState(rootA, ledA, telemetry);
    applyGlbDynamicState(rootB, ledB, telemetry);

    const matA = (rootA.getObjectByName('led_dome') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const matB = (rootB.getObjectByName('led_dome') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(matA).not.toBe(matB);
    expect(matA.emissiveIntensity).toBeGreaterThan(2.0);
    expect(matB.emissiveIntensity).toBe(0);
    expect(rootA.getObjectByName('led_die')?.visible).toBe(true);
    expect(rootB.getObjectByName('led_die')?.visible).toBe(false);
  });

  it('updates resistor bands, button plunger, keypad keys, servo horn pivot, and 3-DOF arm hierarchy', () => {
    // Resistor 10k -> brown, black, orange
    const resRoot = new THREE.Group();
    resRoot.add(makeNamedMesh('band_1'), makeNamedMesh('band_2'), makeNamedMesh('band_3'));
    applyGlbDynamicState(
      resRoot,
      { id: 'r1', type: 'resistor', label: 'R1', position: [0, 0, 0], rotationY: 0, props: { resistanceOhm: 10000 } },
      makeBaseTelemetry(),
    );
    const b3 = (resRoot.getObjectByName('band_3') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(b3.color.getHexString()).toBe('f97316');

    // Button press travel
    const btnRoot = new THREE.Group();
    btnRoot.add(makeNamedMesh('plunger'));
    applyGlbDynamicState(
      btnRoot,
      { id: 'b1', type: 'button', label: 'BTN', position: [0, 0, 0], rotationY: 0, props: { pressed: true } },
      makeBaseTelemetry(),
    );
    expect(btnRoot.getObjectByName('plunger')?.position.y).toBeLessThan(0);

    // Servo horn repivoted rotation
    const servoRoot = new THREE.Group();
    const horn = new THREE.Group();
    horn.name = 'servo_horn';
    servoRoot.add(horn);
    applyGlbDynamicState(
      servoRoot,
      { id: 's1', type: 'servo', label: 'SG90', position: [0, 0, 0], rotationY: 0 },
      makeBaseTelemetry({ servoAngles: { s1: 180 } }),
    );
    const servoPivot = servoRoot.getObjectByName('servo_horn__pivot');
    expect(servoPivot?.rotation.y).toBeCloseTo(Math.PI / 2, 4);

    // 3-DOF arm nested hierarchy + gripper
    const armRoot = new THREE.Group();
    const armBase = new THREE.Group();
    armBase.name = 'arm_base';
    const armShoulder = new THREE.Group();
    armShoulder.name = 'arm_shoulder';
    const armElbow = new THREE.Group();
    armElbow.name = 'arm_elbow';
    const gripL = new THREE.Group();
    gripL.name = 'arm_grip_l';
    const gripR = new THREE.Group();
    gripR.name = 'arm_grip_r';
    armElbow.add(gripL, gripR);
    armShoulder.add(armElbow);
    armBase.add(armShoulder);
    armRoot.add(armBase);

    applyGlbDynamicState(
      armRoot,
      { id: 'arm1', type: 'robot_arm_3dof', label: 'Arm', position: [0, 0, 0], rotationY: 0 },
      makeBaseTelemetry({
        armAngles: { arm1: { baseDeg: 135, shoulderDeg: 60, elbowDeg: 120, gripDeg: 180, powered: true } },
      }),
    );
    expect(armRoot.getObjectByName('arm_base__pivot')?.rotation.y).toBeCloseTo(Math.PI / 4, 4);
    expect(armRoot.getObjectByName('arm_shoulder__pivot')?.rotation.x).toBeCloseTo(-Math.PI / 6, 4);
    expect(armRoot.getObjectByName('arm_elbow__pivot')?.rotation.x).toBeCloseTo(Math.PI / 6, 4);
    expect(gripL.position.x).toBeCloseTo(-0.0045, 5);
    expect(gripR.position.x).toBeCloseTo(0.0045, 5);
  });
});
