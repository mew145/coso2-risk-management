import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { ObjectiveCategory, AppetiteLevel } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export interface AppetiteFilters {
  clientId?: string;
  category?: ObjectiveCategory;
  /** Tenancy: null/undefined = sin filtro (roles globales); array = clientes accesibles. */
  clientIds?: string[] | null;
}

export const appetiteSelect = {
  id: true,
  clientId: true,
  category: true,
  level: true,
  maxExposureScore: true,
  statement: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class AppetiteRepository {
  async findById(id: string) {
    return prisma.riskAppetite.findFirst({
      where: { id, deletedAt: null },
      select: appetiteSelect,
    });
  }

  /** Apetito activo de un cliente para una categoría (guardia de unicidad). */
  async findActive(clientId: string, category: ObjectiveCategory) {
    return prisma.riskAppetite.findFirst({
      where: { clientId, category, deletedAt: null },
      select: appetiteSelect,
    });
  }

  async findAll(filters: AppetiteFilters, cursor?: string, limit = 25) {
    const where: Prisma.RiskAppetiteWhereInput = { deletedAt: null };
    if (filters.clientId) where.clientId = filters.clientId;
    if (filters.category) where.category = filters.category;
    if (filters.clientIds) {
      where.clientId = filters.clientId
        ? (filters.clientIds.includes(filters.clientId) ? filters.clientId : { in: [] })
        : { in: filters.clientIds };
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.riskAppetite.findMany({ where, select: appetiteSelect, ...cursorArgs }),
      prisma.riskAppetite.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    clientId: string;
    category: ObjectiveCategory;
    level: AppetiteLevel;
    maxExposureScore: number;
    statement?: string | null;
  }, db: Db = prisma) {
    return db.riskAppetite.create({ data, select: appetiteSelect });
  }

  async update(
    id: string,
    data: Partial<{
      category: ObjectiveCategory;
      level: AppetiteLevel;
      maxExposureScore: number;
      statement: string | null;
    }>,
    expectedVersion: number,
    db: Db = prisma,
  ) {
    // Optimistic locking ATÓMICO: versión esperada en el WHERE (sin ventana TOCTOU).
    // count===0 → otro usuario ya incrementó la versión (o el registro fue borrado).
    const { count } = await db.riskAppetite.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } } as Prisma.RiskAppetiteUncheckedUpdateManyInput,
    });
    if (count === 0) return null;
    return db.riskAppetite.findFirst({ where: { id, deletedAt: null }, select: appetiteSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.riskAppetite.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: appetiteSelect,
    });
  }
}

export const appetiteRepository = new AppetiteRepository();
