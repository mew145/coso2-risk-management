import { z } from 'zod';

const RiskStatusEnum = z.enum(['ABIERTO', 'EN_MITIGACION', 'CERRADO']);
const MitigationStatusEnum = z.enum(['PENDIENTE', 'EN_CURSO', 'COMPLETADO', 'VENCIDO']);

export const CreateRiskDto = z.object({
  projectId: z.string().uuid('ID de proyecto inválido'),
  componentId: z.string().uuid('ID de componente inválido'),
  description: z.string().min(5, 'La descripción debe tener al menos 5 caracteres').max(2000),
  probability: z.coerce.number().int().min(1).max(5),
  impact: z.coerce.number().int().min(1).max(5),
  category: z.string().max(100).optional(),
  responsibleUserId: z.string().uuid().optional(),
  status: RiskStatusEnum.optional(),
});

export const UpdateRiskDto = z.object({
  description: z.string().min(5).max(2000).optional(),
  componentId: z.string().uuid().optional(),
  probability: z.coerce.number().int().min(1).max(5).optional(),
  impact: z.coerce.number().int().min(1).max(5).optional(),
  category: z.string().max(100).nullable().optional(),
  responsibleUserId: z.string().uuid().nullable().optional(),
  status: RiskStatusEnum.optional(),
  // Optimistic locking: cliente envía version del recurso que tenía al cargar.
  // Si no coincide con DB actual → 409. Si no se envía, skip check (compatibility).
  expectedVersion: z.coerce.number().int().min(0).optional(),
});

export const RiskQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  projectId: z.string().uuid().optional(),
  componentId: z.string().uuid().optional(),
  riskLevel: z.enum(['BAJO', 'MEDIO', 'ALTO', 'CRITICO']).optional(),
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
export type RiskQueryInput = z.infer<typeof RiskQueryDto>;
export type CreateMitigationPlanInput = z.infer<typeof CreateMitigationPlanDto>;
export type UpdateMitigationPlanInput = z.infer<typeof UpdateMitigationPlanDto>;
