import { z } from 'zod';
import { ObjectiveCategory } from '../../generated/prisma/client.js';

export const CreateObjectiveDto = z.object({
  projectId: z.string().uuid('projectId debe ser un UUID válido'),
  code: z.string().max(50).optional(),
  title: z.string().min(2, 'El título debe tener al menos 2 caracteres').max(255),
  description: z.string().max(2000).optional(),
  category: z.nativeEnum(ObjectiveCategory),
  // Tolerancia: score residual máximo aceptable (P×I, escala 1-25)
  toleranceThreshold: z.coerce.number().int().min(1).max(25).optional(),
  ownerUserId: z.string().uuid('ownerUserId debe ser un UUID válido').optional(),
  status: z.string().max(30).optional(),
});

export const UpdateObjectiveDto = z.object({
  code: z.string().max(50).optional(),
  title: z.string().min(2, 'El título debe tener al menos 2 caracteres').max(255).optional(),
  description: z.string().max(2000).optional(),
  category: z.nativeEnum(ObjectiveCategory).optional(),
  toleranceThreshold: z.coerce.number().int().min(1).max(25).nullable().optional(),
  ownerUserId: z.string().uuid('ownerUserId debe ser un UUID válido').nullable().optional(),
  status: z.string().max(30).optional(),
  expectedVersion: z.number({ error: 'expectedVersion es requerido: envía la versión del registro que cargaste' }).int('expectedVersion debe ser entero').min(0, 'expectedVersion inválido'),
});

export const ObjectiveQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(255).optional(),
  projectId: z.string().uuid().optional(),
  category: z.nativeEnum(ObjectiveCategory).optional(),
});

export type CreateObjectiveInput = z.infer<typeof CreateObjectiveDto>;
export type UpdateObjectiveInput = z.infer<typeof UpdateObjectiveDto>;
export type ObjectiveQueryInput = z.infer<typeof ObjectiveQueryDto>;
