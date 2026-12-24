import { z } from 'zod';
import { COMPONENT_CATALOG, type ComponentType } from '../catalog/components';
import type { SimProject } from './projectStore';

z.config(z.locales.pt());

export const CURRENT_SCHEMA_VERSION = 2;

export const PROJECT_LIMITS = {
  fileBytes: 5 * 1024 * 1024,
  components: 500,
  wires: 2000,
  codeChars: 200_000,
  extraFiles: 32,
  extraFileChars: 100_000,
  binaryChars: 4 * 1024 * 1024,
  positionAbsM: 10,
} as const;

export interface Issue {
  path: string;
  message: string;
}

export type ProjectParseResult = { ok: true; project: SimProject } | { ok: false; issues: Issue[] };

const COMPONENT_TYPES = Object.keys(COMPONENT_CATALOG) as [ComponentType, ...ComponentType[]];
const id = z.string().min(1).max(64);
const coord = z.number().min(-PROJECT_LIMITS.positionAbsM).max(PROJECT_LIMITS.positionAbsM);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const vec2 = z.tuple([z.number(), z.number()]);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/, 'Cor deve estar no formato #rrggbb');
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/, 'Hash SHA-256 inválido');

const extraFilesSchema = z
  .record(z.string().min(1).max(64), z.string().max(PROJECT_LIMITS.extraFileChars))
  .refine((f) => Object.keys(f).length <= PROJECT_LIMITS.extraFiles, `Máximo de ${PROJECT_LIMITS.extraFiles} arquivos extras`);

const propsSchema = z.object({
  color: hexColor.optional(),
  resistanceOhm: z.number().positive().max(1e9).optional(),
  pressed: z.boolean().optional(),
  potValue: z.number().min(0).max(1).optional(),
  lightLevel: z.number().min(0).max(1).optional(),
  tiltX: z.number().min(-90).max(90).optional(),
  tiltZ: z.number().min(-90).max(90).optional(),
  payloadMassKg: z.number().min(0).max(50).optional(),
  chassisMassKg: z.number().min(0.1).max(20).optional(),
  wheelRadiusMm: z.number().min(15).max(120).optional(),
  motorGearRatio: z.number().min(10).max(200).optional(),
  jointLimitsDeg: z
    .tuple([z.number().min(-180).max(180), z.number().min(-180).max(180)])
    .refine(([min, max]) => min <= max, 'Limite mínimo da junta deve ser <= máximo')
    .optional(),
  chassisDrive: z.enum(['2wd', '4wd', 'tracked']).optional(),
  mountPointId: z.string().max(40).optional(),
  mountSlot: z.enum(['front', 'rear', 'left', 'right']).optional(),
  mountYawDeg: z.number().min(-180).max(180).optional(),
  mountOffsetMm: z.number().min(-90).max(90).optional(),
  mountOnChassis: z.boolean().optional(),
  batteryVoltage: z.union([z.literal(7.4), z.literal(11.1)]).optional(),
  temperatureC: z.number().min(-55).max(125).optional(),
  humidityPct: z.number().min(0).max(100).optional(),
  pressureHpa: z.number().min(300).max(1100).optional(),
  motionDetected: z.boolean().optional(),
  gasPpm: z.number().min(0).max(10000).optional(),
  soilMoisturePct: z.number().min(0).max(100).optional(),
  soilSensorMode: z.enum(['capacitive', 'resistive']).optional(),
  rfidTagPresent: z.boolean().optional(),
  rfidTagUid: z.string().max(32).optional(),
  weightGrams: z.number().min(0).max(50000).optional(),
  neopixelLayout: z.enum(['single', 'ring_8', 'ring_12', 'ring_16', 'strip_8', 'matrix_4x4']).optional(),
  joyX: z.number().min(-1).max(1).optional(),
  joyY: z.number().min(-1).max(1).optional(),
  encoderSteps: z.number().int().min(-100000).max(100000).optional(),
  dipBits: z.number().int().min(0).max(255).optional(),
  capacitanceUf: z.number().positive().max(100000).optional(),
  capacitorKind: z.enum(['ceramic', 'electrolytic']).optional(),
  pressedKey: z.string().max(8).nullable().optional(),
  heatsink: z.boolean().optional(),
  fan: z.boolean().optional(),
  firmwarePresetId: z.string().max(64).optional(),
  code: z.string().max(PROJECT_LIMITS.codeChars).optional(),
  files: extraFilesSchema.optional(),
  hexOrBin: z.string().max(PROJECT_LIMITS.binaryChars).optional(),
  binaryFormat: z.enum(['hex', 'uf2', 'bin', 'wasm', 'py', 'interpreted']).optional(),
  binaryHash: sha256Hex.optional(),
  sourceHash: sha256Hex.optional(),
});

const componentSchema = z.object({
  id,
  type: z.enum(COMPONENT_TYPES, {
    error: (iss) => `Tipo de componente desconhecido: "${String(iss.input)}"`,
  }),
  label: z.string().max(120),
  position: z.tuple([coord, coord, coord]),
  rotationY: z.number().min(-1000).max(1000),
  props: propsSchema.optional(),
});

const wireSchema = z.object({
  id,
  fromComponentId: id,
  fromPinId: id,
  toComponentId: id,
  toPinId: id,
  color: hexColor,
  routeStyle: z.enum(['curved', 'orthogonal']).optional(),
  routeLane: z.number().int().min(-8).max(8).optional(),
  label: z.string().max(48).optional(),
});

const note3DSchema = z.object({
  id,
  text: z.string().min(1).max(240),
  position: z.tuple([coord, coord, coord]),
  color: hexColor.optional(),
  anchorComponentId: id.optional(),
});

const arenaConfigSchema = z.object({
  obstacles: z.array(z.object({ id, position: vec3, halfExtents: vec3, color: hexColor })).max(200),
  terrains: z
    .array(
      z.object({
        id,
        kind: z.enum(['asphalt', 'grass', 'ice']),
        label: z.string().max(80),
        center: vec2,
        halfExtents: vec2,
        friction: z.number().min(0).max(10),
        rollingDragFactor: z.number().min(0).max(10),
        linearDamping: z.number().min(0).max(100),
        color: hexColor,
      }),
    )
    .max(50),
  ramps: z
    .array(
      z.object({
        id,
        position: vec3,
        halfExtents: vec3,
        rotationEuler: vec3,
        friction: z.number().min(0).max(10),
        color: hexColor,
      }),
    )
    .max(50),
  grabbables: z
    .array(
      z.object({
        id,
        shape: z.enum(['cube', 'sphere']),
        position: vec3,
        radius: z.number().positive().max(2),
        mass: z.number().positive().max(100),
        friction: z.number().min(0).max(10).optional(),
        color: hexColor,
      }),
    )
    .max(100),
  plates: z
    .array(
      z.object({
        id,
        position: vec2,
        halfExtents: vec2,
        linkedGateId: id.optional(),
        color: hexColor,
      }),
    )
    .max(32)
    .optional(),
  gates: z
    .array(
      z.object({
        id,
        pivot: vec3,
        width: z.number().positive().max(4),
        height: z.number().positive().max(2),
        thickness: z.number().positive().max(0.5).optional(),
        rotationY: z.number().min(-1000).max(1000).optional(),
        openAngleRad: z.number().min(-Math.PI).max(Math.PI).optional(),
        springReturn: z.boolean().optional(),
        color: hexColor,
      }),
    )
    .max(32)
    .optional(),
  conveyors: z
    .array(
      z.object({
        id,
        center: vec2,
        halfExtents: vec2,
        velocity: vec2,
        color: hexColor,
      }),
    )
    .max(32)
    .optional(),
  dockingStation: z
    .object({
      id,
      position: vec3,
      rotationY: z.number().min(-1000).max(1000),
      smoothApproach: z.boolean().optional(),
      smoothFriction: z.number().min(0).max(10).optional(),
    })
    .nullable()
    .optional(),
  realism: z
    .object({
      enabled: z.boolean(),
      hcsr04Noise: z.boolean().optional(),
      wheelSlip: z.boolean().optional(),
      motorMismatchPct: z.number().min(0).max(15).optional(),
      batterySag: z.boolean().optional(),
      seed: z.number().int().min(0).max(2_147_483_647).optional(),
    })
    .optional(),
  customLineTrack: z
    .object({
      points: z.array(vec2).max(500),
      lineWidthM: z.number().min(0.02).max(0.25).optional(),
      closed: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});

const robotAssemblySchema = z.object({
  id,
  name: z.string().min(1).max(120),
  origin: vec3,
  links: z
    .array(
      z.object({
        id,
        label: z.string().max(80),
        shape: z.enum(['box', 'cylinder', 'sphere']),
        halfExtents: z.tuple([z.number().positive().max(2), z.number().positive().max(2), z.number().positive().max(2)]),
        mass: z.number().positive().max(50),
        friction: z.number().min(0).max(10).optional(),
        color: hexColor,
        fixed: z.boolean().optional(),
      }),
    )
    .max(64),
  joints: z
    .array(
      z.object({
        id,
        label: z.string().max(80),
        kind: z.enum(['fixed', 'revolute', 'prismatic']),
        parentLinkId: id,
        childLinkId: id,
        parentAnchor: vec3,
        childAnchor: vec3,
        axis: vec3,
        limits: z.tuple([z.number(), z.number()]).optional(),
        actuatorKind: z.enum(['none', 'servo', 'stepper', 'motor_left', 'motor_right']).optional(),
        actuatorComponentId: id.optional(),
        maxSpeed: z.number().positive().max(100).optional(),
        gearRatio: z.number().min(1).max(300).optional(),
        travelM: z.number().positive().max(5).optional(),
        stiffness: z.number().min(0).max(2000).optional(),
        damping: z.number().min(0).max(500).optional(),
      }),
    )
    .max(64),
});

export const projectSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    id,
    name: z.string().min(1).max(120),
    description: z.string().max(2000),
    viewMode: z.enum(['workbench', 'obstacles', 'line-track']),
    components: z.array(componentSchema).max(PROJECT_LIMITS.components, `Máximo de ${PROJECT_LIMITS.components} componentes`),
    wires: z.array(wireSchema).max(PROJECT_LIMITS.wires, `Máximo de ${PROJECT_LIMITS.wires} fios`),
    notes: z.array(note3DSchema).max(100).optional(),
    arenaConfig: arenaConfigSchema.optional(),
    robotAssembly: robotAssemblySchema.nullable().optional(),
    ambientTempC: z.number().min(-40).max(80).optional(),
    workbenchRealism: z
      .object({
        enabled: z.boolean(),
        buttonBounceMs: z.number().min(0).max(40).optional(),
        adcNoiseMv: z.number().min(0).max(150).optional(),
        adcOffsetMv: z.number().min(-100).max(100).optional(),
        gyroDriftDegPerSec: z.number().min(0).max(2).optional(),
        seed: z.number().int().min(1).max(2_147_483_647).optional(),
      })
      .optional(),
  })
  .superRefine((proj, ctx) => {
    const byId = new Map<string, ComponentType>();
    proj.components.forEach((c, i) => {
      if (byId.has(c.id)) ctx.addIssue({ code: 'custom', path: ['components', i, 'id'], message: `ID de componente duplicado: "${c.id}"` });
      byId.set(c.id, c.type);
    });
    const wireIds = new Set<string>();
    proj.wires.forEach((w, i) => {
      if (wireIds.has(w.id)) ctx.addIssue({ code: 'custom', path: ['wires', i, 'id'], message: `ID de fio duplicado: "${w.id}"` });
      wireIds.add(w.id);
      for (const [compKey, pinKey] of [['fromComponentId', 'fromPinId'], ['toComponentId', 'toPinId']] as const) {
        const compId = w[compKey];
        const type = byId.get(compId);
        if (!type) {
          ctx.addIssue({ code: 'custom', path: ['wires', i, compKey], message: `Fio ${w.id} aponta para o componente inexistente "${compId}"` });
        } else if (!COMPONENT_CATALOG[type].pins.some((p) => p.id === w[pinKey])) {
          ctx.addIssue({ code: 'custom', path: ['wires', i, pinKey], message: `Fio ${w.id} aponta para o pino ${w[pinKey]} inexistente em ${compId}` });
        }
      }
    });
    const noteIds = new Set<string>();
    proj.notes?.forEach((n, i) => {
      if (noteIds.has(n.id)) ctx.addIssue({ code: 'custom', path: ['notes', i, 'id'], message: `ID de nota duplicado: "${n.id}"` });
      noteIds.add(n.id);
    });
  });

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Pure, lossless upgrade of a raw parsed project to the current schemaVersion. */
export function migrateProject(raw: unknown): unknown {
  if (!isObject(raw)) return raw;
  const version = raw.schemaVersion ?? 1;
  if (version === 1) return { ...raw, schemaVersion: 2 };
  return raw;
}

function describePath(path: PropertyKey[], raw: unknown): string {
  const [head, index, ...rest] = path;
  if ((head === 'components' || head === 'wires') && typeof index === 'number' && isObject(raw)) {
    const list = raw[head];
    const item = Array.isArray(list) ? list[index] : undefined;
    const itemId = isObject(item) && typeof item.id === 'string' ? item.id : `#${index + 1}`;
    const label = head === 'components' ? `Peça ${itemId}` : `Fio ${itemId}`;
    return rest.length ? `${label} › ${rest.join('.')}` : label;
  }
  return path.length ? path.join('.') : 'projeto';
}

export function validateProject(raw: unknown): ProjectParseResult {
  if (isObject(raw) && typeof raw.schemaVersion === 'number' && raw.schemaVersion > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      issues: [{ path: 'schemaVersion', message: `Arquivo criado por uma versão mais nova do DycTh (schema v${raw.schemaVersion}). Atualize o app.` }],
    };
  }
  const migrated = migrateProject(raw);
  const result = projectSchema.safeParse(migrated);
  if (result.success) return { ok: true, project: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((iss) => ({ path: describePath(iss.path, migrated), message: iss.message })),
  };
}

export function parseProjectFile(text: string, byteSize = new TextEncoder().encode(text).length): ProjectParseResult {
  if (byteSize > PROJECT_LIMITS.fileBytes) {
    const mb = (byteSize / 1024 / 1024).toFixed(1);
    return { ok: false, issues: [{ path: 'arquivo', message: `Arquivo de ${mb} MB excede o limite de ${PROJECT_LIMITS.fileBytes / 1024 / 1024} MB` }] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { ok: false, issues: [{ path: 'arquivo', message: `O arquivo não é um JSON válido (${detail})` }] };
  }
  return validateProject(raw);
}
