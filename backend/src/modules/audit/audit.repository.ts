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

  async findAllForExport(filters: AuditLogFilters, maxRows: number) {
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

    return prisma.auditLog.findMany({
      where,
      select: auditLogSelect,
      orderBy: { createdAt: 'desc' },
      take: maxRows,
    });
  }

  /**
   * Iterador para streaming: yield batches de hasta `batchSize` rows.
   * Usa cursor pagination en lugar de OFFSET → consistente con large datasets.
   */
  async *streamExport(filters: AuditLogFilters, totalLimit: number, batchSize = 500) {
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

    let cursor: string | undefined;
    let yielded = 0;
    while (yielded < totalLimit) {
      const remaining = totalLimit - yielded;
      const take = Math.min(batchSize, remaining);
      const batch = await prisma.auditLog.findMany({
        where,
        select: auditLogSelect,
        orderBy: { createdAt: 'desc' },
        take,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (batch.length === 0) return;
      yield batch;
      yielded += batch.length;
      const last = batch[batch.length - 1];
      if (!last || batch.length < take) return;
      cursor = last.id;
    }
  }
}

export const auditLogRepository = new AuditLogRepository();
