import { z } from 'zod';
import { validateProject } from '../projects/projectSchema';
import type { SimProject } from '../projects/projectStore';
import type { DiagnosticInstrumentKind, SabotageFault } from '../sim/sabotage';
import { validateTutorialCheck } from './engine';
import type { StepCheck, TutorialValidationContext } from './types';

const diagnosticInstrumentSchema = z.enum(['multimeter', 'oscilloscope', 'logic_analyzer']);

const sabotageFaultSchema: z.ZodType<SabotageFault> = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('broken_wire'),
    wireId: z.string().min(1),
    hint: z.string().max(240).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('resistor_drift'),
    componentId: z.string().min(1),
    actualOhm: z.number().finite().positive().max(10_000_000),
    hint: z.string().max(240).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('shorted_pin'),
    componentId: z.string().min(1),
    pinId: z.string().min(1),
    mode: z.enum(['gnd', 'open']),
    hint: z.string().max(240).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('undervoltage'),
    componentId: z.string().min(1),
    actualVoltage: z.number().finite().min(0).max(24),
    hint: z.string().max(240).optional(),
  }),
]);

const stepCheckSchema: z.ZodType<StepCheck> = z.lazy(() =>
  z.union([
    z.object({ kind: z.literal('hasComponent'), type: z.string(), count: z.number().optional() }) as z.ZodType<StepCheck>,
    z.object({
      kind: z.literal('hasWire'),
      fromType: z.string(),
      fromPin: z.string(),
      toType: z.string(),
      toPin: z.string(),
    }) as z.ZodType<StepCheck>,
    z.object({ kind: z.literal('ledLit'), minBrightness: z.number().optional() }),
    z.object({ kind: z.literal('noFaults') }),
    z.object({ kind: z.literal('hasFault'), faultKind: z.string() }) as z.ZodType<StepCheck>,
    z.object({
      kind: z.literal('hasProp'),
      type: z.string(),
      prop: z.enum(['heatsink', 'fan']),
      value: z.boolean().optional(),
    }) as z.ZodType<StepCheck>,
    z.object({ kind: z.literal('serialContains'), substring: z.string() }),
    z.object({ kind: z.literal('servoMoved') }),
    z.object({ kind: z.literal('running') }),
    z.object({ kind: z.literal('usedInstrument'), instrument: diagnosticInstrumentSchema }) as z.ZodType<StepCheck>,
    z.object({ kind: z.literal('all'), checks: z.array(stepCheckSchema) }),
  ]),
);

const challengeFileSchema = z.object({
  schemaVersion: z.literal(1),
  title: z.string().min(1).max(120),
  statement: z.string().min(1).max(2000),
  lockedComponentIds: z.array(z.string()).optional(),
  sabotageFaults: z.array(sabotageFaultSchema).max(20).optional(),
  requiredInstruments: z.array(diagnosticInstrumentSchema).max(3).optional(),
  project: z.unknown(),
  criteria: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        check: stepCheckSchema,
      }),
    )
    .min(1)
    .max(20),
});

export interface ChallengeCriterion {
  id: string;
  label: string;
  check: StepCheck;
}

export interface ChallengeDefinition {
  schemaVersion: 1;
  title: string;
  statement: string;
  lockedComponentIds: string[];
  sabotageFaults?: SabotageFault[];
  requiredInstruments?: DiagnosticInstrumentKind[];
  project: SimProject;
  criteria: ChallengeCriterion[];
}

export interface ChallengeEvaluation {
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  instrumentsSatisfied: boolean;
  missingInstruments: DiagnosticInstrumentKind[];
  results: Array<{ id: string; label: string; passed: boolean }>;
}

export function validateChallengeFile(
  raw: unknown,
): { ok: true; challenge: ChallengeDefinition } | { ok: false; error: string } {
  const parsed = challengeFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Arquivo de desafio inválido: ${parsed.error.issues[0]?.message ?? 'formato incorreto'}`,
    };
  }
  const projRes = validateProject(parsed.data.project);
  if (!projRes.ok) {
    return { ok: false, error: `Projeto do desafio inválido: ${projRes.issues[0]?.message ?? 'formato incorreto'}` };
  }
  return {
    ok: true,
    challenge: {
      schemaVersion: 1,
      title: parsed.data.title,
      statement: parsed.data.statement,
      lockedComponentIds: parsed.data.lockedComponentIds ?? [],
      ...(parsed.data.sabotageFaults?.length ? { sabotageFaults: parsed.data.sabotageFaults } : {}),
      ...(parsed.data.requiredInstruments?.length ? { requiredInstruments: parsed.data.requiredInstruments } : {}),
      project: projRes.project,
      criteria: parsed.data.criteria,
    },
  };
}

export function evaluateChallenge(
  challenge: ChallengeDefinition,
  ctx: TutorialValidationContext,
): ChallengeEvaluation {
  const results = challenge.criteria.map((c) => ({
    id: c.id,
    label: c.label,
    passed: validateTutorialCheck(c.check, ctx),
  }));
  const required = challenge.requiredInstruments ?? [];
  const missingInstruments = required.filter((inst) => !ctx.instrumentUsage?.[inst]);
  const instrumentsSatisfied = missingInstruments.length === 0;
  const passedCount = results.filter((r) => r.passed).length;
  return {
    passedCount,
    totalCount: results.length,
    instrumentsSatisfied,
    missingInstruments,
    allPassed: passedCount === results.length && instrumentsSatisfied,
    results,
  };
}

export function buildChallengeReportJson(
  challenge: ChallengeDefinition,
  evaluation: ChallengeEvaluation,
): string {
  return JSON.stringify(
    {
      challengeTitle: challenge.title,
      exportedAt: new Date().toISOString(),
      passedCount: evaluation.passedCount,
      totalCount: evaluation.totalCount,
      instrumentsSatisfied: evaluation.instrumentsSatisfied,
      missingInstruments: evaluation.missingInstruments,
      sabotageFaultCount: challenge.sabotageFaults?.length ?? 0,
      allPassed: evaluation.allPassed,
      criteria: evaluation.results,
    },
    null,
    2,
  );
}
