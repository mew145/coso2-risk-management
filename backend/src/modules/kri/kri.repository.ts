import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { KRIStatus } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o de transacción: permite escribir mutación + AuditLog atómicamente. */
type Db = Prisma.TransactionClient;

export const kriSelect = {
  id: true,
  projectId: true,
  componentId: true,
  name: true,
  description: true,
  formula: true,
  unit: true,
  riskId: true,
  frequency: true,
  greenMax: true,
  yellowMax: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const kriDetailSelect = {
  ...kriSelect,
  project: { select: { id: true, name: true, clientId: true } },
  component: { select: { id: true, name: true, orderIndex: true } },
  history: {
    orderBy: { calculatedAt: 'desc' as const },
    // Acotado: el detalle solo necesita las últimas mediciones (tendencia/último valor).
    // El historial completo con filtro de fechas va por GET /kri/:id/history.
    take: 100,
    select: {
      id: true,
      kriId: true,
      value: true,
      status: true,
      calculatedAt: true,
    },
  },
} as const;

export function computeKRIStatus(
  value: number,
  greenMax: number,
  yellowMax: number,
): KRIStatus {
  if (value <= greenMax) return KRIStatus.GREEN;
  if (value <= yellowMax) return KRIStatus.YELLOW;
  return KRIStatus.RED;
}

export class KRIRepository {
  async findById(id: string) {
    return prisma.kRI.findUnique({ where: { id }, select: kriSelect });
  }

  async findByIdDetailed(id: string) {
    return prisma.kRI.findUnique({ where: { id }, select: kriDetailSelect });
  }

  async findAll(params: {
    search?: string;
    projectId?: string;
    /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
    projectIds?: string[] | null;
    componentId?: string;
    isActive?: boolean;
    cursor?: string;
    limit?: number;
  }) {
    const { search, projectId, projectIds, componentId, isActive, cursor, limit = 25 } = params;

    const where: Record<string, unknown> = { deletedAt: null };
    if (projectIds) where.projectId = { in: projectIds };
    if (projectId) where.projectId = projectIds && !projectIds.includes(projectId) ? { in: [] } : projectId;
    if (componentId) where.componentId = componentId;
    if (isActive !== undefined) where.isActive = isActive;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.kRI.findMany({
        where,
        select: {
          ...kriSelect,
          project: { select: { id: true, name: true } },
          component: { select: { id: true, name: true } },
          history: {
            orderBy: { calculatedAt: 'desc' as const },
            take: 1,
            select: { id: true, kriId: true, value: true, status: true, calculatedAt: true },
          },
        },
        ...cursorArgs,
      }),
      prisma.kRI.count({ where }),
    ]);

    const mapped = items.map((k) => {
      const { history, ...rest } = k;
      return { ...rest, latestMeasurement: history[0] ?? null };
    });

    return buildPaginatedResult(mapped, limit, totalCount);
  }

  async create(data: {
    projectId: string;
    componentId: string;
    name: string;
    description?: string;
    formula: string;
    unit?: string;
    riskId?: string;
    frequency?: string;
    greenMax: number;
    yellowMax: number;
  }, db: Db = prisma) {
    return db.kRI.create({ data, select: kriSelect });
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      description: string | null;
      formula: string;
      unit: string | null;
      componentId: string;
      riskId: string | null;
      frequency: string;
      greenMax: number;
      yellowMax: number;
      isActive: boolean;
    }>,
    db: Db = prisma,
  ) {
    return db.kRI.update({ where: { id }, data, select: kriSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.kRI.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: kriSelect,
    });
  }

  async createMeasurement(data: {
    kriId: string;
    value: number;
    status: KRIStatus;
    calculatedAt?: Date;
  }, db: Db = prisma) {
    return db.kRIHistory.create({
      data: {
        kriId: data.kriId,
        value: data.value,
        status: data.status,
        ...(data.calculatedAt ? { calculatedAt: data.calculatedAt } : {}),
      },
      select: { id: true, kriId: true, value: true, status: true, calculatedAt: true },
    });
  }

  async findHistory(
    kriId: string,
    params: { from?: Date; to?: Date; limit?: number },
  ) {
    const { from, to, limit = 100 } = params;
    const where: Record<string, unknown> = { kriId };
    if (from || to) {
      where.calculatedAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    const [items, totalCount] = await Promise.all([
      prisma.kRIHistory.findMany({
        where,
        orderBy: { calculatedAt: 'desc' },
        take: limit,
        select: { id: true, kriId: true, value: true, status: true, calculatedAt: true },
      }),
      prisma.kRIHistory.count({ where }),
    ]);
    // totalCount = total en el rango (puede ser > items.length si se truncó por limit)
    return { items, totalCount, limit, truncated: totalCount > items.length };
  }

  /**
   * Cuenta KRIs por status (semáforo) según su última medición.
   * El status NO se persiste en KRI; deriva de la última fila de KRIHistory.
   * Volumen bajo (KRIs por proyecto) → se calcula en memoria sobre todos.
   */
  async getStatusCounts(projectId?: string, projectIds?: string[] | null) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (projectIds) where.projectId = { in: projectIds };
    if (projectId) where.projectId = projectIds && !projectIds.includes(projectId) ? { in: [] } : projectId;

    const kris = await prisma.kRI.findMany({
      where,
      select: {
        id: true,
        history: {
          orderBy: { calculatedAt: 'desc' as const },
          take: 1,
          select: { status: true },
        },
      },
    });

    const counts = {
      total: kris.length,
      GREEN: 0,
      YELLOW: 0,
      RED: 0,
      SIN_MEDICION: 0,
    };
    for (const k of kris) {
      const status = k.history[0]?.status;
      if (!status) counts.SIN_MEDICION += 1;
      else counts[status] += 1;
    }
    return counts;
  }

  async findLatestMeasurement(kriId: string) {
    return prisma.kRIHistory.findFirst({
      where: { kriId },
      orderBy: { calculatedAt: 'desc' },
      select: { id: true, kriId: true, value: true, status: true, calculatedAt: true },
    });
  }
}

export const kriRepository = new KRIRepository();
