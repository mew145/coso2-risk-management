import { z } from 'zod';

export const NotificationQueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  unreadOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

export type NotificationQueryInput = z.infer<typeof NotificationQueryDto>;
