import { z } from 'zod';

export const BackupQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type BackupQueryInput = z.infer<typeof BackupQueryDto>;
