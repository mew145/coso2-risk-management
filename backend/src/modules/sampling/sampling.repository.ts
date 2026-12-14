import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { SamplingType } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o de transacción: permite escribir mutación + AuditLog atómicamente. */
type Db = Prisma.TransactionClient;

export const samplingSelect = {
  id: true,
  instanceId: true,
  type: true,
  universo: true,
  muestra: true,
  criterio: true,
  confianza: true,
  errorTolerable: true,
  riesgoAceptacion: true,
  desvioEsperado: true,
  numeroDesvios: true,
  desvioMuestra: true,
  limiteSuperior: true,
  conclusion: true,
  mainQuestionId: true,
  metodologia: true,
  hallazgos: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const samplingListSelect = {
  ...samplingSelect,
  instance: {
    select: {
      id: true,
      projectId: true,
      project: { select: { id: true, name: true } },
      template: { select: { formCode: true, name: true } },
    },
  },
} as const;

export interface SamplingWriteData {
  type: SamplingType;
  universo: number;
  muestra: number;
  criterio: string | null;
  confianza: number | null;
  errorTolerable: number | null;
  riesgoAceptacion: number | null;
  desvioEsperado: number | null;
  numeroDesvios: number | null;
  desvioMuestra: number | null;
  limiteSuperior: number | null;
  conclusion: string | null;
  mainQuestionId: string | null;
  metodologia: string;
  hallazgos: string | null;
}

export class SamplingRepository {
  async findById(id: string, db: Db = prisma) {
    return db.samplingProcedure.findFirst({
      where: { id, deletedAt: null },
      select: samplingSelect,
    });
  }

  async findAll(params: {
    instanceId?: string;
    projectId?: string;
    type?: SamplingType;
    conclusion?: string;
    cursor?: string;
    limit?: number;
    /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
    projectIds?: string[] | null;
  }) {
    const { instanceId, projectId, type, conclusion, cursor, limit = 50, projectIds } = params;
    const projectFilter: Prisma.UuidFilter | undefined =
      projectIds && projectId
        ? { in: projectIds.includes(projectId) ? [projectId] : [] }
        : projectIds
          ? { in: projectIds }
          : projectId
            ? { equals: projectId }
            : undefined;
    // Siempre excluir procedimientos de instancias eliminadas
    const where: Prisma.SamplingProcedureWhereInput = {
      deletedAt: null,
      instance: { deletedAt: null, ...(projectFilter ? { projectId: projectFilter } : {}) },
    };
    if (instanceId) where.instanceId = instanceId;
    if (type) where.type = type;
    if (conclusion) where.conclusion = conclusion;
    const cursorArgs = buildCursorArgs({ cursor, limit });
    const [items, totalCount] = await Promise.all([
      prisma.samplingProcedure.findMany({
        where,
        select: samplingListSelect,
        ...cursorArgs,
      }),
      prisma.samplingProcedure.count({ where }),
    ]);
    return buildPaginatedResult(items, limit, totalCount);
  }

  async findByInstance(instanceId: string) {
    return prisma.samplingProcedure.findMany({
      where: { instanceId, deletedAt: null },
      select: samplingSelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  async findByProject(projectId: string) {
    return prisma.samplingProcedure.findMany({
      where: { deletedAt: null, instance: { projectId, deletedAt: null } },
      select: samplingListSelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(data: SamplingWriteData & { instanceId: string }, db: Db = prisma) {
    return db.samplingProcedure.create({
      data,
      select: samplingSelect,
    });
  }

  /**
   * Update con optimistic locking ATÓMICO (`updateMany where {id, version}`).
   * null si la versión no coincide → el servicio responde 409 STALE_VERSION.
   */
  async updateIfVersion(id: string, expectedVersion: number, data: Partial<SamplingWriteData>, db: Db = prisma) {
    const res = await db.samplingProcedure.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    if (res.count === 0) return null;
    return this.findById(id, db);
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.samplingProcedure.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: samplingSelect,
    });
  }
}

export const samplingRepository = new SamplingRepository();
