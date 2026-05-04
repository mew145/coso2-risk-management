import { AuditAction } from '../../generated/prisma/client.js';
import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

export interface AuditLogFilters {
  entityType?: string;
  action?: AuditAction;
  userId?: string;
  dateFrom?: string;
  dateTo?: string;
}

const auditLogSelect = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  previousValues: true,
  newValues: true,
  ipAddress: true,
  metadata: true,
  createdAt: true,
  user: {
    select: { id: true, email: true, fullName: true },
  },
} as const;

export class AuditLogRepository {
  async findById(id: string) {
    return prisma.auditLog.findFirst({
      where: { id },
      select: auditLogSelect,
    });
  }

  async findAll(filters: AuditLogFilters, cursor?: string, limit = 25) {
    const where: Record<string, unknown> = {};

    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.action) where.action = filters.action;
    if (filters.userId) where.userId = filters.userId;

    if (filters.dateFrom || filters.dateTo) {
      const range: Record<string, Date> = {};
      if (filters.dateFrom) range.gte = new Date(filters.dateFrom);
      if (filters.dateTo) range.lte = new Date(filters.dateTo);
      where.createdAt = range;
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        select: auditLogSelect,
        ...cursorArgs,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }
}

export const auditLogRepository = new AuditLogRepository();
