import { prisma } from '../../config/prisma.js';
import type { ProjectStatus } from '../../generated/prisma/client.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

export interface ProjectFilters {
  search?: string;
  status?: ProjectStatus;
  clientId?: string;
}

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
  createdAt: true,
  updatedAt: true,
} as const;

export class ProjectRepository {
  async findById(id: string) {
    return prisma.auditProject.findUnique({
      where: { id },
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
  }) {
    const { auditorIds = [], ...projectData } = data;

    return prisma.auditProject.create({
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
  }>) {
    return prisma.auditProject.update({
      where: { id },
      data,
      select: {
        ...projectSelect,
        client: { select: { id: true, businessName: true } },
        auditors: { select: { auditorId: true } },
      },
    });
  }

  async softDelete(id: string) {
    return prisma.auditProject.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: projectSelect,
    });
  }

  async updateTeam(id: string, managerId: string, supervisorId: string, auditorIds: string[]) {
    return prisma.$transaction(async (tx) => {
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
    });
  }

  async updateStatus(id: string, status: ProjectStatus) {
    return prisma.auditProject.update({
      where: { id },
      data: { status },
      select: projectSelect,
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
