import { COMPONENT_CATALOG, type ComponentType, type PlacedComponent, type WireConnection } from '../catalog/components';
import type { ArenaConfig } from '../scene/PhysicsWorld';
import { ESP32_PRESETS } from '../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../sim/mcu/rp2040Presets';
import { FIRMWARE_PRESETS } from '../sim/presets';

export type WorkspaceViewMode = 'workbench' | 'obstacles' | 'line-track';

export interface SimProject {
  id: string;
  name: string;
  description: string;
  viewMode: WorkspaceViewMode;
  components: PlacedComponent[];
  wires: WireConnection[];
  /** Optional editable 3D Arena layout (E7) — remains optional for .dycth.json compatibility */
  arenaConfig?: ArenaConfig;
}

export const BLANK_PROJECT: SimProject = {
  id: 'blank-workbench',
  name: 'Bancada Vazia — Novo Projeto',
  description: 'Bancada 3D limpa para montar circuitos e robôs do zero.',
  viewMode: 'workbench',
  components: [],
  wires: [],
};

const getAvrPreset = (id: string) => FIRMWARE_PRESETS.find((p) => p.id === id)!;

export const STARTER_PROJECTS: SimProject[] = [
  {
    id: 'uno-breadboard-led',
    name: 'Arduino Uno: LED + Resistor na Protoboard',
    description: 'Circuito clássico na protoboard 3D. Experimente remover o resistor para ver a proteção de sobrecorrente!',
    viewMode: 'workbench',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.09, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'uno-blink',
          code: getAvrPreset('uno-blink').inoSource,
          hexOrBin: getAvrPreset('uno-blink').hex,
          binaryFormat: 'hex',
        },
      },
      {
        id: 'bb',
        type: 'breadboard',
        label: 'Protoboard',
        position: [0.06, 0, 0.02],
        rotationY: 0,
      },
      {
        id: 'r1',
        type: 'resistor',
        label: 'Resistor 220Ω',
        position: [0.025, 0.014, 0.01],
        rotationY: 0,
        props: { resistanceOhm: 220 },
      },
      {
        id: 'led1',
        type: 'led',
        label: 'LED Vermelho',
        position: [0.075, 0.014, 0.01],
        rotationY: 0,
        props: { color: '#ef4444' },
      },
    ],
    wires: [
      { id: 'w1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'bb', toPinId: '6a', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bb', fromPinId: '6c', toComponentId: 'r1', toPinId: 'P1', color: '#f59e0b' },
      { id: 'w3', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'bb', toPinId: '13c', color: '#f59e0b' },
      { id: 'w4', fromComponentId: 'bb', fromPinId: '13e', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bb', toPinId: 'tn_15', color: '#111827' },
      { id: 'w6', fromComponentId: 'bb', fromPinId: 'tn_2', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ],
  },
  {
    id: 'uno-interactive-lab',
    name: 'Arduino Uno: Botão + Potenciômetro + Servo + Buzzer',
    description: 'Clique no Botão 3D para tocar o Buzzer/LED; gire o Potenciômetro para mover o braço do Servo.',
    viewMode: 'workbench',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.09, 0, 0.03],
        rotationY: 0,
        props: {
          firmwarePresetId: 'uno-interactive',
          code: getAvrPreset('uno-interactive').inoSource,
          hexOrBin: getAvrPreset('uno-interactive').hex,
          binaryFormat: 'hex',
        },
      },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.06, 0, 0.03], rotationY: 0 },
      { id: 'btn1', type: 'button', label: 'Botão (D2)', position: [0.01, 0.014, 0.02], rotationY: 0, props: { pressed: false } },
      { id: 'r_pd', type: 'resistor', label: 'Pull-down 10kΩ', position: [0.01, 0.014, -0.015], rotationY: 0, props: { resistanceOhm: 10000 } },
      { id: 'r_led', type: 'resistor', label: 'Resistor 220Ω', position: [0.08, 0.014, -0.01], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED Status', position: [0.115, 0.014, -0.01], rotationY: 0, props: { color: '#22c55e' } },
      { id: 'pot1', type: 'potentiometer', label: 'Potenciômetro', position: [-0.02, 0, -0.06], rotationY: 0, props: { potValue: 0.5 } },
      { id: 'servo1', type: 'servo', label: 'Micro Servo SG90', position: [0.04, 0, -0.06], rotationY: 0 },
      { id: 'buz1', type: 'buzzer', label: 'Buzzer Piezo', position: [0.10, 0, -0.06], rotationY: 0 },
    ],
    wires: [
      // Power rails
      { id: 'wp1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'bb', toPinId: 'bp_1', color: '#ef4444' },
      { id: 'wg1', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'bb', toPinId: 'bn_1', color: '#111827' },
      // Button -> D2 with 10k pull-down
      { id: 'wb1', fromComponentId: 'bb', fromPinId: 'bp_4', toComponentId: 'btn1', toPinId: 'A', color: '#ef4444' },
      { id: 'wb2', fromComponentId: 'btn1', fromPinId: 'B', toComponentId: 'bb', toPinId: '5a', color: '#3b82f6' },
      { id: 'wb3', fromComponentId: 'bb', fromPinId: '5b', toComponentId: 'uno', toPinId: 'D2', color: '#3b82f6' },
      { id: 'wb4', fromComponentId: 'bb', fromPinId: '5e', toComponentId: 'r_pd', toPinId: 'P1', color: '#64748b' },
      { id: 'wb5', fromComponentId: 'r_pd', fromPinId: 'P2', toComponentId: 'bb', toPinId: 'bn_6', color: '#111827' },
      // Potentiometer -> A0
      { id: 'wpot1', fromComponentId: 'bb', fromPinId: 'bp_2', toComponentId: 'pot1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wpot2', fromComponentId: 'bb', fromPinId: 'bn_2', toComponentId: 'pot1', toPinId: 'GND', color: '#111827' },
      { id: 'wpot3', fromComponentId: 'pot1', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      // Servo -> D9
      { id: 'ws1', fromComponentId: 'bb', fromPinId: 'bp_10', toComponentId: 'servo1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'ws2', fromComponentId: 'bb', fromPinId: 'bn_10', toComponentId: 'servo1', toPinId: 'GND', color: '#111827' },
      { id: 'ws3', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'servo1', toPinId: 'SIG', color: '#eab308' },
      // Buzzer -> D8
      { id: 'wbz1', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'buz1', toPinId: 'POS', color: '#a855f7' },
      { id: 'wbz2', fromComponentId: 'bb', fromPinId: 'bn_18', toComponentId: 'buz1', toPinId: 'NEG', color: '#111827' },
      // LED -> D13 via 220 ohm
      { id: 'wl1', fromComponentId: 'uno', fromPinId: 'D13', toComponentId: 'r_led', toPinId: 'P1', color: '#22c55e' },
      { id: 'wl2', fromComponentId: 'r_led', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#22c55e' },
      { id: 'wl3', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bb', toPinId: 'bn_24', color: '#111827' },
    ],
  },
  {
    id: 'uno-obstacle-robot',
    name: 'Robô 3D: Desvio de Obstáculos (HC-SR04)',
    description: 'Arduino Uno ligado ao Chassi L298N e ao ultrassônico HC-SR04 rodando na Arena Física Rapier3D.',
    viewMode: 'obstacles',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.07, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'obstacle-avoider',
          code: getAvrPreset('obstacle-avoider').inoSource,
          hexOrBin: getAvrPreset('obstacle-avoider').hex,
          binaryFormat: 'hex',
        },
      },
      { id: 'chassis', type: 'robot_chassis', label: 'Chassi 2WD + L298N', position: [0.06, 0, 0.02], rotationY: 0 },
      { id: 'sonar', type: 'hcsr04', label: 'HC-SR04 Frontal', position: [0.06, 0, -0.06], rotationY: 0 },
    ],
    wires: [
      { id: 'wr1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'chassis', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wr2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'chassis', toPinId: 'GND', color: '#111827' },
      { id: 'wr3', fromComponentId: 'uno', fromPinId: 'D2', toComponentId: 'chassis', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'wr4', fromComponentId: 'uno', fromPinId: 'D4', toComponentId: 'chassis', toPinId: 'IN2', color: '#3b82f6' },
      { id: 'wr5', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'chassis', toPinId: 'ENA', color: '#eab308' },
      { id: 'wr6', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'chassis', toPinId: 'IN3', color: '#22c55e' },
      { id: 'wr7', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'chassis', toPinId: 'IN4', color: '#22c55e' },
      { id: 'wr8', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'chassis', toPinId: 'ENB', color: '#eab308' },
      { id: 'ws1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'sonar', toPinId: 'VCC', color: '#ef4444' },
      { id: 'ws2', fromComponentId: 'uno', fromPinId: 'GND_TOP', toComponentId: 'sonar', toPinId: 'GND', color: '#111827' },
      { id: 'ws3', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'sonar', toPinId: 'TRIG', color: '#06b6d4' },
      { id: 'ws4', fromComponentId: 'uno', fromPinId: 'D10', toComponentId: 'sonar', toPinId: 'ECHO', color: '#a855f7' },
    ],
  },
  {
    id: 'uno-line-robot',
    name: 'Robô 3D: Seguidor de Linha (2× IR)',
    description: 'Arduino Uno ligado ao Chassi L298N e 2 sensores IR (A0/A1) seguindo a pista preta.',
    viewMode: 'line-track',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.07, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'line-follower',
          code: getAvrPreset('line-follower').inoSource,
          hexOrBin: getAvrPreset('line-follower').hex,
          binaryFormat: 'hex',
        },
      },
      { id: 'chassis', type: 'robot_chassis', label: 'Chassi 2WD + L298N', position: [0.06, 0, 0.02], rotationY: 0 },
      { id: 'ir_l', type: 'ir_sensor', label: 'IR Esquerdo', position: [0.03, 0, -0.06], rotationY: 0 },
      { id: 'ir_r', type: 'ir_sensor', label: 'IR Direito', position: [0.09, 0, -0.06], rotationY: 0 },
    ],
    wires: [
      { id: 'wr1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'chassis', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wr2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'chassis', toPinId: 'GND', color: '#111827' },
      { id: 'wr3', fromComponentId: 'uno', fromPinId: 'D2', toComponentId: 'chassis', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'wr4', fromComponentId: 'uno', fromPinId: 'D4', toComponentId: 'chassis', toPinId: 'IN2', color: '#3b82f6' },
      { id: 'wr5', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'chassis', toPinId: 'ENA', color: '#eab308' },
      { id: 'wr6', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'chassis', toPinId: 'IN3', color: '#22c55e' },
      { id: 'wr7', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'chassis', toPinId: 'IN4', color: '#22c55e' },
      { id: 'wr8', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'chassis', toPinId: 'ENB', color: '#eab308' },
      { id: 'wi1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'ir_l', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wi2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'ir_l', toPinId: 'GND', color: '#111827' },
      { id: 'wi3', fromComponentId: 'ir_l', fromPinId: 'OUT', toComponentId: 'uno', toPinId: 'A0', color: '#f97316' },
      { id: 'wi4', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'ir_r', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wi5', fromComponentId: 'uno', fromPinId: 'GND_TOP', toComponentId: 'ir_r', toPinId: 'GND', color: '#111827' },
      { id: 'wi6', fromComponentId: 'ir_r', fromPinId: 'OUT', toComponentId: 'uno', toPinId: 'A1', color: '#06b6d4' },
    ],
  },
  {
    id: 'pico-gpio-lab',
    name: 'Raspberry Pi Pico: Botão GP14 → LED GP15 (RP2040)',
    description: 'ARM Cortex-M0+ real via rp2040js! Pressione o botão 3D ligado ao GP14 para acender o LED em GP15.',
    viewMode: 'workbench',
    components: [
      {
        id: 'pico',
        type: 'rpi_pico',
        label: 'Raspberry Pi Pico',
        position: [-0.08, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: RP2040_PRESETS.buttonLed.id,
          code: RP2040_PRESETS.buttonLed.code,
          hexOrBin: RP2040_PRESETS.buttonLed.binBase64,
          binaryFormat: 'bin',
        },
      },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.06, 0, 0.02], rotationY: 0 },
      { id: 'btn1', type: 'button', label: 'Botão GP14', position: [0.01, 0.014, 0.01], rotationY: 0, props: { pressed: false } },
      { id: 'r_pd', type: 'resistor', label: 'Pull-down 10kΩ', position: [0.01, 0.014, -0.015], rotationY: 0, props: { resistanceOhm: 10000 } },
      { id: 'r1', type: 'resistor', label: 'Resistor 220Ω', position: [0.075, 0.014, 0.01], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED Azul', position: [0.11, 0.014, 0.01], rotationY: 0, props: { color: '#3b82f6' } },
    ],
    wires: [
      { id: 'wp1', fromComponentId: 'pico', fromPinId: '3V3', toComponentId: 'bb', toPinId: 'bp_1', color: '#ef4444' },
      { id: 'wg1', fromComponentId: 'pico', fromPinId: 'GND', toComponentId: 'bb', toPinId: 'bn_1', color: '#111827' },
      { id: 'wb1', fromComponentId: 'bb', fromPinId: 'bp_4', toComponentId: 'btn1', toPinId: 'A', color: '#ef4444' },
      { id: 'wb2', fromComponentId: 'btn1', fromPinId: 'B', toComponentId: 'bb', toPinId: '6a', color: '#3b82f6' },
      { id: 'wb3', fromComponentId: 'bb', fromPinId: '6b', toComponentId: 'pico', toPinId: 'GP14', color: '#3b82f6' },
      { id: 'wb4', fromComponentId: 'bb', fromPinId: '6e', toComponentId: 'r_pd', toPinId: 'P1', color: '#64748b' },
      { id: 'wb5', fromComponentId: 'r_pd', fromPinId: 'P2', toComponentId: 'bb', toPinId: 'bn_6', color: '#111827' },
      { id: 'wl1', fromComponentId: 'pico', fromPinId: 'GP15', toComponentId: 'r1', toPinId: 'P1', color: '#22c55e' },
      { id: 'wl2', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#22c55e' },
      { id: 'wl3', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bb', toPinId: 'bn_20', color: '#111827' },
    ],
  },
  {
    id: 'esp32-wasm-lab',
    name: 'ESP32 DevKit: Potenciômetro G34 → PWM G4 + Buzzer G25',
    description: 'ESP32 real via @hdevlop/esp32-wasm! Gire o Potenciômetro > 50% para acionar o Buzzer e LED.',
    viewMode: 'workbench',
    components: [
      {
        id: 'esp',
        type: 'esp32_devkit',
        label: 'ESP32 DevKit',
        position: [-0.08, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: ESP32_PRESETS.dimmerAlert.id,
          code: ESP32_PRESETS.dimmerAlert.code,
          hexOrBin: ESP32_PRESETS.dimmerAlert.wasmBase64,
          binaryFormat: 'wasm',
        },
      },
      { id: 'bb', type: 'breadboard', label: 'Protoboard', position: [0.06, 0, 0.02], rotationY: 0 },
      { id: 'pot1', type: 'potentiometer', label: 'Potenciômetro', position: [0.0, 0, -0.05], rotationY: 0, props: { potValue: 0.7 } },
      { id: 'r1', type: 'resistor', label: 'Resistor 220Ω', position: [0.05, 0.014, 0.01], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED Amarelo', position: [0.09, 0.014, 0.01], rotationY: 0, props: { color: '#eab308' } },
      { id: 'buz1', type: 'buzzer', label: 'Buzzer G25', position: [0.09, 0, -0.05], rotationY: 0 },
    ],
    wires: [
      { id: 'wp1', fromComponentId: 'esp', fromPinId: '3V3', toComponentId: 'bb', toPinId: 'bp_1', color: '#ef4444' },
      { id: 'wg1', fromComponentId: 'esp', fromPinId: 'GND', toComponentId: 'bb', toPinId: 'bn_1', color: '#111827' },
      { id: 'wpot1', fromComponentId: 'bb', fromPinId: 'bp_3', toComponentId: 'pot1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wpot2', fromComponentId: 'bb', fromPinId: 'bn_3', toComponentId: 'pot1', toPinId: 'GND', color: '#111827' },
      { id: 'wpot3', fromComponentId: 'pot1', fromPinId: 'WIPER', toComponentId: 'esp', toPinId: 'G34', color: '#22c55e' },
      { id: 'wl1', fromComponentId: 'esp', fromPinId: 'G4', toComponentId: 'r1', toPinId: 'P1', color: '#eab308' },
      { id: 'wl2', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#eab308' },
      { id: 'wl3', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bb', toPinId: 'bn_15', color: '#111827' },
      { id: 'wbz1', fromComponentId: 'esp', fromPinId: 'G25', toComponentId: 'buz1', toPinId: 'POS', color: '#a855f7' },
      { id: 'wbz2', fromComponentId: 'bb', fromPinId: 'bn_22', toComponentId: 'buz1', toPinId: 'NEG', color: '#111827' },
    ],
  },
];

const STORAGE_KEY = 'dycth_saved_projects_v1';

export function loadSavedProjects(): SimProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SimProject[]) : [];
  } catch {
    return [];
  }
}

export function saveProjectToStorage(project: SimProject): SimProject[] {
  const existing = loadSavedProjects().filter((p) => p.id !== project.id);
  const next = [project, ...existing];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function deleteSavedProject(id: string): SimProject[] {
  const next = loadSavedProjects().filter((p) => p.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function duplicateProject(project: SimProject, newId: string, newName?: string): SimProject {
  return {
    ...structuredClone(project),
    id: newId,
    name: newName ?? `${project.name} (Cópia)`,
    description: project.description || 'Cópia de projeto',
  };
}

function getFootprintHalfExtents(type: ComponentType, rotationY: number): [number, number] {
  const [w, , d] = COMPONENT_CATALOG[type].size;
  const c = Math.abs(Math.cos(rotationY));
  const s = Math.abs(Math.sin(rotationY));
  return [(w * c + d * s) / 2, (w * s + d * c) / 2];
}

const WORKBENCH_HALF_X = 0.25;
const WORKBENCH_HALF_Z = 0.18;
const PLACEMENT_MARGIN = 0.012;
const PLACEMENT_STEP = 0.02;

/**
 * Finds a free [x, z] slot on the 3D workbench that does not overlap existing components.
 */
export function findFreeSlotXZ(
  existing: PlacedComponent[],
  type: ComponentType,
  preferredXZ: [number, number] = [0, -0.02],
): [number, number] {
  const [hw, hd] = getFootprintHalfExtents(type, 0);
  const minX = -WORKBENCH_HALF_X + hw;
  const maxX = WORKBENCH_HALF_X - hw;
  const minZ = -WORKBENCH_HALF_Z + hd;
  const maxZ = WORKBENCH_HALF_Z - hd;
  const snap5mm = (v: number) => Math.round(v / 0.005) * 0.005;

  const occupied = existing.map((comp) => {
    const [chw, chd] = getFootprintHalfExtents(comp.type, comp.rotationY);
    return { x: comp.position[0], z: comp.position[2], hw: chw, hd: chd };
  });

  const fits = (cx: number, cz: number): boolean => {
    if (cx < minX - 1e-6 || cx > maxX + 1e-6 || cz < minZ - 1e-6 || cz > maxZ + 1e-6) {
      return false;
    }
    return !occupied.some(
      (o) =>
        Math.abs(cx - o.x) < hw + o.hw + PLACEMENT_MARGIN &&
        Math.abs(cz - o.z) < hd + o.hd + PLACEMENT_MARGIN,
    );
  };

  const clampX = (v: number) => Math.max(minX, Math.min(maxX, v));
  const clampZ = (v: number) => Math.max(minZ, Math.min(maxZ, v));
  const px = snap5mm(clampX(preferredXZ[0]));
  const pz = snap5mm(clampZ(preferredXZ[1]));
  if (fits(px, pz)) return [px, pz];

  const candidates: Array<{ x: number; z: number; dist: number }> = [];
  for (let x = minX; x <= maxX + 1e-6; x += PLACEMENT_STEP) {
    for (let z = minZ; z <= maxZ + 1e-6; z += PLACEMENT_STEP) {
      const sx = snap5mm(clampX(x));
      const sz = snap5mm(clampZ(z));
      candidates.push({ x: sx, z: sz, dist: Math.hypot(sx - px, sz - pz) });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);

  for (const c of candidates) {
    if (fits(c.x, c.z)) return [c.x, c.z];
  }

  // Fallback when workbench is completely packed: staggered offset inside bounds
  const fallbackX = snap5mm(clampX(px + ((existing.length % 5) - 2) * 0.025));
  const fallbackZ = snap5mm(clampZ(pz + (Math.floor(existing.length / 5) % 4) * 0.025));
  return [fallbackX, fallbackZ];
}
