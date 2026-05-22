import { z } from 'zod';

export const FileQueryDto = z.object({
  entityType: z.string().min(1),
  entityId: z.string().uuid('entityId debe ser un UUID válido'),
});

export type FileQueryInput = z.infer<typeof FileQueryDto>;
export type InstanceTransitionQueryInput = { limit?: string };
