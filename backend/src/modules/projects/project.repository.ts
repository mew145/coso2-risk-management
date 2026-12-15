import { prisma } from '../../config/prisma.js';
import type { ProjectStatus, ReportStage, Prisma } from '../../generated/prisma/client.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

export interface ProjectFilters {
  search?: string;
  status?: ProjectStatus;
  clientId?: string;
  /** Tenancy: null = sin filtro (roles globales); array = solo esos proyectos. */
  allowedProjectIds?: string[] | null;
}

/** Cliente Prisma o cliente de transacción (atomicidad mutación + AuditLog). */
type Db = Prisma.TransactionClient;

const projectSelect = {
  id: true,
  clientId: true,
  name: true,
  evaluationPeriodStart: true,
  evaluationPeriodEnd: true,
  scope: true,
  status: true,
  managerId: true,
  supervisorId: true,
  strengths: true,
  paragraphEmphasis: true,
  entityProfile: true,
  reportStage: true,
  fechaCorte: true,
  origenOrden: true,
  categoriasObjetivos: true,
  informesResponsabilidad: true,
  fechaEmisionInforme: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class ProjectRepository {
  async findById(id: string) {
    return prisma.auditProject.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...projectSelect,
        client: { select: { id: true, businessName: true } },
        auditors: { select: { auditorId: true } },
      },
    });
  }

  async findAll(filters: ProjectFilters, cursor?: string, limit = 25) {
    const where: Record<string, unknown> = {
      deletedAt: null,
    };

    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { scope: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.clientId) {
      where.clientId = filters.clientId;
    }

    if (filters.allowedProjectIds) {
      where.id = { in: filters.allowedProjectIds };
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.auditProject.findMany({
        where,
        select: {
          ...projectSelect,
          client: { select: { id: true, businessName: true } },
        },
        ...cursorArgs,
      }),
      prisma.auditProject.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    clientId: string;
    name: string;
    evaluationPeriodStart: Date;
    evaluationPeriodEnd: Date;
    scope?: string;
    managerId: string;
    supervisorId: string;
    auditorIds?: string[];
    fechaCorte?: Date | null;
    origenOrden?: string | null;
    categoriasObjetivos?: string[];
    informesResponsabilidad?: string[];
  }, db: Db = prisma) {
    const { auditorIds = [], ...projectData } = data;

    return db.auditProject.create({
      data: {
        ...projectData,
        auditors: auditorIds.length > 0
          ? { create: auditorIds.map((auditorId) => ({ auditorId })) }
          : undefined,
      },
      select: {
        ...projectSelect,
        client: { select: { id: true, businessName: true } },
        auditors: { select: { auditorId: true } },
      },
    });
  }

  async update(id: string, data: Partial<{
    name: string;
    evaluationPeriodStart: Date;
    evaluationPeriodEnd: Date;
    scope: string | null;
    managerId: string;
    supervisorId: string;
    strengths: string[];
    paragraphEmphasis: string | null;
    entityProfile: Prisma.InputJsonValue | null;
    fechaCorte: Date | null;
    origenOrden: string | null;
    categoriasObjetivos: string[];
    informesResponsabilidad: string[];
  }>, db: Db = prisma) {
    return db.auditProject.update({
      where: { id },
      data: data as Prisma.AuditProjectUpdateInput,
      select: {
        ...projectSelect,
        client: { select: { id: true, businessName: true } },
        auditors: { select: { auditorId: true } },
      },
    });
  }

  /**
   * Actualiza la etapa del informe. Si se indica `fromStage`, la escritura es
   * condicional (compare-and-set) y retorna `null` si otro proceso la cambió antes.
   */
  async updateReportStage(
    id: string,
    stage: ReportStage,
    fromStage?: ReportStage,
    db: Db = prisma,
    extra: { fechaEmisionInforme?: Date } = {},
  ) {
    const data = { reportStage: stage, ...extra };
    if (fromStage === undefined) {
      return db.auditProject.update({
        where: { id },
        data,
        select: projectSelect,
      });
    }
    const res = await db.auditProject.updateMany({
      where: { id, reportStage: fromStage, deletedAt: null },
      data,
    });
    if (res.count === 0) return null;
    return db.auditProject.findUnique({ where: { id }, select: projectSelect });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.auditProject.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: projectSelect,
    });
  }

  /** Reemplaza el equipo. Debe ejecutarse dentro de una transacción (deleteMany + update). */
  async updateTeam(id: string, managerId: string, supervisorId: string, auditorIds: string[], db?: Db) {
    const run = async (tx: Db) => {
      await tx.projectAuditor.deleteMany({ where: { projectId: id } });

      return tx.auditProject.update({
        where: { id },
        data: {
          managerId,
          supervisorId,
          auditors: auditorIds.length > 0
            ? { create: auditorIds.map((auditorId) => ({ auditorId })) }
            : undefined,
        },
        select: {
          ...projectSelect,
          client: { select: { id: true, businessName: true } },
          auditors: { select: { auditorId: true } },
        },
      });
    };
    return db ? run(db) : prisma.$transaction(run);
  }

  /** Igual que updateReportStage: compare-and-set sobre `status` si se indica `fromStatus`. */
  async updateStatus(id: string, status: ProjectStatus, fromStatus?: ProjectStatus, db: Db = prisma) {
    if (fromStatus === undefined) {
      return db.auditProject.update({
        where: { id },
        data: { status },
        select: projectSelect,
      });
    }
    const res = await db.auditProject.updateMany({
      where: { id, status: fromStatus, deletedAt: null },
      data: { status },
    });
    if (res.count === 0) return null;
    return db.auditProject.findUnique({ where: { id }, select: projectSelect });
  }

  /** Instancias vigentes del proyecto con su diagnóstico actual (no reemplazado). */
  async findInstancesForGating(projectId: string) {
    return prisma.questionnaireInstance.findMany({
      where: { projectId, deletedAt: null },
      select: {
        id: true,
        status: true,
        template: { select: { formCode: true } },
        diagnoses: {
          where: { supersededAt: null },
          select: { id: true },
          take: 1,
        },
      },
    });
  }

  async findTeamWithUsers(projectId: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: {
        id: true,
        managerId: true,
        supervisorId: true,
        auditors: { select: { auditorId: true } },
      },
    });
    if (!project) return null;

    const userIds = Array.from(new Set([
      project.managerId,
      project.supervisorId,
      ...project.auditors.map((a) => a.auditorId),
    ]));

    const users = await prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null },
      select: { id: true, fullName: true, email: true, avatarUrl: true, role: true, isActive: true },
    });
    const userById = new Map(users.map((u) => [u.id, u]));

    return {
      manager: userById.get(project.managerId) ?? null,
      supervisor: userById.get(project.supervisorId) ?? null,
      auditors: project.auditors
        .map((a) => userById.get(a.auditorId))
        .filter((u): u is NonNullable<typeof u> => !!u),
    };
  }
}

export const projectRepository = new ProjectRepository();
