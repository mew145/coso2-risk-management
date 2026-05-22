import { z } from 'zod';

// ─── MF (Membership Function Config) ────────────────────────────────────────

const MF_TYPES = ['triangular', 'trapezoidal', 'gaussian', 'bell', 'singleton'] as const;

export const UpsertMFDto = z.object({
  factorId: z.string().uuid(),
  name: z.enum(['Deficiente', 'Aceptable', 'Satisfactorio']),
  type: z.enum(MF_TYPES),
  parameters: z.array(z.number()).min(2).max(4),
});

export const UpsertOutputMFDto = z.object({
  componentId: z.string().uuid(),
  name: z.enum(['Deficiente', 'Aceptable', 'Satisfactorio']),
  type: z.enum(MF_TYPES),
  parameters: z.array(z.number()).min(2).max(4),
});

// ─── Fuzzy Rule ───────────────────────────────────────────────────────────────

const RuleNodeSchema: z.ZodType<unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('TERM'),
      factorId: z.string().uuid(),
      linguisticValue: z.enum(['Deficiente', 'Aceptable', 'Satisfactorio']),
      hedge: z.enum(['very', 'somewhat', 'extremely', 'more_or_less', 'not']).optional(),
    }),
    z.object({ type: z.literal('AND'), children: z.array(RuleNodeSchema) }),
    z.object({ type: z.literal('OR'), children: z.array(RuleNodeSchema) }),
    z.object({ type: z.literal('NOT'), child: RuleNodeSchema }),
  ]),
);

export const CreateRuleDto = z.object({
  componentId: z.string().uuid(),
  antecedents: RuleNodeSchema,
  consequent: z.object({ linguisticValue: z.enum(['Deficiente', 'Aceptable', 'Satisfactorio']) }),
  weight: z.number().min(0).max(1).default(1),
});

export const UpdateRuleDto = z.object({
  antecedents: RuleNodeSchema.optional(),
  consequent: z.object({ linguisticValue: z.enum(['Deficiente', 'Aceptable', 'Satisfactorio']) }).optional(),
  weight: z.number().min(0).max(1).optional(),
  isActive: z.boolean().optional(),
});

// ─── Engine Config ────────────────────────────────────────────────────────────

export const UpsertEngineConfigDto = z.object({
  componentId: z.string().uuid(),
  tNorm: z.enum(['min', 'product', 'lukasiewicz']).optional(),
  tConorm: z.enum(['max', 'bounded_sum', 'algebraic_sum']).optional(),
  defuzzMethod: z.enum(['centroid', 'mom', 'som', 'lom', 'bisector', 'weighted_avg']).optional(),
  aggregationOperator: z.enum(['owa', 'weighted_mean', 'min', 'max']).optional(),
});

// ─── Recommendation Rule ──────────────────────────────────────────────────────

export const CreateRecommendationRuleDto = z.object({
  name: z.string().min(1).max(200),
  scope: z.enum(['component', 'factor', 'global']),
  scopeId: z.string().uuid().optional(),
  antecedents: RuleNodeSchema,
  templateEs: z.string().min(1).max(1000),
  severity: z.enum(['critical', 'warning', 'info']),
  minMu: z.number().min(0).max(1).default(0.5),
});

export const UpdateRecommendationRuleDto = CreateRecommendationRuleDto.partial().extend({
  isActive: z.boolean().optional(),
});

export type UpsertMFInput = z.infer<typeof UpsertMFDto>;
export type UpsertOutputMFInput = z.infer<typeof UpsertOutputMFDto>;
export type CreateRuleInput = z.infer<typeof CreateRuleDto>;
export type UpdateRuleInput = z.infer<typeof UpdateRuleDto>;
export type UpsertEngineConfigInput = z.infer<typeof UpsertEngineConfigDto>;
export type CreateRecommendationRuleInput = z.infer<typeof CreateRecommendationRuleDto>;
export type UpdateRecommendationRuleInput = z.infer<typeof UpdateRecommendationRuleDto>;
