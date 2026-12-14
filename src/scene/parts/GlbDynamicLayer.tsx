import * as THREE from 'three';
import type { PlacedComponent } from '../../catalog/components';
import type { SimBridge, SimTelemetry } from '../../sim/simBridge';
import { useOledTexture } from './ModulesE3Meshes';
import { useLcd1602Texture } from './ModulesE7Meshes';
import { NeoPixelVariantMesh, TftLiveScreenOverlay } from './ModulesPhaseBMeshes';
import { resistorBandColors, SmokePuff } from './PassiveMeshes';

const KEYPAD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

function safeKeyNodeName(lbl: string): string {
  if (lbl === '*') return 'key_star';
  if (lbl === '#') return 'key_hash';
  return `key_${lbl}`;
}

/** Clones a mesh's MeshStandardMaterial once per GLB instance so sibling instances never share state. */
function getUniqueStandardMat(obj: THREE.Object3D | undefined): THREE.MeshStandardMaterial | null {
  if (!obj || !(obj instanceof THREE.Mesh)) return null;
  const mat = obj.material;
  if (!mat || Array.isArray(mat) || !(mat instanceof THREE.MeshStandardMaterial)) return null;
  if (!obj.userData.__clonedMat) {
    obj.material = mat.clone();
    obj.userData.__clonedMat = true;
  }
  return obj.material as THREE.MeshStandardMaterial;
}

/**
 * Re-parents a named glTF node inside a pivot wrapper at `pivot` (in parent-local space)
 * exactly once, enabling clean rotation around off-origin shafts/hinges without altering neutral geometry.
 */
function ensurePivot(
  root: THREE.Object3D,
  nodeName: string,
  pivot: [number, number, number],
): THREE.Object3D | null {
  const pivotName = `${nodeName}__pivot`;
  const existing = root.getObjectByName(pivotName);
  if (existing) return existing;

  const target = root.getObjectByName(nodeName);
  if (!target || !target.parent) return null;

  const wrapper = new THREE.Group();
  wrapper.name = pivotName;
  wrapper.position.set(pivot[0], pivot[1], pivot[2]);
  target.parent.add(wrapper);
  wrapper.add(target);
  target.position.set(-pivot[0], -pivot[1], -pivot[2]);
  return wrapper;
}

/**
 * Applies live simulation & user interaction state directly to cloned `.glb` scene nodes
 * (emissive LEDs, resistor bands, button/keypad press travel, potentiometer dial,
 * servo horn, NEMA 17 shaft, MPU6050 tilt, NeoPixel RGBs, relay/L298N indicators, and 3-DOF arm joints).
 */
export function applyGlbDynamicState(
  root: THREE.Object3D,
  component: PlacedComponent,
  telemetry: SimTelemetry,
): void {
  switch (component.type) {
    case 'led': {
      const color = component.props?.color ?? '#ef4444';
      const ledState = telemetry.ledStates[component.id];
      const brightness = ledState?.brightness ?? 0;
      const burned = Boolean(ledState?.burnedOut);

      for (const name of ['led_collar', 'led_body', 'led_dome']) {
        const mat = getUniqueStandardMat(root.getObjectByName(name));
        if (!mat) continue;
        mat.color.set(burned ? '#0f172a' : color);
        mat.emissive.set(burned ? '#000000' : color);
        mat.emissiveIntensity = burned ? 0 : brightness * (name === 'led_dome' ? 2.6 : 2.1);
        mat.transparent = true;
        mat.opacity = burned ? 0.95 : name === 'led_collar' ? 0.88 : 0.82;
      }
      const die = root.getObjectByName('led_die');
      if (die) {
        die.visible = !burned;
        const dieMat = getUniqueStandardMat(die);
        if (dieMat) {
          dieMat.emissive.set(burned ? '#000000' : color);
          dieMat.emissiveIntensity = burned ? 0 : 0.4 + brightness * 4.0;
        }
      }
      break;
    }

    case 'resistor': {
      const bands = resistorBandColors(component.props?.resistanceOhm ?? 220);
      bands.forEach((hex, i) => {
        const mat = getUniqueStandardMat(root.getObjectByName(`band_${i + 1}`));
        if (mat) mat.color.set(hex);
      });
      break;
    }

    case 'button': {
      const pressed = Boolean(component.props?.pressed);
      const plunger = root.getObjectByName('plunger');
      if (plunger) {
        plunger.position.y = pressed ? -0.0018 : 0;
        const mat = getUniqueStandardMat(plunger);
        if (mat) mat.color.set(pressed ? '#f87171' : '#dc2626');
      }
      break;
    }

    case 'potentiometer': {
      const potValue = component.props?.potValue ?? 0.5;
      const knob = root.getObjectByName('knob_rot');
      if (knob) {
        knob.rotation.y = (0.5 - potValue) * Math.PI * 1.5;
      }
      break;
    }

    case 'buzzer': {
      const active = (telemetry.buzzerFreqs[component.id] ?? 0) >= 40;
      const mat = getUniqueStandardMat(root.getObjectByName('buzzer_ring'));
      if (mat) {
        mat.color.set(active ? '#a855f7' : '#334155');
        mat.emissive.set(active ? '#a855f7' : '#000000');
        mat.emissiveIntensity = active ? 1.6 : 0;
      }
      break;
    }

    case 'servo': {
      const angleDeg = telemetry.servoAngles[component.id] ?? 90;
      const pivot = ensurePivot(root, 'servo_horn', [0.006, 0.023, -0.0033]);
      if (pivot) {
        pivot.rotation.y = ((angleDeg - 90) * Math.PI) / 180;
      }
      break;
    }

    case 'battery_lipo': {
      const is3s = (component.props?.batteryVoltage ?? 7.4) >= 10;
      const mat = getUniqueStandardMat(root.getObjectByName('lipo_pouch'));
      if (mat) mat.color.set(is3s ? '#1d4ed8' : '#3d4a5c');
      break;
    }

    case 'mpu6050': {
      const tiltX = component.props?.tiltX ?? 0;
      const tiltZ = component.props?.tiltZ ?? 0;
      root.rotation.set((tiltX * Math.PI) / 180, 0, (-tiltZ * Math.PI) / 180);
      break;
    }

    case 'ldr': {
      const lightLevel = component.props?.lightLevel ?? 0.5;
      const mat = getUniqueStandardMat(root.getObjectByName('ldr_face'));
      if (mat) {
        mat.emissive.set('#fde047');
        mat.emissiveIntensity = lightLevel * 1.8;
      }
      break;
    }

    case 'neopixel': {
      const colors = telemetry.neopixelColors[component.id] ?? [];
      for (let i = 0; i < 8; i++) {
        const col = colors[i] ?? '#1e293b';
        const lit = Boolean(colors[i] && colors[i] !== '#000000');
        const mat = getUniqueStandardMat(root.getObjectByName(`np_led_${i}`));
        if (mat) {
          mat.color.set(col);
          mat.emissive.set(lit ? col : '#000000');
          mat.emissiveIntensity = lit ? 2.4 : 0;
        }
      }
      break;
    }

    case 'relay_5v': {
      const active = Boolean(telemetry.relayStates[component.id]);
      const mat = getUniqueStandardMat(root.getObjectByName('relay_led'));
      if (mat) {
        mat.color.set(active ? '#22c55e' : '#7f1d1d');
        mat.emissive.set(active ? '#22c55e' : '#ef4444');
        mat.emissiveIntensity = active ? 2.6 : 0.4;
      }
      break;
    }

    case 'l298n_module': {
      const motors = telemetry.l298nMotors[component.id];
      const mA = motors?.left ?? 0;
      const mB = motors?.right ?? 0;
      const matA = getUniqueStandardMat(root.getObjectByName('l298n_led_a'));
      if (matA) {
        const active = Math.abs(mA) > 0.05;
        const c = active ? (mA > 0 ? '#22c55e' : '#f59e0b') : '#334155';
        matA.color.set(c);
        matA.emissive.set(active ? c : '#000000');
        matA.emissiveIntensity = active ? 1.8 : 0;
      }
      const matB = getUniqueStandardMat(root.getObjectByName('l298n_led_b'));
      if (matB) {
        const active = Math.abs(mB) > 0.05;
        const c = active ? (mB > 0 ? '#22c55e' : '#f59e0b') : '#334155';
        matB.color.set(c);
        matB.emissive.set(active ? c : '#000000');
        matB.emissiveIntensity = active ? 1.8 : 0;
      }
      break;
    }

    case 'stepper_nema17': {
      const angleDeg = telemetry.stepperAngles[component.id] ?? 0;
      const shaft = root.getObjectByName('shaft_rot');
      if (shaft) {
        shaft.rotation.y = (-angleDeg * Math.PI) / 180;
      }
      break;
    }

    case 'keypad_4x4': {
      const pressedKey = component.props?.pressedKey ?? null;
      KEYPAD_KEYS.forEach((row) => {
        row.forEach((lbl, c) => {
          const node = root.getObjectByName(safeKeyNodeName(lbl));
          if (!node) return;
          const isDown = pressedKey === lbl;
          const isAccent = c === 3 || lbl === '*' || lbl === '#';
          node.position.y = isDown ? -0.0014 : 0;
          const mat = getUniqueStandardMat(node);
          if (mat) {
            mat.color.set(isDown ? '#38bdf8' : isAccent ? '#bf1818' : '#0b47a3');
            mat.emissive.set(isDown ? '#38bdf8' : '#000000');
            mat.emissiveIntensity = isDown ? 0.9 : 0;
          }
        });
      });
      break;
    }

    case 'robot_arm_3dof': {
      const a = telemetry.armAngles[component.id];
      const baseDeg = a?.baseDeg ?? 90;
      const shoulderDeg = a?.shoulderDeg ?? 90;
      const elbowDeg = a?.elbowDeg ?? 90;
      const gripDeg = a?.gripDeg ?? 90;

      // Repivot nested joints using parent-relative offsets (base at 11mm, shoulder at 26.5mm, elbow at 51.5mm)
      const basePivot = ensurePivot(root, 'arm_base', [0, 0.011, 0]);
      const shoulderPivot = ensurePivot(root, 'arm_shoulder', [0, 0.0265, 0]);
      const elbowPivot = ensurePivot(root, 'arm_elbow', [0, 0.0515, 0]);

      if (basePivot) basePivot.rotation.y = ((baseDeg - 90) * Math.PI) / 180;
      if (shoulderPivot) shoulderPivot.rotation.x = ((shoulderDeg - 90) * Math.PI) / 180;
      if (elbowPivot) elbowPivot.rotation.x = ((elbowDeg - 90) * Math.PI) / 180;

      const gripDelta = ((gripDeg - 90) / 90) * 0.0045;
      const gripL = root.getObjectByName('arm_grip_l');
      const gripR = root.getObjectByName('arm_grip_r');
      if (gripL) gripL.position.x = -gripDelta;
      if (gripR) gripR.position.x = gripDelta;
      break;
    }

    case 'max7219_matrix': {
      const st = telemetry.max7219States?.[component.id];
      const rows = st?.rows ?? [0, 0, 0, 0, 0, 0, 0, 0];
      const scale = st?.shutdown ? 0 : 0.4 + ((st?.intensity ?? 8) / 15) * 2.2;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const lit = ((rows[r] >> (7 - c)) & 1) !== 0 && !st?.shutdown;
          const mat = getUniqueStandardMat(root.getObjectByName(`dot_${r}_${c}`));
          if (mat) {
            mat.color.set(lit ? '#ef4444' : '#450a0a');
            mat.emissive.set(lit ? '#ef4444' : '#000000');
            mat.emissiveIntensity = lit ? scale : 0;
          }
        }
      }
      break;
    }

    case 'seven_seg_1':
    case 'seven_seg_4':
    case 'tm1637_display': {
      const masks = telemetry.sevenSegStates?.[component.id] ?? [];
      const digits = component.type === 'seven_seg_1' ? 1 : 4;
      for (let d = 0; d < digits; d++) {
        const mask = masks[d] ?? 0;
        for (let bit = 0; bit < 8; bit++) {
          const mat = getUniqueStandardMat(root.getObjectByName(`seg_${d}_${bit}`));
          if (!mat) continue;
          const lit = ((mask >> bit) & 1) !== 0;
          mat.color.set(lit ? '#ef4444' : '#331515');
          mat.emissive.set(lit ? '#ef4444' : '#000000');
          mat.emissiveIntensity = lit ? 2.4 : 0;
        }
      }
      break;
    }

    case 'relay_2ch': {
      const ch = telemetry.relay2ChStates?.[component.id] ?? [false, false];
      for (let i = 0; i < 2; i++) {
        const arm = root.getObjectByName(`armature_${i + 1}`);
        if (arm) {
          arm.position.x = (i === 0 ? -0.0115 : 0.0115) + (ch[i] ? 0.0018 : -0.0018);
          const mat = getUniqueStandardMat(arm);
          if (mat) {
            mat.emissive.set(ch[i] ? '#22c55e' : '#000000');
            mat.emissiveIntensity = ch[i] ? 1.8 : 0;
          }
        }
        const ledMat = getUniqueStandardMat(root.getObjectByName(`relay_led_${i + 1}`));
        if (ledMat) {
          ledMat.color.set(ch[i] ? '#22c55e' : '#14532d');
          ledMat.emissive.set(ch[i] ? '#22c55e' : '#000000');
          ledMat.emissiveIntensity = ch[i] ? 2.4 : 0;
        }
      }
      break;
    }

    case 'dc_motor': {
      const speed = telemetry.dcMotorSpeeds?.[component.id] ?? 0;
      const shaft = root.getObjectByName('motor_shaft');
      if (shaft && Math.abs(speed) > 0.02) {
        shaft.rotation.z += speed * 0.25;
      }
      break;
    }

    case 'joystick': {
      const cap = root.getObjectByName('joy_cap');
      const shaft = root.getObjectByName('joy_shaft');
      const rawX = component.props?.joyX ?? 0;
      const rawY = component.props?.joyY ?? 0;
      const jx = rawX * 0.004;
      const jy = rawY * 0.004;
      const pressY = component.props?.pressed ? -0.0015 : 0;
      if (cap) {
        cap.position.x = jx;
        cap.position.z = -0.002 + jy;
        cap.position.y = 0.023 + pressY;
        cap.rotation.z = -rawX * 0.28;
        cap.rotation.x = rawY * 0.28;
      }
      if (shaft) {
        shaft.position.x = jx * 0.5;
        shaft.position.z = -0.002 + jy * 0.5;
        shaft.rotation.z = -rawX * 0.28;
        shaft.rotation.x = rawY * 0.28;
      }
      break;
    }

    case 'rotary_encoder': {
      const shaft = root.getObjectByName('enc_shaft');
      if (shaft) {
        shaft.rotation.y = ((component.props?.encoderSteps ?? 0) * Math.PI) / 10;
        shaft.position.y = 0.0156 + (component.props?.pressed ? -0.0014 : 0);
      }
      break;
    }

    case 'dip_switch_8': {
      const bits = component.props?.dipBits ?? 0;
      for (let i = 0; i < 8; i++) {
        const sw = root.getObjectByName(`dip_sw_${i}`);
        if (sw) {
          const on = ((bits >> i) & 1) !== 0;
          sw.position.z = on ? -0.0014 : 0.0014;
        }
      }
      break;
    }

    case 'pir_sensor': {
      const dome = getUniqueStandardMat(root.getObjectByName('pir_dome'));
      if (dome) {
        const active = Boolean(component.props?.motionDetected);
        dome.emissive.set(active ? '#f59e0b' : '#000000');
        dome.emissiveIntensity = active ? 0.65 : 0;
      }
      break;
    }

    case 'capacitor': {
      const isCeramic = component.props?.capacitorKind === 'ceramic';
      const body = getUniqueStandardMat(root.getObjectByName('cap_body'));
      const stripe = root.getObjectByName('cap_stripe');
      if (body) body.color.set(isCeramic ? '#d97706' : '#1d4ed8');
      if (stripe) stripe.visible = !isCeramic;
      break;
    }

    default:
      break;
  }
}

interface GlbDynamicOverlayProps {
  component: PlacedComponent;
  telemetry: SimTelemetry;
  bridge?: SimBridge;
  onButtonPress?: (componentId: string, pressed: boolean) => void;
  onKeypadPress?: (componentId: string, key: string | null) => void;
}

function OledLiveScreenOverlay({
  buffer,
  bridge,
  deviceId,
}: {
  buffer?: Uint8Array;
  bridge?: SimBridge;
  deviceId?: string;
}) {
  const tex = useOledTexture(buffer, bridge, deviceId);
  return (
    <mesh
      position={[0, 0.00615, 0.0035]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={() => null}
      userData={{ ignoreInspection: true }}
    >
      <planeGeometry args={[0.0254, 0.0144]} />
      <meshBasicMaterial map={tex} />
    </mesh>
  );
}

function LcdLiveScreenOverlay({
  state,
  bridge,
  deviceId,
}: {
  state?: SimTelemetry['lcdDisplays'][string];
  bridge?: SimBridge;
  deviceId?: string;
}) {
  const tex = useLcd1602Texture(state, bridge, deviceId);
  return (
    <mesh
      position={[0.0025, 0.01275, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={() => null}
      userData={{ ignoreInspection: true }}
    >
      <planeGeometry args={[0.0636, 0.0186]} />
      <meshBasicMaterial map={tex} />
    </mesh>
  );
}

/**
 * Supplemental runtime overlays for `.glb` models that need live Canvas/DataTexture displays,
 * clickable 3D actuators (push button, 4x4 keypad), or emissive LED halo / burnout smoke.
 * Every mesh is tagged `ignoreInspection: true` so `?inspect=1` metrics stay purely geometric.
 */
export function GlbDynamicOverlay({
  component,
  telemetry,
  bridge,
  onButtonPress,
  onKeypadPress,
}: GlbDynamicOverlayProps) {
  if (component.type === 'led') {
    const color = component.props?.color ?? '#ef4444';
    const ledState = telemetry.ledStates[component.id];
    const brightness = ledState?.brightness ?? 0;
    const burned = Boolean(ledState?.burnedOut);
    return (
      <>
        {!burned && brightness > 0.1 && (
          <mesh position={[0, 0.014, 0]} raycast={() => null} userData={{ ignoreInspection: true }}>
            <sphereGeometry args={[0.0098, 14, 14]} />
            <meshBasicMaterial color={color} transparent opacity={brightness * 0.24} depthWrite={false} />
          </mesh>
        )}
        {burned && <SmokePuff />}
      </>
    );
  }

  if (component.type === 'button') {
    const pressed = Boolean(component.props?.pressed);
    return (
      <mesh
        position={[0, pressed ? 0.0085 : 0.0102, 0]}
        userData={{ ignoreInspection: true }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onButtonPress?.(component.id, true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onButtonPress?.(component.id, false);
        }}
        onPointerLeave={() => {
          if (pressed) onButtonPress?.(component.id, false);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <cylinderGeometry args={[0.0052, 0.0052, 0.0046, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    );
  }

  if (component.type === 'oled_ssd1306') {
    return (
      <OledLiveScreenOverlay
        buffer={telemetry.oledBuffers[component.id]}
        bridge={bridge}
        deviceId={component.id}
      />
    );
  }

  if (component.type === 'lcd_16x2') {
    return (
      <LcdLiveScreenOverlay
        state={telemetry.lcdDisplays[component.id]}
        bridge={bridge}
        deviceId={component.id}
      />
    );
  }

  if (component.type === 'lcd_20x4') {
    return (
      <group scale={[1.22, 1, 1.85]} position={[0.002, 0.001, 0]} userData={{ ignoreInspection: true }}>
        <LcdLiveScreenOverlay
          state={telemetry.lcdDisplays[component.id]}
          bridge={bridge}
          deviceId={component.id}
        />
      </group>
    );
  }

  if (component.type === 'tft_ili9341') {
    return <TftLiveScreenOverlay state={telemetry.tftDisplays?.[component.id]} y={0.0113} />;
  }

  if (component.type === 'neopixel' && component.props?.neopixelLayout && component.props.neopixelLayout !== 'ring_8') {
    return (
      <group position={[0, 0.001, 0]} userData={{ ignoreInspection: true }}>
        <NeoPixelVariantMesh
          layout={component.props.neopixelLayout}
          colors={telemetry.neopixelColors[component.id]}
        />
      </group>
    );
  }

  if (component.type === 'rfid_mfrc522' && component.props?.rfidTagPresent) {
    return (
      <mesh position={[0, 0.014, -0.006]} raycast={() => null} userData={{ ignoreInspection: true }}>
        <boxGeometry args={[0.032, 0.0012, 0.022]} />
        <meshStandardMaterial color="#f8fafc" emissive="#38bdf8" emissiveIntensity={0.4} roughness={0.35} />
      </mesh>
    );
  }

  if (component.type === 'keypad_4x4') {
    const pressedKey = component.props?.pressedKey ?? null;
    return (
      <group userData={{ ignoreInspection: true }}>
        {KEYPAD_KEYS.map((row, r) =>
          row.map((keyLabel, c) => {
            const isDown = pressedKey === keyLabel;
            const x = -0.021 + c * 0.014;
            const z = -0.023 + r * 0.014;
            return (
              <mesh
                key={keyLabel}
                position={[x, isDown ? 0.0056 : 0.0066, z]}
                userData={{ ignoreInspection: true }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onKeypadPress?.(component.id, keyLabel);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onKeypadPress?.(component.id, null);
                }}
                onPointerLeave={() => {
                  if (isDown) onKeypadPress?.(component.id, null);
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <boxGeometry args={[0.012, 0.0038, 0.012]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            );
          }),
        )}
      </group>
    );
  }

  return null;
}
