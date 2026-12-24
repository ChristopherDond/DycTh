import { getDefaultProjectRepository } from './projectRepository';
import { CURRENT_SCHEMA_VERSION } from './projectSchema';
import { COMPONENT_CATALOG, type ComponentType, type PlacedComponent, type WireConnection } from '../catalog/components';
import { tr } from '../i18n';
import { type ArenaConfig, createDefaultArenaConfig, DEFAULT_DOCKING_STATION } from '../scene/arenaConfig';
import { createAssemblyTemplate, type RobotAssemblySpec } from '../scene/robotAssembly';
import type { WorkbenchRealismConfig } from '../sim/workbenchRealism';
import { ESP32_PRESETS } from '../sim/mcu/esp32Presets';
import { RP2040_PRESETS } from '../sim/mcu/rp2040Presets';
import { RPI_PYTHON_PRESETS } from '../sim/mcu/rpiPresets';
import { FIRMWARE_PRESETS } from '../sim/presets';

export type WorkspaceViewMode = 'workbench' | 'obstacles' | 'line-track';

export interface Note3D {
  id: string;
  text: string;
  position: [number, number, number];
  color?: string;
  anchorComponentId?: string;
}

export interface SimProject {
  schemaVersion?: number; // absent = legacy v1
  id: string;
  name: string;
  description: string;
  viewMode: WorkspaceViewMode;
  components: PlacedComponent[];
  wires: WireConnection[];
  /** Optional 3D sticky-note annotations (anchored to a component or free on workbench) */
  notes?: Note3D[];
  /** Optional editable 3D Arena layout — remains optional for .dycth.json compatibility */
  arenaConfig?: ArenaConfig;
  /** Optional modular mechanical link/joint assembly (Phase 2) */
  robotAssembly?: RobotAssemblySpec | null;
  /** Optional workbench ambient temperature in °C (default 25 °C) */
  ambientTempC?: number;
  /** Optional opt-in workbench Chaos / Fault Mode realism config */
  workbenchRealism?: WorkbenchRealismConfig;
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
    id: 'uno-docking-robot',
    name: 'Robô 3D: Estação de Acoplamento (Trilha Lisa + 2× Contato)',
    description: 'Seguidor de linha (2× IR) aproximando uma estação de acoplamento com 2 sensores de contato (Esq/Dir) sobre piso liso (μ=0.06).',
    viewMode: 'line-track',
    arenaConfig: {
      ...createDefaultArenaConfig(),
      dockingStation: { ...DEFAULT_DOCKING_STATION },
    },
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
      { id: 'wc1', fromComponentId: 'chassis', fromPinId: 'CONTACT_L', toComponentId: 'uno', toPinId: 'D11', color: '#a855f7' },
      { id: 'wc2', fromComponentId: 'chassis', fromPinId: 'CONTACT_R', toComponentId: 'uno', toPinId: 'D12', color: '#ec4899' },
    ],
  },
  {
    id: 'uno-mobile-manipulator',
    name: 'Robô 3D: Manipulador Móvel (Rover + Braço 3-DOF + Para-choque)',
    description: 'Chassi 4WD com Braço 3-DOF montado no teto (pino TOUCH em D12), sonar frontal e para-choque físico (botão em A2).',
    viewMode: 'obstacles',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.09, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'obstacle-avoider',
          code: getAvrPreset('obstacle-avoider').inoSource,
          hexOrBin: getAvrPreset('obstacle-avoider').hex,
          binaryFormat: 'hex',
        },
      },
      {
        id: 'chassis',
        type: 'robot_chassis',
        label: 'Chassi 4WD + L298N',
        position: [0.05, 0, 0.04],
        rotationY: 0,
        props: { chassisDrive: '4wd' },
      },
      {
        id: 'bat_5v',
        type: 'battery_5v',
        label: 'Fonte 5V (Atuadores)',
        position: [-0.15, 0, -0.07],
        rotationY: 0,
      },
      {
        id: 'arm',
        type: 'robot_arm_3dof',
        label: 'Braço 3-DOF (Teto)',
        position: [0.16, 0, 0.02],
        rotationY: 0,
        props: { mountOnChassis: true },
      },
      {
        id: 'sonar',
        type: 'hcsr04',
        label: 'HC-SR04 Frontal',
        position: [0.02, 0, -0.07],
        rotationY: 0,
        props: { mountSlot: 'front', mountOffsetMm: 0, mountYawDeg: 0 },
      },
      {
        id: 'bumper_f',
        type: 'button',
        label: 'Para-choque Frontal',
        position: [0.11, 0, -0.07],
        rotationY: 0,
        props: { pressed: false, mountSlot: 'front', mountOffsetMm: 0 },
      },
    ],
    wires: [
      { id: 'wm1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'chassis', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wm2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'chassis', toPinId: 'GND', color: '#111827' },
      { id: 'wm3', fromComponentId: 'uno', fromPinId: 'D2', toComponentId: 'chassis', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'wm4', fromComponentId: 'uno', fromPinId: 'D4', toComponentId: 'chassis', toPinId: 'IN2', color: '#3b82f6' },
      { id: 'wm5', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'chassis', toPinId: 'ENA', color: '#eab308' },
      { id: 'wm6', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'chassis', toPinId: 'IN3', color: '#22c55e' },
      { id: 'wm7', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'chassis', toPinId: 'IN4', color: '#22c55e' },
      { id: 'wm8', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'chassis', toPinId: 'ENB', color: '#eab308' },
      { id: 'ws1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'sonar', toPinId: 'VCC', color: '#ef4444' },
      { id: 'ws2', fromComponentId: 'uno', fromPinId: 'GND_TOP', toComponentId: 'sonar', toPinId: 'GND', color: '#111827' },
      { id: 'ws3', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'sonar', toPinId: 'TRIG', color: '#06b6d4' },
      { id: 'ws4', fromComponentId: 'uno', fromPinId: 'D10', toComponentId: 'sonar', toPinId: 'ECHO', color: '#a855f7' },
      { id: 'wa1', fromComponentId: 'bat_5v', fromPinId: 'VCC', toComponentId: 'arm', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wa2', fromComponentId: 'bat_5v', fromPinId: 'GND', toComponentId: 'arm', toPinId: 'GND', color: '#111827' },
      { id: 'wa2b', fromComponentId: 'bat_5v', fromPinId: 'GND', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      { id: 'wa3', fromComponentId: 'arm', fromPinId: 'TOUCH', toComponentId: 'uno', toPinId: 'D12', color: '#22c55e' },
      { id: 'wb1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'bumper_f', toPinId: 'A', color: '#ef4444' },
      { id: 'wb2', fromComponentId: 'bumper_f', fromPinId: 'B', toComponentId: 'uno', toPinId: 'A2', color: '#f97316' },
    ],
  },
  {
    id: 'uno-servo-elevator',
    name: 'Robô 3D: Elevador Linear Modular (Servo + Junta Prismática)',
    description: 'Mecanismo modular (robotAssembly) com torre fixa e plataforma prismática acionada pelo Servo em D9 via potenciômetro em A0.',
    viewMode: 'obstacles',
    robotAssembly: createAssemblyTemplate('linear-elevator', ['srv1']),
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.09, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'uno-interactive',
          code: getAvrPreset('uno-interactive').inoSource,
          hexOrBin: getAvrPreset('uno-interactive').hex,
          binaryFormat: 'hex',
        },
      },
      {
        id: 'pot1',
        type: 'potentiometer',
        label: 'Altura (A0)',
        position: [0.02, 0, 0.04],
        rotationY: 0,
        props: { potValue: 0.75 },
      },
      {
        id: 'srv1',
        type: 'servo',
        label: 'Servo Elevador (D9)',
        position: [0.09, 0, -0.02],
        rotationY: 0,
      },
    ],
    wires: [
      { id: 'we1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'pot1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'we2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'pot1', toPinId: 'GND', color: '#111827' },
      { id: 'we3', fromComponentId: 'pot1', fromPinId: 'WIPER', toComponentId: 'uno', toPinId: 'A0', color: '#22c55e' },
      { id: 'we4', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'srv1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'we5', fromComponentId: 'uno', fromPinId: 'GND_TOP', toComponentId: 'srv1', toPinId: 'GND', color: '#111827' },
      { id: 'we6', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'srv1', toPinId: 'SIG', color: '#eab308' },
    ],
  },
  {
    id: 'uno-interactive-arena',
    name: 'Robô 3D: Arena Interativa (Botão de Chão, Cancela e Esteira)',
    description: 'Rover 4WD em arena com botão físico de chão ligado a uma cancela com dobradiça, esteira transportadora e caixas de massas diferentes.',
    viewMode: 'obstacles',
    arenaConfig: {
      ...createDefaultArenaConfig(),
      obstacles: createDefaultArenaConfig().obstacles.filter((o) => o.id.startsWith('wall-') || o.id === 'obs-3'),
      gates: [
        {
          id: 'gate-main',
          pivot: [-0.32, 0, 1.05],
          width: 0.64,
          height: 0.22,
          thickness: 0.03,
          rotationY: 0,
          openAngleRad: Math.PI / 2,
          springReturn: true,
          color: '#eab308',
        },
      ],
      plates: [
        {
          id: 'plate-main',
          position: [0, 0.55],
          halfExtents: [0.22, 0.2],
          linkedGateId: 'gate-main',
          color: '#f97316',
        },
      ],
      conveyors: [
        {
          id: 'conv-1',
          center: [0.85, 0.45],
          halfExtents: [0.24, 0.65],
          velocity: [0, 0.5],
          color: '#1e293b',
        },
      ],
      grabbables: [
        { id: 'crate-conv', shape: 'cube', position: [0.85, 0.06, 0.0], radius: 0.045, mass: 0.12, friction: 1.1, color: '#22c55e' },
        { id: 'crate-heavy', shape: 'cube', position: [-0.45, 0.06, 0.55], radius: 0.05, mass: 0.35, friction: 1.5, color: '#b45309' },
      ],
    },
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
      {
        id: 'chassis',
        type: 'robot_chassis',
        label: 'Chassi 4WD + L298N',
        position: [0.06, 0, 0.02],
        rotationY: 0,
        props: { chassisDrive: '4wd' },
      },
      { id: 'sonar', type: 'hcsr04', label: 'HC-SR04', position: [0.06, 0, -0.06], rotationY: 0 },
    ],
    wires: [
      { id: 'wi_1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'chassis', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wi_2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'chassis', toPinId: 'GND', color: '#111827' },
      { id: 'wi_3', fromComponentId: 'uno', fromPinId: 'D2', toComponentId: 'chassis', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'wi_4', fromComponentId: 'uno', fromPinId: 'D4', toComponentId: 'chassis', toPinId: 'IN2', color: '#3b82f6' },
      { id: 'wi_5', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'chassis', toPinId: 'ENA', color: '#eab308' },
      { id: 'wi_6', fromComponentId: 'uno', fromPinId: 'D7', toComponentId: 'chassis', toPinId: 'IN3', color: '#22c55e' },
      { id: 'wi_7', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'chassis', toPinId: 'IN4', color: '#22c55e' },
      { id: 'wi_8', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'chassis', toPinId: 'ENB', color: '#eab308' },
      { id: 'wi_s1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'sonar', toPinId: 'VCC', color: '#ef4444' },
      { id: 'wi_s2', fromComponentId: 'uno', fromPinId: 'GND_TOP', toComponentId: 'sonar', toPinId: 'GND', color: '#111827' },
      { id: 'wi_s3', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'sonar', toPinId: 'TRIG', color: '#06b6d4' },
      { id: 'wi_s4', fromComponentId: 'uno', fromPinId: 'D10', toComponentId: 'sonar', toPinId: 'ECHO', color: '#a855f7' },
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

/**
 * Advanced multi-board ecosystem projects:
 * integrate Arduino + ESP32 + Raspberry Pi Python, SPI/UART/I2C buses, 3-DOF arm, and LiPo+7805 power.
 */
export const ADVANCED_PROJECTS: SimProject[] = [
  {
    id: 'multi-iot-gateway',
    name: 'Gateway IoT Multi-Placa (RPi Python + ESP32 + Nano)',
    description:
      'Raspberry Pi SBC (Python multi-arquivo) trocando dados UART com ESP32 + Display LCD 16×2 I2C e nó Arduino Nano na bancada.',
    viewMode: 'workbench',
    components: [
      {
        id: 'rpi',
        type: 'rpi_sbc',
        label: 'Raspberry Pi SBC',
        position: [-0.14, 0, -0.05],
        rotationY: 0,
        props: {
          firmwarePresetId: RPI_PYTHON_PRESETS.mqttUartGateway.id,
          code: `import paho.mqtt.client as mqtt
import serial
import time
from helpers import format_msg

ser = serial.Serial("/dev/ttyS0", 9600)
client = mqtt.Client()
client.connect("localhost", 1883)
client.publish("dycth/gateway/boot", format_msg("RPI", "ONLINE"))
print(format_msg("RPI", "Gateway pronto"))

seq = 0
while True:
    seq += 1
    msg = format_msg("PING", seq)
    ser.write(msg + "\\n")
    client.publish("dycth/gateway/tx", msg)
    time.sleep(0.5)
`,
          files: {
            'helpers.py': `# Módulo auxiliar do Gateway IoT\ndef format_msg(tag, value):\n    return f"[{tag}] {value}"\n`,
          },
          hexOrBin: 'python',
          binaryFormat: 'py',
        },
      },
      {
        id: 'esp',
        type: 'esp32_devkit',
        label: 'ESP32 Nó IoT',
        position: [0.04, 0, -0.08],
        rotationY: 0,
        props: {
          firmwarePresetId: ESP32_PRESETS.blink.id,
          code: ESP32_PRESETS.blink.code,
          files: {
            'config.h': '#pragma once\n#define NODE_ID "ESP32-GW"\n#define UART_BAUD 9600\n',
          },
          hexOrBin: ESP32_PRESETS.blink.wasmBase64,
          binaryFormat: 'wasm',
        },
      },
      {
        id: 'nano',
        type: 'arduino_nano',
        label: 'Arduino Nano',
        position: [0.05, 0, 0.08],
        rotationY: 0,
        props: {
          firmwarePresetId: 'uno-blink',
          code: getAvrPreset('uno-blink').inoSource,
          hexOrBin: getAvrPreset('uno-blink').hex,
          binaryFormat: 'hex',
        },
      },
      {
        id: 'lcd',
        type: 'lcd_16x2',
        label: 'LCD 16×2 (0x27)',
        position: [-0.12, 0, 0.09],
        rotationY: 0,
      },
      {
        id: 'r_nano',
        type: 'resistor',
        label: 'R 220Ω',
        position: [0.14, 0, 0.06],
        rotationY: 0,
        props: { resistanceOhm: 220 },
      },
      {
        id: 'led_nano',
        type: 'led',
        label: 'LED Nano',
        position: [0.18, 0, 0.06],
        rotationY: 0,
        props: { color: '#22c55e' },
      },
    ],
    wires: [
      // Inter-board 3.3V UART: RPi TXD(GPIO14) <-> ESP32 G16/G17
      { id: 'gw_u1', fromComponentId: 'rpi', fromPinId: 'GPIO14', toComponentId: 'esp', toPinId: 'G16', color: '#06b6d4', routeStyle: 'orthogonal' },
      { id: 'gw_u2', fromComponentId: 'esp', fromPinId: 'G17', toComponentId: 'rpi', toPinId: 'GPIO15', color: '#f97316', routeStyle: 'orthogonal' },
      { id: 'gw_g1', fromComponentId: 'rpi', fromPinId: 'GND', toComponentId: 'esp', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      // RPi I2C -> LCD 16x2
      { id: 'gw_l1', fromComponentId: 'rpi', fromPinId: '5V', toComponentId: 'lcd', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'gw_l2', fromComponentId: 'rpi', fromPinId: 'GND_R', toComponentId: 'lcd', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'gw_l3', fromComponentId: 'rpi', fromPinId: 'GPIO2', toComponentId: 'lcd', toPinId: 'SDA', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'gw_l4', fromComponentId: 'rpi', fromPinId: 'GPIO3', toComponentId: 'lcd', toPinId: 'SCL', color: '#eab308', routeStyle: 'orthogonal' },
      // Nano indicator LED
      { id: 'gw_n1', fromComponentId: 'nano', fromPinId: 'D13', toComponentId: 'r_nano', toPinId: 'P1', color: '#22c55e', routeStyle: 'curved' },
      { id: 'gw_n2', fromComponentId: 'r_nano', fromPinId: 'P2', toComponentId: 'led_nano', toPinId: 'A', color: '#22c55e', routeStyle: 'curved' },
      { id: 'gw_n3', fromComponentId: 'led_nano', fromPinId: 'K', toComponentId: 'nano', toPinId: 'GND', color: '#111827', routeStyle: 'curved' },
    ],
  },
  {
    id: 'multi-robotic-cell',
    name: 'Célula Robótica 3-DOF (Mega 2560 + Braço + NEMA 17 + LiPo)',
    description:
      'Arduino Mega 2560 controlando Braço 3-DOF e NEMA 17/A4988 alimentados por LiPo 7.4V + Regulador 7805, OLED I2C e Keypad 4×4.',
    viewMode: 'workbench',
    arenaConfig: createDefaultArenaConfig(),
    components: [
      {
        id: 'mega',
        type: 'arduino_mega',
        label: 'Arduino Mega 2560',
        position: [-0.14, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: 'uno-interactive',
          code: getAvrPreset('uno-interactive').inoSource,
          files: {
            'kinematics.h': '#pragma once\n// Limites das juntas 3-DOF (graus)\n#define BASE_MIN 10\n#define BASE_MAX 170\n',
          },
          hexOrBin: getAvrPreset('uno-interactive').hex,
          binaryFormat: 'hex',
        },
      },
      {
        id: 'lipo',
        type: 'battery_lipo',
        label: 'LiPo 7.4V 2S',
        position: [-0.15, 0, -0.10],
        rotationY: 0,
        props: { batteryVoltage: 7.4 },
      },
      {
        id: 'reg7805',
        type: 'regulator_7805',
        label: 'Regulador 7805',
        position: [-0.06, 0, -0.10],
        rotationY: 0,
      },
      {
        id: 'arm',
        type: 'robot_arm_3dof',
        label: 'Braço 3-DOF',
        position: [0.06, 0, -0.07],
        rotationY: 0,
      },
      {
        id: 'drv',
        type: 'a4988',
        label: 'Driver A4988',
        position: [0.06, 0, 0.06],
        rotationY: 0,
      },
      {
        id: 'nema',
        type: 'stepper_nema17',
        label: 'NEMA 17',
        position: [0.16, 0, 0.06],
        rotationY: 0,
      },
      {
        id: 'oled',
        type: 'oled_ssd1306',
        label: 'OLED Status',
        position: [-0.02, 0, 0.10],
        rotationY: 0,
      },
    ],
    wires: [
      // LiPo 7.4V -> 7805 IN & common GND
      { id: 'rc_p1', fromComponentId: 'lipo', fromPinId: 'VCC', toComponentId: 'reg7805', toPinId: 'IN', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rc_p2', fromComponentId: 'lipo', fromPinId: 'GND', toComponentId: 'reg7805', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'rc_p3', fromComponentId: 'reg7805', fromPinId: 'GND', toComponentId: 'mega', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      // 7805 5V -> 3-DOF Arm + Mega PWM signals
      { id: 'rc_a1', fromComponentId: 'reg7805', fromPinId: 'OUT', toComponentId: 'arm', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rc_a2', fromComponentId: 'reg7805', fromPinId: 'GND', toComponentId: 'arm', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'rc_a3', fromComponentId: 'mega', fromPinId: 'D9', toComponentId: 'arm', toPinId: 'BASE', color: '#eab308', routeStyle: 'curved' },
      { id: 'rc_a4', fromComponentId: 'mega', fromPinId: 'D10', toComponentId: 'arm', toPinId: 'SHOULDER', color: '#22c55e', routeStyle: 'curved' },
      { id: 'rc_a5', fromComponentId: 'mega', fromPinId: 'D11', toComponentId: 'arm', toPinId: 'ELBOW', color: '#3b82f6', routeStyle: 'curved' },
      { id: 'rc_a6', fromComponentId: 'mega', fromPinId: 'D12', toComponentId: 'arm', toPinId: 'GRIP', color: '#a855f7', routeStyle: 'curved' },
      // A4988 + NEMA 17 (VMOT from LiPo 7.4V, VDD from 7805 5V)
      { id: 'rc_s1', fromComponentId: 'lipo', fromPinId: 'VCC', toComponentId: 'drv', toPinId: 'VMOT', color: '#f97316', routeStyle: 'orthogonal' },
      { id: 'rc_s2', fromComponentId: 'reg7805', fromPinId: 'OUT', toComponentId: 'drv', toPinId: 'VDD', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rc_s3', fromComponentId: 'reg7805', fromPinId: 'GND', toComponentId: 'drv', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'rc_s4', fromComponentId: 'mega', fromPinId: 'D22', toComponentId: 'drv', toPinId: 'STEP', color: '#06b6d4', routeStyle: 'orthogonal' },
      { id: 'rc_s5', fromComponentId: 'mega', fromPinId: 'D23', toComponentId: 'drv', toPinId: 'DIR', color: '#a855f7', routeStyle: 'orthogonal' },
      { id: 'rc_m1', fromComponentId: 'drv', fromPinId: '1A', toComponentId: 'nema', toPinId: 'A+', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rc_m2', fromComponentId: 'drv', fromPinId: '1B', toComponentId: 'nema', toPinId: 'A-', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'rc_m3', fromComponentId: 'drv', fromPinId: '2A', toComponentId: 'nema', toPinId: 'B+', color: '#22c55e', routeStyle: 'orthogonal' },
      { id: 'rc_m4', fromComponentId: 'drv', fromPinId: '2B', toComponentId: 'nema', toPinId: 'B-', color: '#eab308', routeStyle: 'orthogonal' },
      // OLED I2C on Mega D20/D21
      { id: 'rc_o1', fromComponentId: 'mega', fromPinId: '5V', toComponentId: 'oled', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rc_o2', fromComponentId: 'mega', fromPinId: 'GND', toComponentId: 'oled', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'rc_o3', fromComponentId: 'mega', fromPinId: 'D20', toComponentId: 'oled', toPinId: 'SDA', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'rc_o4', fromComponentId: 'mega', fromPinId: 'D21', toComponentId: 'oled', toPinId: 'SCL', color: '#eab308', routeStyle: 'orthogonal' },
    ],
  },
  {
    id: 'multi-rf-datalogger',
    name: 'Rede RF 2.4GHz + MicroSD (RPi Python + Pico W + 2× nRF24)',
    description:
      'Raspberry Pi SBC transmitindo pacotes via nRF24L01 (SPI) e gravando em MicroSD enquanto o Raspberry Pi Pico W recebe no mesmo canal RF.',
    viewMode: 'workbench',
    components: [
      {
        id: 'rpi',
        type: 'rpi_sbc',
        label: 'Raspberry Pi TX',
        position: [-0.14, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: RPI_PYTHON_PRESETS.spiRadio.id,
          code: RPI_PYTHON_PRESETS.spiRadio.code,
          hexOrBin: RPI_PYTHON_PRESETS.spiRadio.code,
          binaryFormat: 'py',
        },
      },
      {
        id: 'rf_tx',
        type: 'nrf24_radio',
        label: 'nRF24 TX',
        position: [-0.03, 0, -0.06],
        rotationY: 0,
      },
      {
        id: 'sd',
        type: 'microsd_module',
        label: 'MicroSD Log',
        position: [-0.03, 0, 0.08],
        rotationY: 0,
      },
      {
        id: 'picow',
        type: 'rpi_pico_w',
        label: 'Pico W RX',
        position: [0.13, 0, 0.02],
        rotationY: 0,
        props: {
          firmwarePresetId: RP2040_PRESETS.blink.id,
          code: RP2040_PRESETS.blink.code,
          hexOrBin: RP2040_PRESETS.blink.binBase64,
          binaryFormat: 'bin',
        },
      },
      {
        id: 'rf_rx',
        type: 'nrf24_radio',
        label: 'nRF24 RX',
        position: [0.13, 0, -0.08],
        rotationY: 0,
      },
    ],
    wires: [
      // RPi SPI0 -> nRF24 TX (CS=GPIO8)
      { id: 'rf_1', fromComponentId: 'rpi', fromPinId: '3V3', toComponentId: 'rf_tx', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'rf_2', fromComponentId: 'rpi', fromPinId: 'GND', toComponentId: 'rf_tx', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'rf_3', fromComponentId: 'rpi', fromPinId: 'GPIO10', toComponentId: 'rf_tx', toPinId: 'MOSI', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'rf_4', fromComponentId: 'rpi', fromPinId: 'GPIO9', toComponentId: 'rf_tx', toPinId: 'MISO', color: '#22c55e', routeStyle: 'orthogonal' },
      { id: 'rf_5', fromComponentId: 'rpi', fromPinId: 'GPIO11', toComponentId: 'rf_tx', toPinId: 'SCK', color: '#eab308', routeStyle: 'orthogonal' },
      { id: 'rf_6', fromComponentId: 'rpi', fromPinId: 'GPIO8', toComponentId: 'rf_tx', toPinId: 'CSN', color: '#a855f7', routeStyle: 'orthogonal' },
      // RPi SPI0 -> MicroSD (CS=GPIO7)
      { id: 'sd_1', fromComponentId: 'rpi', fromPinId: '3V3', toComponentId: 'sd', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'sd_2', fromComponentId: 'rpi', fromPinId: 'GND_R', toComponentId: 'sd', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'sd_3', fromComponentId: 'rpi', fromPinId: 'GPIO10', toComponentId: 'sd', toPinId: 'MOSI', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'sd_4', fromComponentId: 'rpi', fromPinId: 'GPIO9', toComponentId: 'sd', toPinId: 'MISO', color: '#22c55e', routeStyle: 'orthogonal' },
      { id: 'sd_5', fromComponentId: 'rpi', fromPinId: 'GPIO11', toComponentId: 'sd', toPinId: 'SCK', color: '#eab308', routeStyle: 'orthogonal' },
      { id: 'sd_6', fromComponentId: 'rpi', fromPinId: 'GPIO7', toComponentId: 'sd', toPinId: 'CS', color: '#06b6d4', routeStyle: 'orthogonal' },
      // Pico W SPI0 -> nRF24 RX (CS=GP17)
      { id: 'pw_1', fromComponentId: 'picow', fromPinId: '3V3', toComponentId: 'rf_rx', toPinId: 'VCC', color: '#ef4444', routeStyle: 'orthogonal' },
      { id: 'pw_2', fromComponentId: 'picow', fromPinId: 'GND', toComponentId: 'rf_rx', toPinId: 'GND', color: '#111827', routeStyle: 'orthogonal' },
      { id: 'pw_3', fromComponentId: 'picow', fromPinId: 'GP19', toComponentId: 'rf_rx', toPinId: 'MOSI', color: '#3b82f6', routeStyle: 'orthogonal' },
      { id: 'pw_4', fromComponentId: 'picow', fromPinId: 'GP16', toComponentId: 'rf_rx', toPinId: 'MISO', color: '#22c55e', routeStyle: 'orthogonal' },
      { id: 'pw_5', fromComponentId: 'picow', fromPinId: 'GP18', toComponentId: 'rf_rx', toPinId: 'SCK', color: '#eab308', routeStyle: 'orthogonal' },
      { id: 'pw_6', fromComponentId: 'picow', fromPinId: 'GP17', toComponentId: 'rf_rx', toPinId: 'CSN', color: '#a855f7', routeStyle: 'orthogonal' },
    ],
  },
  {
    id: 'offline-traffic-light',
    name: 'Semáforo Inteligente com Botão (Offline)',
    description: 'Edite o código .ino livremente e rode direto no navegador sem servidor! Clique no botão 3D para acionar a travessia de pedestres.',
    viewMode: 'workbench',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.095, 0, 0.02],
        rotationY: 0,
        props: {
          binaryFormat: 'interpreted',
          code: `// Semáforo Inteligente — Modo Offline (edite e clique "Rodar Offline")
const int LED_RED = 10;
const int LED_YEL = 9;
const int LED_GRN = 8;
const int BTN = 2;

void setup() {
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_YEL, OUTPUT);
  pinMode(LED_GRN, OUTPUT);
  pinMode(BTN, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("Semaforo pronto (Offline)!");
}

void loop() {
  digitalWrite(LED_GRN, HIGH);
  digitalWrite(LED_YEL, LOW);
  digitalWrite(LED_RED, LOW);
  delay(800);

  if (digitalRead(BTN) == LOW) {
    Serial.println("Pedestre pediu travessia!");
  }

  digitalWrite(LED_GRN, LOW);
  digitalWrite(LED_YEL, HIGH);
  delay(400);

  digitalWrite(LED_YEL, LOW);
  digitalWrite(LED_RED, HIGH);
  delay(800);
}`,
        },
      },
      { id: 'r_red', type: 'resistor', label: 'R 220Ω (Verm)', position: [0.02, 0.004, -0.04], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'r_yel', type: 'resistor', label: 'R 220Ω (Amar)', position: [0.02, 0.004, 0.0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'r_grn', type: 'resistor', label: 'R 220Ω (Verd)', position: [0.02, 0.004, 0.04], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led_red', type: 'led', label: 'LED Vermelho', position: [0.07, 0.004, -0.04], rotationY: 0, props: { color: '#ef4444' } },
      { id: 'led_yel', type: 'led', label: 'LED Amarelo', position: [0.07, 0.004, 0.0], rotationY: 0, props: { color: '#eab308' } },
      { id: 'led_grn', type: 'led', label: 'LED Verde', position: [0.07, 0.004, 0.04], rotationY: 0, props: { color: '#22c55e' } },
      { id: 'btn_ped', type: 'button', label: 'Botão Pedestre', position: [0.07, 0.004, 0.09], rotationY: 0, props: { pressed: false } },
    ],
    wires: [
      { id: 'tl_1', fromComponentId: 'uno', fromPinId: 'D10', toComponentId: 'r_red', toPinId: 'P1', color: '#ef4444' },
      { id: 'tl_2', fromComponentId: 'r_red', fromPinId: 'P2', toComponentId: 'led_red', toPinId: 'A', color: '#ef4444' },
      { id: 'tl_3', fromComponentId: 'led_red', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      { id: 'tl_4', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'r_yel', toPinId: 'P1', color: '#eab308' },
      { id: 'tl_5', fromComponentId: 'r_yel', fromPinId: 'P2', toComponentId: 'led_yel', toPinId: 'A', color: '#eab308' },
      { id: 'tl_6', fromComponentId: 'led_yel', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      { id: 'tl_7', fromComponentId: 'uno', fromPinId: 'D8', toComponentId: 'r_grn', toPinId: 'P1', color: '#22c55e' },
      { id: 'tl_8', fromComponentId: 'r_grn', fromPinId: 'P2', toComponentId: 'led_grn', toPinId: 'A', color: '#22c55e' },
      { id: 'tl_9', fromComponentId: 'led_grn', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
      { id: 'tl_10', fromComponentId: 'uno', fromPinId: 'D2', toComponentId: 'btn_ped', toPinId: 'A', color: '#38bdf8' },
      { id: 'tl_11', fromComponentId: 'btn_ped', fromPinId: 'B', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ],
  },
  {
    id: 'offline-ldr-pwm-lamp',
    name: 'Luminária Automática LDR + PWM (Offline)',
    description: 'Lê o sensor de luz LDR em A0, ajusta o brilho do LED por PWM em D9 e imprime os valores no Monitor Serial — 100% offline!',
    viewMode: 'workbench',
    components: [
      {
        id: 'uno',
        type: 'arduino_uno',
        label: 'Arduino Uno',
        position: [-0.085, 0, 0.02],
        rotationY: 0,
        props: {
          binaryFormat: 'interpreted',
          code: `// Luminária Automática — Modo Offline (edite e clique "Rodar Offline")
const int LDR_PIN = A0;
const int LED_PIN = 9;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Luminaria LDR iniciada!");
}

void loop() {
  int luz = analogRead(LDR_PIN);
  int brilho = constrain(map(luz, 0, 1023, 255, 0), 0, 255);
  analogWrite(LED_PIN, brilho);
  Serial.println("Luz:" + String(luz) + " Brilho:" + String(brilho));
  delay(250);
}`,
        },
      },
      { id: 'ldr1', type: 'ldr', label: 'Sensor LDR', position: [0.05, 0.004, -0.02], rotationY: 0, props: { lightLevel: 0.3 } },
      { id: 'r1', type: 'resistor', label: 'Resistor 220Ω', position: [0.03, 0.004, 0.04], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED Azul', position: [0.085, 0.004, 0.04], rotationY: 0, props: { color: '#38bdf8' } },
    ],
    wires: [
      { id: 'ld_1', fromComponentId: 'uno', fromPinId: '5V', toComponentId: 'ldr1', toPinId: 'VCC', color: '#ef4444' },
      { id: 'ld_2', fromComponentId: 'uno', fromPinId: 'GND', toComponentId: 'ldr1', toPinId: 'GND', color: '#111827' },
      { id: 'ld_3', fromComponentId: 'ldr1', fromPinId: 'AO', toComponentId: 'uno', toPinId: 'A0', color: '#f59e0b' },
      { id: 'ld_4', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'r1', toPinId: 'P1', color: '#38bdf8' },
      { id: 'ld_5', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#38bdf8' },
      { id: 'ld_6', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'uno', toPinId: 'GND', color: '#111827' },
    ],
  },
  {
    id: 'offline-esp32-sonar-alarm',
    name: 'ESP32: Radar Ultrassônico + Alarme (Offline)',
    description: 'Exemplo editável 100% offline no ESP32 usando pulseIn() do HC-SR04, buzzer e LED de alerta — mova a mão 3D para testar!',
    viewMode: 'workbench',
    components: [
      {
        id: 'esp',
        type: 'esp32_devkit',
        label: 'ESP32 DevKit',
        position: [-0.085, 0, 0.02],
        rotationY: 0,
        props: {
          binaryFormat: 'interpreted',
          code: `// Radar Ultrassônico ESP32 — Modo Offline (pulseIn suportado!)
const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
const int BUZZER_PIN = 25;
const int LED_PIN = 2;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32 Sonar Offline ativo!");
}

void loop() {
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long dur = pulseIn(ECHO_PIN, HIGH);
  float distCm = dur / 58.2;
  Serial.println("Dist_cm:" + String(distCm));

  if (distCm > 0 && distCm < 30) {
    digitalWrite(LED_PIN, HIGH);
    tone(BUZZER_PIN, 880, 150);
  } else {
    digitalWrite(LED_PIN, LOW);
    noTone(BUZZER_PIN);
  }
  delay(250);
}`,
        },
      },
      { id: 'sonar', type: 'hcsr04', label: 'HC-SR04', position: [0.06, 0.004, -0.05], rotationY: 0 },
      { id: 'buz', type: 'buzzer', label: 'Buzzer', position: [0.075, 0.004, 0.02], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'Resistor 220Ω', position: [0.025, 0.004, 0.06], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED Alerta', position: [0.08, 0.004, 0.06], rotationY: 0, props: { color: '#ef4444' } },
    ],
    wires: [
      { id: 'es_1', fromComponentId: 'esp', fromPinId: '5V', toComponentId: 'sonar', toPinId: 'VCC', color: '#ef4444' },
      { id: 'es_2', fromComponentId: 'esp', fromPinId: 'GND', toComponentId: 'sonar', toPinId: 'GND', color: '#111827' },
      { id: 'es_3', fromComponentId: 'esp', fromPinId: 'G5', toComponentId: 'sonar', toPinId: 'TRIG', color: '#3b82f6' },
      { id: 'es_4', fromComponentId: 'esp', fromPinId: 'G18', toComponentId: 'sonar', toPinId: 'ECHO', color: '#22c55e' },
      { id: 'es_5', fromComponentId: 'esp', fromPinId: 'G25', toComponentId: 'buz', toPinId: 'POS', color: '#a855f7' },
      { id: 'es_6', fromComponentId: 'buz', fromPinId: 'NEG', toComponentId: 'esp', toPinId: 'GND_R', color: '#111827' },
      { id: 'es_7', fromComponentId: 'esp', fromPinId: 'G2', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'es_8', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#ef4444' },
      { id: 'es_9', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'esp', toPinId: 'GND_R', color: '#111827' },
    ],
  },
];

export function loadSavedProjects(): Promise<SimProject[]> {
  return getDefaultProjectRepository().list();
}

export function saveProjectToStorage(project: SimProject): Promise<SimProject[]> {
  return getDefaultProjectRepository().save({ ...project, schemaVersion: CURRENT_SCHEMA_VERSION });
}

export function deleteSavedProject(id: string): Promise<SimProject[]> {
  return getDefaultProjectRepository().remove(id);
}

export function duplicateProject(project: SimProject, newId: string, newName?: string): SimProject {
  return {
    ...structuredClone(project),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: newId,
    name: newName ?? `${project.name} (${tr('Cópia', 'Copy')})`,
    description: project.description || tr('Cópia de projeto', 'Project copy'),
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
