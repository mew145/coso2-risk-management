import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { EventType } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export interface RiskEventFilters {
  search?: string;
  projectId?: string;
  /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
  projectIds?: string[] | null;
  objectiveId?: string;
  type?: EventType;
}

export const riskEventSelect = {
  id: true,
  projectId: true,
  objectiveId: true,
  componentId: true,
  title: true,
  description: true,
  type: true,
  source: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class RiskEventRepository {
  async findById(id: string) {
    return prisma.riskEvent.findFirst({
      where: { id, deletedAt: null },
      select: riskEventSelect,
    });
  }

  async findAll(filters: RiskEventFilters, cursor?: string, limit = 25) {
    const where: Prisma.RiskEventWhereInput = { deletedAt: null };

    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { source: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.projectIds) where.projectId = { in: filters.projectIds };
    if (filters.projectId) {
      where.projectId =
        filters.projectIds && !filters.projectIds.includes(filters.projectId)
          ? { in: [] }
          : filters.projectId;
    }
    if (filters.objectiveId) where.objectiveId = filters.objectiveId;
    if (filters.type) where.type = filters.type;

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.riskEvent.findMany({ where, select: riskEventSelect, ...cursorArgs }),
      prisma.riskEvent.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    projectId: string;
    objectiveId?: string | null;
    componentId?: string | null;
    title: string;
    description?: string | null;
    type: EventType;
    source?: string | null;
    status?: string;
  }, db: Db = prisma) {
    return db.riskEvent.create({ data, select: riskEventSelect });
  }

  async update(
    id: string,
    data: Partial<{
      objectiveId: string | null;
      componentId: string | null;
      title: string;
      description: string | null;
      type: EventType;
      source: string | null;
      status: string;
    }>,
    expectedVersion: number,
    db: Db = prisma,
  ) {
    // Optimistic locking ATÓMICO: versión esperada en el WHERE (sin ventana TOCTOU).
    // count===0 → otro usuario ya incrementó la versión (o el registro fue borrado).
    const { count } = await db.riskEvent.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } } as Prisma.RiskEventUncheckedUpdateManyInput,
    });
    if (count === 0) return null;
    return db.riskEvent.findFirst({ where: { id, deletedAt: null }, select: riskEventSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.riskEvent.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: riskEventSelect,
    });
  }
}

export const riskEventRepository = new RiskEventRepository();
