import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o de transacción: permite escribir mutación + AuditLog atómicamente. */
type Db = Prisma.TransactionClient;

const templateSelect = {
  id: true,
  name: true,
  description: true,
  scope: true,
  layout: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class ReportTemplateRepository {
  async findAll(ownerId: string, cursor?: string, limit = 25) {
    const args = buildCursorArgs({ cursor, limit });
    const where = { deletedAt: null, ownerId };
    const [items, totalCount] = await Promise.all([
      prisma.reportTemplate.findMany({ ...args, where, select: templateSelect }),
      prisma.reportTemplate.count({ where }),
    ]);
    return buildPaginatedResult(items, limit, totalCount);
  }

  async findById(id: string) {
    return prisma.reportTemplate.findFirst({ where: { id, deletedAt: null }, select: templateSelect });
  }

  async create(data: { name: string; description?: string; scope: 'PROJECT' | 'PORTFOLIO'; layout: unknown; ownerId: string }, db: Db = prisma) {
    return db.reportTemplate.create({
      data: { name: data.name, description: data.description, scope: data.scope, layout: data.layout as Prisma.InputJsonValue, ownerId: data.ownerId },
      select: templateSelect,
    });
  }

  async update(id: string, data: { name?: string; description?: string; scope?: 'PROJECT' | 'PORTFOLIO'; layout?: unknown }, db: Db = prisma) {
    return db.reportTemplate.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        scope: data.scope,
        layout: data.layout === undefined ? undefined : (data.layout as Prisma.InputJsonValue),
      },
      select: templateSelect,
    });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.reportTemplate.update({ where: { id }, data: { deletedAt: new Date() }, select: { id: true } });
  }
}

export const reportTemplateRepository = new ReportTemplateRepository();
