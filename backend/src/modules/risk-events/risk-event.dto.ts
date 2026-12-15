import { z } from 'zod';
import { EventType } from '../../generated/prisma/client.js';

export const CreateRiskEventDto = z.object({
  projectId: z.string().uuid('projectId debe ser un UUID válido'),
  objectiveId: z.string().uuid('objectiveId debe ser un UUID válido').optional(),
  componentId: z.string().uuid('componentId debe ser un UUID válido').optional(),
  title: z.string().min(2, 'El título debe tener al menos 2 caracteres').max(255),
  description: z.string().max(2000).optional(),
  type: z.nativeEnum(EventType),
  source: z.string().max(255).optional(),
  status: z.string().max(30).optional(),
});

export const UpdateRiskEventDto = z.object({
  objectiveId: z.string().uuid('objectiveId debe ser un UUID válido').nullable().optional(),
  componentId: z.string().uuid('componentId debe ser un UUID válido').nullable().optional(),
  title: z.string().min(2, 'El título debe tener al menos 2 caracteres').max(255).optional(),
  description: z.string().max(2000).nullable().optional(),
  type: z.nativeEnum(EventType).optional(),
  source: z.string().max(255).nullable().optional(),
  status: z.string().max(30).optional(),
  expectedVersion: z.number({ error: 'expectedVersion es requerido: envía la versión del registro que cargaste' }).int('expectedVersion debe ser entero').min(0, 'expectedVersion inválido'),
});

export const RiskEventQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  projectId: z.string().uuid().optional(),
  objectiveId: z.string().uuid().optional(),
  type: z.nativeEnum(EventType).optional(),
});

export type CreateRiskEventInput = z.infer<typeof CreateRiskEventDto>;
export type UpdateRiskEventInput = z.infer<typeof UpdateRiskEventDto>;
export type RiskEventQueryInput = z.infer<typeof RiskEventQueryDto>;
