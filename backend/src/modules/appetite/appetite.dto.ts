import { z } from 'zod';
import { ObjectiveCategory, AppetiteLevel } from '../../generated/prisma/client.js';

export const CreateAppetiteDto = z.object({
  clientId: z.string().uuid('clientId debe ser un UUID válido'),
  category: z.nativeEnum(ObjectiveCategory),
  level: z.nativeEnum(AppetiteLevel),
  // Umbral de exposición máxima tolerada (score P×I, escala 1-25)
  maxExposureScore: z.coerce.number().int().min(1).max(25),
  statement: z.string().max(2000).optional(),
});

export const UpdateAppetiteDto = z.object({
  category: z.nativeEnum(ObjectiveCategory).optional(),
  level: z.nativeEnum(AppetiteLevel).optional(),
  maxExposureScore: z.coerce.number().int().min(1).max(25).optional(),
  statement: z.string().max(2000).nullable().optional(),
  expectedVersion: z.number({ error: 'expectedVersion es requerido: envía la versión del registro que cargaste' }).int('expectedVersion debe ser entero').min(0, 'expectedVersion inválido'),
});

export const AppetiteQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  clientId: z.string().uuid().optional(),
  category: z.nativeEnum(ObjectiveCategory).optional(),
});

export type CreateAppetiteInput = z.infer<typeof CreateAppetiteDto>;
export type UpdateAppetiteInput = z.infer<typeof UpdateAppetiteDto>;
export type AppetiteQueryInput = z.infer<typeof AppetiteQueryDto>;
