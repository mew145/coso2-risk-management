import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { ObjectiveCategory } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export interface ObjectiveFilters {
  search?: string;
  projectId?: string;
  /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
  projectIds?: string[] | null;
  category?: ObjectiveCategory;
}

export const objectiveSelect = {
  id: true,
  projectId: true,
  code: true,
  title: true,
  description: true,
  category: true,
  toleranceThreshold: true,
  ownerUserId: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class ObjectiveRepository {
  async findById(id: string) {
    return prisma.objective.findFirst({
      where: { id, deletedAt: null },
      select: objectiveSelect,
    });
  }

  async findAll(filters: ObjectiveFilters, cursor?: string, limit = 25) {
    const where: Prisma.ObjectiveWhereInput = { deletedAt: null };

    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { code: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.projectIds) where.projectId = { in: filters.projectIds };
    if (filters.projectId) {
      where.projectId =
        filters.projectIds && !filters.projectIds.includes(filters.projectId)
          ? { in: [] }
          : filters.projectId;
    }
    if (filters.category) where.category = filters.category;

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.objective.findMany({ where, select: objectiveSelect, ...cursorArgs }),
      prisma.objective.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    projectId: string;
    code?: string | null;
    title: string;
    description?: string | null;
    category: ObjectiveCategory;
    toleranceThreshold?: number | null;
    ownerUserId?: string | null;
    status?: string;
  }, db: Db = prisma) {
    return db.objective.create({ data, select: objectiveSelect });
  }

  async update(
    id: string,
    data: Partial<{
      code: string | null;
      title: string;
      description: string | null;
      category: ObjectiveCategory;
      toleranceThreshold: number | null;
      ownerUserId: string | null;
      status: string;
    }>,
    expectedVersion: number,
    db: Db = prisma,
  ) {
    // Optimistic locking ATÓMICO: versión esperada en el WHERE (sin ventana TOCTOU).
    // count===0 → otro usuario ya incrementó la versión (o el registro fue borrado).
    const { count } = await db.objective.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } } as Prisma.ObjectiveUncheckedUpdateManyInput,
    });
    if (count === 0) return null;
    return db.objective.findFirst({ where: { id, deletedAt: null }, select: objectiveSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.objective.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: objectiveSelect,
    });
  }
}

export const objectiveRepository = new ObjectiveRepository();
