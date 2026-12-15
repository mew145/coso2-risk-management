import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import {
  DeficiencyType,
  SignificatividadDeficiencia,
} from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o de transacción: permite escribir mutación + AuditLog atómicamente. */
type Db = Prisma.TransactionClient;

export const deficiencySelect = {
  id: true,
  instanceId: true,
  responseId: true,
  componentId: true,
  factorId: true,
  deficiencyType: true,
  significatividad: true,
  numero: true,
  titulo: true,
  condicion: true,
  criterio: true,
  causa: true,
  efecto: true,
  recomendacion: true,
  comentariosResponsables: true,
  opinionResponsables: true,
  recomendacionAceptada: true,
  fechaImplantacion: true,
  version: true,
  auditorId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const deficiencyDetailSelect = {
  ...deficiencySelect,
  component: { select: { id: true, name: true, orderIndex: true } },
  factor: { select: { id: true, name: true, code: true, orderIndex: true } },
  response: {
    select: {
      id: true,
      designAnswer: true,
      complianceScore: true,
      workPaperRef: true,
      workPaperRefDesign: true,
      mainQuestion: { select: { id: true, text: true, numero: true } },
    },
  },
  instance: {
    select: {
      id: true,
      projectId: true,
      project: { select: { id: true, name: true } },
      template: { select: { formCode: true, name: true } },
    },
  },
  auditor: { select: { id: true, fullName: true, email: true } },
} as const;

export type DeficiencyMutableData = Partial<{
  deficiencyType: DeficiencyType;
  significatividad: SignificatividadDeficiencia;
  titulo: string;
  condicion: string;
  criterio: string;
  causa: string;
  efecto: string;
  recomendacion: string | null;
  comentariosResponsables: string | null;
  opinionResponsables: string | null;
  recomendacionAceptada: boolean | null;
  fechaImplantacion: Date | null;
}>;

export interface DeficiencyCreateData {
  instanceId: string;
  responseId?: string | null;
  componentId: string;
  factorId?: string | null;
  deficiencyType: DeficiencyType;
  significatividad: SignificatividadDeficiencia;
  numero?: number | null;
  titulo: string;
  condicion?: string;
  criterio?: string;
  causa?: string;
  efecto?: string;
  recomendacion?: string | null;
  comentariosResponsables?: string | null;
  opinionResponsables?: string | null;
  recomendacionAceptada?: boolean | null;
  fechaImplantacion?: Date | null;
  auditorId: string;
}

function toCreateRow(d: DeficiencyCreateData) {
  return {
    instanceId: d.instanceId,
    responseId: d.responseId ?? null,
    componentId: d.componentId,
    factorId: d.factorId ?? null,
    deficiencyType: d.deficiencyType,
    significatividad: d.significatividad,
    numero: d.numero ?? null,
    titulo: d.titulo,
    condicion: d.condicion ?? '',
    criterio: d.criterio ?? '',
    causa: d.causa ?? '',
    efecto: d.efecto ?? '',
    recomendacion: d.recomendacion ?? null,
    comentariosResponsables: d.comentariosResponsables ?? null,
    opinionResponsables: d.opinionResponsables ?? null,
    recomendacionAceptada: d.recomendacionAceptada ?? null,
    fechaImplantacion: d.fechaImplantacion ?? null,
    auditorId: d.auditorId,
  };
}

// Orden del Informe Analítico: componente → factor → número correlativo.
const reportOrder = [
  { component: { orderIndex: 'asc' as const } },
  { numero: 'asc' as const },
  { createdAt: 'asc' as const },
];

export class DeficiencyRepository {
  async findById(id: string, db: Db = prisma) {
    return db.controlDeficiency.findFirst({
      where: { id, deletedAt: null },
      select: deficiencyDetailSelect,
    });
  }

  async findAll(params: {
    instanceId?: string;
    projectId?: string;
    componentId?: string;
    significatividad?: SignificatividadDeficiencia;
    deficiencyType?: DeficiencyType;
    recomendacionAceptada?: 'SI' | 'NO' | 'PENDIENTE';
    fechaImplantacionHasta?: string;
    cursor?: string;
    limit?: number;
    /** Tenancy: null/undefined = sin restricción; array = solo esos proyectos */
    projectIds?: string[] | null;
  }) {
    const {
      instanceId, projectId, componentId, significatividad, deficiencyType,
      recomendacionAceptada, fechaImplantacionHasta, cursor, limit = 50, projectIds,
    } = params;
    // Siempre excluir deficiencias de instancias eliminadas
    const projectFilter: Prisma.UuidFilter | undefined =
      projectIds && projectId
        ? { in: projectIds.includes(projectId) ? [projectId] : [] }
        : projectIds
          ? { in: projectIds }
          : projectId
            ? { equals: projectId }
            : undefined;
    const where: Prisma.ControlDeficiencyWhereInput = {
      deletedAt: null,
      instance: { deletedAt: null, ...(projectFilter ? { projectId: projectFilter } : {}) },
    };
    if (instanceId) where.instanceId = instanceId;
    if (componentId) where.componentId = componentId;
    if (significatividad) where.significatividad = significatividad;
    if (deficiencyType) where.deficiencyType = deficiencyType;
    if (recomendacionAceptada) {
      where.recomendacionAceptada =
        recomendacionAceptada === 'SI' ? true : recomendacionAceptada === 'NO' ? false : null;
    }
    if (fechaImplantacionHasta) {
      where.fechaImplantacion = { lte: new Date(fechaImplantacionHasta) };
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });
    const [items, totalCount] = await Promise.all([
      prisma.controlDeficiency.findMany({
        where,
        select: deficiencyDetailSelect,
        ...cursorArgs,
      }),
      prisma.controlDeficiency.count({ where }),
    ]);
    return buildPaginatedResult(items, limit, totalCount);
  }

  async findByInstance(instanceId: string) {
    return prisma.controlDeficiency.findMany({
      where: { instanceId, deletedAt: null },
      select: deficiencyDetailSelect,
      orderBy: [{ numero: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async findByProject(projectId: string) {
    return prisma.controlDeficiency.findMany({
      where: {
        deletedAt: null,
        instance: { projectId, deletedAt: null },
      },
      select: deficiencyDetailSelect,
      orderBy: reportOrder,
    });
  }

  async existsForResponse(responseId: string) {
    return prisma.controlDeficiency.findFirst({
      where: { responseId, deletedAt: null },
      select: { id: true },
    });
  }

  /**
   * Máximo número correlativo usado en el proyecto. Incluye deficiencias
   * eliminadas: los números H#/R# no se reutilizan (seguimiento §7.4).
   */
  async maxNumeroInProject(projectId: string, db: Db = prisma): Promise<number> {
    const agg = await db.controlDeficiency.aggregate({
      where: { instance: { projectId } },
      _max: { numero: true },
    });
    return agg._max.numero ?? 0;
  }

  async create(data: DeficiencyCreateData, db: Db = prisma) {
    return db.controlDeficiency.create({
      data: toCreateRow(data),
      select: deficiencyDetailSelect,
    });
  }

  async createMany(rows: DeficiencyCreateData[], db: Db = prisma) {
    if (rows.length === 0) return 0;
    const result = await db.controlDeficiency.createMany({
      data: rows.map(toCreateRow),
    });
    return result.count;
  }

  /**
   * Update con optimistic locking ATÓMICO: `updateMany where {id, version}`.
   * Devuelve null si la versión no coincide (otro usuario modificó) → el servicio
   * responde 409 STALE_VERSION.
   */
  async updateIfVersion(id: string, expectedVersion: number, data: DeficiencyMutableData, db: Db = prisma) {
    const res = await db.controlDeficiency.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    if (res.count === 0) return null;
    return this.findById(id, db);
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.controlDeficiency.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: deficiencySelect,
    });
  }
}

export const deficiencyRepository = new DeficiencyRepository();
