import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { RiskLevel } from '../../generated/prisma/client.js';

export const riskSelect = {
  id: true,
  projectId: true,
  componentId: true,
  description: true,
  probability: true,
  impact: true,
  riskLevel: true,
  category: true,
  responsibleUserId: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const riskDetailSelect = {
  ...riskSelect,
  project: { select: { id: true, name: true, clientId: true } },
  component: { select: { id: true, name: true, orderIndex: true } },
  mitigationPlans: {
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      proposedActions: true,
      responsibleUserId: true,
      deadline: true,
      expectedResidualRisk: true,
      followUpStatus: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} as const;

export function computeRiskLevel(probability: number, impact: number): RiskLevel {
  const score = probability * impact;
  if (score >= 20) return RiskLevel.CRITICO;
  if (score >= 12) return RiskLevel.ALTO;
  if (score >= 6) return RiskLevel.MEDIO;
  return RiskLevel.BAJO;
}

export class RiskRepository {
  async findById(id: string) {
    return prisma.risk.findUnique({ where: { id }, select: riskSelect });
  }

  async findByIdDetailed(id: string) {
    return prisma.risk.findUnique({ where: { id }, select: riskDetailSelect });
  }

  async findAll(params: {
    search?: string;
    projectId?: string;
    componentId?: string;
    riskLevel?: RiskLevel;
    status?: string;
    cursor?: string;
    limit?: number;
  }) {
    const { search, projectId, componentId, riskLevel, status, cursor, limit = 25 } = params;

    const where: Record<string, unknown> = { deletedAt: null };
    if (projectId) where.projectId = projectId;
    if (componentId) where.componentId = componentId;
    if (riskLevel) where.riskLevel = riskLevel;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { description: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.risk.findMany({
        where,
        select: {
          ...riskSelect,
          project: { select: { id: true, name: true } },
          component: { select: { id: true, name: true } },
        },
        ...cursorArgs,
      }),
      prisma.risk.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    projectId: string;
    componentId: string;
    description: string;
    probability: number;
    impact: number;
    riskLevel: RiskLevel;
    category?: string;
    responsibleUserId?: string;
    status?: string;
  }) {
    return prisma.risk.create({ data, select: riskSelect });
  }

  async update(
    id: string,
    data: Partial<{
      description: string;
      componentId: string;
      probability: number;
      impact: number;
      riskLevel: RiskLevel;
      category: string | null;
      responsibleUserId: string | null;
      status: string;
    }>,
  ) {
    // Increment version atómicamente con el update (optimistic locking)
    return prisma.risk.update({
      where: { id },
      data: { ...data, version: { increment: 1 } },
      select: riskSelect,
    });
  }

  async softDelete(id: string) {
    return prisma.risk.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: riskSelect,
    });
  }

  async matrixSummary(projectId: string) {
    const rows = await prisma.risk.groupBy({
      by: ['probability', 'impact', 'riskLevel'],
      where: { projectId, deletedAt: null },
      _count: { _all: true },
    });
    return rows.map((r) => ({
      probability: r.probability,
      impact: r.impact,
      riskLevel: r.riskLevel,
      count: r._count._all,
    }));
  }
}

export class MitigationPlanRepository {
  async findById(id: string) {
    return prisma.mitigationPlan.findUnique({
      where: { id },
      select: {
        id: true,
        riskId: true,
        proposedActions: true,
        responsibleUserId: true,
        deadline: true,
        expectedResidualRisk: true,
        followUpStatus: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async create(data: {
    riskId: string;
    proposedActions: string;
    responsibleUserId?: string;
    deadline?: Date;
    expectedResidualRisk?: string;
    followUpStatus?: string;
  }) {
    return prisma.mitigationPlan.create({ data });
  }

  async update(
    id: string,
    data: Partial<{
      proposedActions: string;
      responsibleUserId: string | null;
      deadline: Date | null;
      expectedResidualRisk: string | null;
      followUpStatus: string;
    }>,
  ) {
    return prisma.mitigationPlan.update({ where: { id }, data });
  }

  async delete(id: string) {
    return prisma.mitigationPlan.delete({ where: { id } });
  }
}

export const riskRepository = new RiskRepository();
export const mitigationPlanRepository = new MitigationPlanRepository();
