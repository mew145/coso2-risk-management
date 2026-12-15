import { z } from 'zod';
import { AuditAction } from '../../generated/prisma/client.js';

export const AuditLogQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  entityType: z.string().max(100).optional(),
  action: z.nativeEnum(AuditAction).optional(),
  userId: z.string().uuid().optional(),
  actorEmail: z.string().max(254).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export const AuditStatsQueryDto = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export const AuditEntityHistoryQueryDto = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const AuditLogExportQueryDto = z.object({
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
  entityType: z.string().max(100).optional(),
  action: z.nativeEnum(AuditAction).optional(),
  userId: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export type AuditLogQueryInput = z.infer<typeof AuditLogQueryDto>;
export type AuditLogExportQueryInput = z.infer<typeof AuditLogExportQueryDto>;
export type AuditStatsQueryInput = z.infer<typeof AuditStatsQueryDto>;
export type AuditEntityHistoryQueryInput = z.infer<typeof AuditEntityHistoryQueryDto>;
