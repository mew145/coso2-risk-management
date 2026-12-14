import { z } from 'zod';

const RiskStatusEnum = z.enum(['ABIERTO', 'EN_MITIGACION', 'CERRADO']);
const MitigationStatusEnum = z.enum(['PENDIENTE', 'EN_CURSO', 'COMPLETADO', 'VENCIDO']);
const RiskNatureEnum = z.enum(['INHERENTE', 'FRAUDE', 'CONTROL']);
// COSO ERM comp 5 · Respuesta al riesgo
const RiskResponseStrategyEnum = z.enum(['EVITAR', 'ACEPTAR', 'REDUCIR', 'COMPARTIR']);

export const CreateRiskDto = z.object({
  projectId: z.string().uuid('ID de proyecto inválido'),
  componentId: z.string().uuid('ID de componente inválido'),
  description: z.string().min(5, 'La descripción debe tener al menos 5 caracteres').max(2000),
  probability: z.coerce.number().int().min(1).max(5),
  impact: z.coerce.number().int().min(1).max(5),
  nature: RiskNatureEnum.optional(),
  category: z.string().max(100).optional(),
  responsibleUserId: z.string().uuid().optional(),
  status: RiskStatusEnum.optional(),
  // Ciclo COSO — al crear desde una deficiencia significativa
  origin: z.enum(['MANUAL', 'DERIVADO_DEFICIENCIA']).optional(),
  sourceDeficiencyId: z.string().uuid().optional(),
});

export const UpdateRiskDto = z.object({
  description: z.string().min(5).max(2000).optional(),
  componentId: z.string().uuid().optional(),
  probability: z.coerce.number().int().min(1).max(5).optional(),
  impact: z.coerce.number().int().min(1).max(5).optional(),
  nature: RiskNatureEnum.optional(),
  category: z.string().max(100).nullable().optional(),
  responsibleUserId: z.string().uuid().nullable().optional(),
  status: RiskStatusEnum.optional(),
  // COSO ERM comp 4/5 — residual + respuesta + vínculos (aditivo, no toca P×I inherente)
  residualProbability: z.coerce.number().int().min(1).max(5).nullable().optional(),
  residualImpact: z.coerce.number().int().min(1).max(5).nullable().optional(),
  responseStrategy: RiskResponseStrategyEnum.nullable().optional(),
  objectiveId: z.string().uuid().nullable().optional(),
  riskEventId: z.string().uuid().nullable().optional(),
  // Optimistic locking OBLIGATORIO: cliente envía la version que tenía al cargar.
  // El UPDATE es condicional (WHERE version = expectedVersion) → mismatch = 409.
  expectedVersion: z.number({ error: 'expectedVersion es requerido: envía la versión del registro que cargaste' }).int('expectedVersion debe ser entero').min(0, 'expectedVersion inválido'),
});

// COSO ERM — actualizar línea base inherente a demanda (inmutable salvo esta acción)
export const RebaselineInherentDto = z.object({
  expectedVersion: z.number({ error: 'expectedVersion es requerido: envía la versión del registro que cargaste' }).int('expectedVersion debe ser entero').min(0, 'expectedVersion inválido'),
});

export const RiskQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  projectId: z.string().uuid().optional(),
  componentId: z.string().uuid().optional(),
  riskLevel: z.enum(['BAJO', 'MEDIO', 'ALTO', 'CRITICO']).optional(),
  nature: RiskNatureEnum.optional(),
  status: RiskStatusEnum.optional(),
});

export const CreateMitigationPlanDto = z.object({
  proposedActions: z.string().min(5, 'Las acciones propuestas son requeridas').max(2000),
  responsibleUserId: z.string().uuid().optional(),
  deadline: z.coerce.date().optional(),
  expectedResidualRisk: z.string().max(500).optional(),
  followUpStatus: MitigationStatusEnum.optional(),
});

export const UpdateMitigationPlanDto = z.object({
  proposedActions: z.string().min(5).max(2000).optional(),
  responsibleUserId: z.string().uuid().nullable().optional(),
  deadline: z.coerce.date().nullable().optional(),
  expectedResidualRisk: z.string().max(500).nullable().optional(),
  followUpStatus: MitigationStatusEnum.optional(),
});

export type CreateRiskInput = z.infer<typeof CreateRiskDto>;
export type UpdateRiskInput = z.infer<typeof UpdateRiskDto>;
export type RebaselineInherentInput = z.infer<typeof RebaselineInherentDto>;
export type RiskQueryInput = z.infer<typeof RiskQueryDto>;
export type CreateMitigationPlanInput = z.infer<typeof CreateMitigationPlanDto>;
export type UpdateMitigationPlanInput = z.infer<typeof UpdateMitigationPlanDto>;
