import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { RiskLevel, RiskNature, RiskOrigin, RiskResponseStrategy, type Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export const riskSelect = {
  id: true,
  projectId: true,
  componentId: true,
  description: true,
  probability: true,
  impact: true,
  riskLevel: true,
  nature: true,
  category: true,
  responsibleUserId: true,
  status: true,
  origin: true,
  sourceDeficiencyId: true,
  // COSO ERM comp 4/5 (aditivo, nullable → consumidores actuales los ignoran)
  inherentProbability: true,
  inherentImpact: true,
  residualProbability: true,
  residualImpact: true,
  residualLevel: true,
  responseStrategy: true,
  objectiveId: true,
  riskEventId: true,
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
    return prisma.risk.findFirst({ where: { id, deletedAt: null }, select: riskSelect });
  }

  async findByIdDetailed(id: string) {
    return prisma.risk.findFirst({ where: { id, deletedAt: null }, select: riskDetailSelect });
  }

  async findAll(params: {
    search?: string;
    projectId?: string;
    /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
    projectIds?: string[] | null;
    componentId?: string;
    riskLevel?: RiskLevel;
    nature?: RiskNature;
    status?: string;
    cursor?: string;
    limit?: number;
  }) {
    const { search, projectId, projectIds, componentId, riskLevel, nature, status, cursor, limit = 25 } = params;

    const where: Record<string, unknown> = { deletedAt: null };
    if (projectIds) where.projectId = { in: projectIds };
    if (projectId) {
      if (projectIds && !projectIds.includes(projectId)) return buildPaginatedResult([], limit, 0);
      where.projectId = projectId;
    }
    if (componentId) where.componentId = componentId;
    if (riskLevel) where.riskLevel = riskLevel;
    if (nature) where.nature = nature;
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
    nature?: RiskNature;
    category?: string;
    responsibleUserId?: string;
    status?: string;
    origin?: RiskOrigin;
    sourceDeficiencyId?: string;
    // COSO ERM — línea base inherente seteada al crear (= P×I)
    inherentProbability?: number;
    inherentImpact?: number;
  }, db: Db = prisma) {
    return db.risk.create({ data, select: riskSelect });
  }

  /** ¿La deficiencia ya tiene un riesgo derivado vigente? (idempotencia) */
  async findDerivedRisk(sourceDeficiencyId: string) {
    return prisma.risk.findFirst({
      where: { sourceDeficiencyId, deletedAt: null },
      select: riskSelect,
    });
  }

  async update(
    id: string,
    data: Partial<{
      description: string;
      componentId: string;
      probability: number;
      impact: number;
      riskLevel: RiskLevel;
      nature: RiskNature;
      category: string | null;
      responsibleUserId: string | null;
      status: string;
      // COSO ERM comp 4/5 (aditivo)
      inherentProbability: number | null;
      inherentImpact: number | null;
      residualProbability: number | null;
      residualImpact: number | null;
      residualLevel: RiskLevel | null;
      responseStrategy: RiskResponseStrategy | null;
      objectiveId: string | null;
      riskEventId: string | null;
    }>,
    expectedVersion: number,
    db: Db = prisma,
  ) {
    // Optimistic locking ATÓMICO: el WHERE incluye la versión esperada → dos PUT
    // concurrentes con la misma versión: solo uno afecta 1 fila, el otro 0 (→ 409).
    const { count } = await db.risk.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) return null;
    return db.risk.findUnique({ where: { id }, select: riskSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.risk.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: riskSelect,
    });
  }

  async matrixSummary(projectId?: string, projectIds?: string[] | null) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (projectIds) where.projectId = { in: projectIds };
    if (projectId) where.projectId = projectId;
    const rows = await prisma.risk.groupBy({
      by: ['probability', 'impact', 'riskLevel'],
      where,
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
  }, db: Db = prisma) {
    return db.mitigationPlan.create({ data });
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
    db: Db = prisma,
  ) {
    return db.mitigationPlan.update({ where: { id }, data });
  }

  async delete(id: string, db: Db = prisma) {
    return db.mitigationPlan.delete({ where: { id } });
  }
}

export const riskRepository = new RiskRepository();
export const mitigationPlanRepository = new MitigationPlanRepository();
