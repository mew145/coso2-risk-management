import { z } from 'zod';

// ─── MF (Membership Function Config) ────────────────────────────────────────

const MF_TYPES = ['triangular', 'trapezoidal', 'gaussian', 'bell', 'singleton'] as const;
const LINGUISTIC = ['Deficiente', 'Aceptable', 'Satisfactorio'] as const;

/** Nº de parámetros por tipo de función de pertenencia (ver engine/mfs.ts). */
export const MF_PARAM_COUNT: Record<(typeof MF_TYPES)[number], number> = {
  triangular: 3,   // a ≤ b ≤ c
  trapezoidal: 4,  // a ≤ b ≤ c ≤ d
  gaussian: 2,     // centro, sigma > 0
  bell: 3,         // a (ancho) > 0, b (pendiente) > 0, c (centro)
  singleton: 1,    // valor
};

const isSorted = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1]! <= x);

/** Valida parámetros de una MF según su tipo; todos en el universo [0,1]. */
function refineMF(v: { type: (typeof MF_TYPES)[number]; parameters: number[] }, ctx: z.RefinementCtx) {
  const n = MF_PARAM_COUNT[v.type];
  if (v.parameters.length !== n) {
    ctx.addIssue({ code: 'custom', path: ['parameters'], message: `La función ${v.type} requiere ${n} parámetro(s)` });
    return;
  }
  if (v.parameters.some((p) => !Number.isFinite(p) || p < 0 || p > 1)) {
    ctx.addIssue({ code: 'custom', path: ['parameters'], message: 'Todos los parámetros deben estar en [0, 1]' });
    return;
  }
  if ((v.type === 'triangular' || v.type === 'trapezoidal') && !isSorted(v.parameters)) {
    ctx.addIssue({ code: 'custom', path: ['parameters'], message: `Los parámetros de la función ${v.type} deben cumplir ${v.type === 'triangular' ? 'a ≤ b ≤ c' : 'a ≤ b ≤ c ≤ d'}` });
  }
  if (v.type === 'gaussian' && v.parameters[1]! <= 0) {
    ctx.addIssue({ code: 'custom', path: ['parameters'], message: 'La gaussiana requiere sigma > 0' });
  }
  if (v.type === 'bell' && (v.parameters[0]! <= 0 || v.parameters[1]! <= 0)) {
    ctx.addIssue({ code: 'custom', path: ['parameters'], message: 'La campana requiere ancho > 0 y pendiente > 0' });
  }
}

export const UpsertMFDto = z.object({
  factorId: z.string().uuid(),
  name: z.enum(LINGUISTIC),
  type: z.enum(MF_TYPES),
  parameters: z.array(z.number()).min(1).max(4),
}).superRefine(refineMF);

export const UpsertOutputMFDto = z.object({
  componentId: z.string().uuid(),
  name: z.enum(LINGUISTIC),
  type: z.enum(MF_TYPES),
  parameters: z.array(z.number()).min(1).max(4),
}).superRefine(refineMF);

// ─── Fuzzy Rule ───────────────────────────────────────────────────────────────

/** Variables simbólicas de la base de conocimiento G/CE-018 (engine/knowledge-base/gce018.ts → VAR). */
export const SYMBOLIC_VARS = ['SELF', 'AMBIENTE_CONTROL', 'PCI', 'ALGUN_COMPONENTE', 'COMPONENTE'] as const;

// AND/OR deben tener al menos un hijo: un AND vacío dispara con μ = 1 (elemento neutro de la t-norma)
export const RuleNodeSchema: z.ZodType<unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('TERM'),
      // UUID de factor/componente o variable simbólica de la base de conocimiento G/CE-018
      factorId: z.union([z.string().uuid(), z.enum(SYMBOLIC_VARS)], { message: 'Cada término debe referenciar un factor o una variable' }),
      linguisticValue: z.enum(LINGUISTIC),
      hedge: z.enum(['very', 'somewhat', 'extremely', 'more_or_less', 'not']).optional(),
    }),
    z.object({ type: z.literal('AND'), children: z.array(RuleNodeSchema).min(1, 'Un grupo AND no puede estar vacío') }),
    z.object({ type: z.literal('OR'), children: z.array(RuleNodeSchema).min(1, 'Un grupo OR no puede estar vacío') }),
    z.object({ type: z.literal('NOT'), child: RuleNodeSchema }),
  ]),
);

const ConsequentSchema = z.object({ linguisticValue: z.enum(LINGUISTIC) });

export const CreateRuleDto = z.object({
  // null = regla genérica (aplica a todo componente) — obligatorio null para scope PCI
  componentId: z.string().uuid().nullable().default(null),
  scope: z.enum(['COMPONENTE', 'PCI']).default('COMPONENTE'),
  source: z.string().max(1000).optional(),
  antecedents: RuleNodeSchema,
  consequent: ConsequentSchema,
  weight: z.number().min(0).max(1).default(1),
}).superRefine((v, ctx) => {
  if (v.scope === 'PCI' && v.componentId !== null) {
    ctx.addIssue({ code: 'custom', path: ['componentId'], message: 'Las reglas de alcance PCI son globales (componentId debe ser null)' });
  }
});

export const UpdateRuleDto = z.object({
  antecedents: RuleNodeSchema.optional(),
  consequent: ConsequentSchema.optional(),
  weight: z.number().min(0).max(1).optional(),
  source: z.string().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
});

// ─── Engine Config ────────────────────────────────────────────────────────────
// aggregationOperator / enableMamdani: columnas legacy NO usadas por el motor v3 (se aceptan
// por compatibilidad, se ignoran). cgrBinaryThreshold solo aplica a plantillas ESCALA_0_5.

export const UpsertEngineConfigDto = z.object({
  componentId: z.string().uuid(),
  tNorm: z.enum(['min', 'product', 'lukasiewicz']).optional(),
  tConorm: z.enum(['max', 'bounded_sum', 'algebraic_sum']).optional(),
  defuzzMethod: z.enum(['centroid', 'mom', 'som', 'lom', 'bisector', 'weighted_avg']).optional(),
  cgrBinaryThreshold: z.number().int().min(1).max(5).optional(),
  /** @deprecated no usado por el motor v3 */
  aggregationOperator: z.enum(['owa', 'weighted_mean', 'min', 'max']).optional(),
});

// ─── Recommendation Rule ──────────────────────────────────────────────────────

const REC_SCOPES = ['component', 'factor', 'global'] as const;
const SEVERITIES = ['critical', 'warning', 'info'] as const;

export const CreateRecommendationRuleDto = z.object({
  name: z.string().min(1).max(200),
  scope: z.enum(REC_SCOPES),
  scopeId: z.string().uuid().nullable().optional(),
  antecedents: RuleNodeSchema,
  templateEs: z.string().min(1).max(1000),
  severity: z.enum(SEVERITIES),
  minMu: z.number().min(0).max(1).default(0.5),
  source: z.string().max(1000).nullable().optional(),
});

// Esquema de actualización EXPLÍCITO y sin defaults: con zod 4, `.partial()` conserva los
// `.default()` y un PUT parcial reescribiría minMu = 0.5 en cada llamada.
export const UpdateRecommendationRuleDto = z.object({
  name: z.string().min(1).max(200).optional(),
  scope: z.enum(REC_SCOPES).optional(),
  scopeId: z.string().uuid().nullable().optional(),
  antecedents: RuleNodeSchema.optional(),
  templateEs: z.string().min(1).max(1000).optional(),
  severity: z.enum(SEVERITIES).optional(),
  minMu: z.number().min(0).max(1).optional(),
  source: z.string().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export type UpsertMFInput = z.infer<typeof UpsertMFDto>;
export type UpsertOutputMFInput = z.infer<typeof UpsertOutputMFDto>;
export type CreateRuleInput = z.infer<typeof CreateRuleDto>;
export type UpdateRuleInput = z.infer<typeof UpdateRuleDto>;
export type UpsertEngineConfigInput = z.infer<typeof UpsertEngineConfigDto>;
export type CreateRecommendationRuleInput = z.infer<typeof CreateRecommendationRuleDto>;
export type UpdateRecommendationRuleInput = z.infer<typeof UpdateRecommendationRuleDto>;
