import { prisma } from '../../config/prisma.js';
import { ProjectStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import { projectRepository, type ProjectFilters } from './project.repository.js';
import type { CreateProjectInput, UpdateProjectInput, AssignTeamInput } from './project.dto.js';

// Máquina de estados: mapa de transiciones válidas
const VALID_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  [ProjectStatus.PLANIFICACION]: [ProjectStatus.EN_PROGRESO],
  [ProjectStatus.EN_PROGRESO]: [ProjectStatus.EN_REVISION],
  [ProjectStatus.EN_REVISION]: [ProjectStatus.APROBADO, ProjectStatus.EN_PROGRESO],
  [ProjectStatus.APROBADO]: [ProjectStatus.CERRADO],
  [ProjectStatus.CERRADO]: [],
};

export class ProjectService {
  async createProject(dto: CreateProjectInput, userId: string, ipAddress?: string) {
    const project = await projectRepository.create(dto);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'AuditProject',
        entityId: project.id,
        newValues: {
          name: dto.name,
          clientId: dto.clientId,
          managerId: dto.managerId,
          supervisorId: dto.supervisorId,
          status: project.status,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    return project;
  }

  async updateProject(id: string, dto: UpdateProjectInput, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    const previousValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};

    for (const key of ['name', 'scope', 'managerId', 'supervisorId', 'evaluationPeriodStart', 'evaluationPeriodEnd'] as const) {
      if (dto[key] !== undefined && dto[key] !== existing[key]) {
        previousValues[key] = existing[key];
        newValues[key] = dto[key];
      }
    }

    const project = await projectRepository.update(id, dto);

    if (Object.keys(newValues).length > 0) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entityType: 'AuditProject',
          entityId: id,
          previousValues: previousValues as never,
          newValues: newValues as never,
          ipAddress: ipAddress ?? null,
        },
      });
    }

    return project;
  }

  async changeProjectStatus(id: string, newStatus: ProjectStatus, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    const currentStatus = existing.status;
    const allowedNext = VALID_TRANSITIONS[currentStatus] ?? [];

    if (!allowedNext.includes(newStatus)) {
      throw AppError.badRequest(
        `Transición de estado inválida: no se puede pasar de ${currentStatus} a ${newStatus}`,
      );
    }

    const project = await projectRepository.updateStatus(id, newStatus);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'AuditProject',
        entityId: id,
        previousValues: { status: currentStatus },
        newValues: { status: newStatus },
        ipAddress: ipAddress ?? null,
      },
    });

    return project;
  }

  async assignTeam(id: string, dto: AssignTeamInput, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    const project = await projectRepository.updateTeam(id, dto.managerId, dto.supervisorId, dto.auditorIds);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'AuditProject',
        entityId: id,
        previousValues: {
          managerId: existing.managerId,
          supervisorId: existing.supervisorId,
          auditorIds: existing.auditors.map((a) => a.auditorId),
        },
        newValues: {
          managerId: dto.managerId,
          supervisorId: dto.supervisorId,
          auditorIds: dto.auditorIds,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    return project;
  }

  async findProjects(filters: ProjectFilters, cursor?: string, limit = 25) {
    return projectRepository.findAll(filters, cursor, limit);
  }

  async findById(id: string, userId?: string, role?: string) {
    const project = await projectRepository.findById(id);
    if (!project) {
      throw AppError.notFound('Proyecto no encontrado');
    }
    // Tenancy check: SUPERVISOR/AUDITOR/CONSULTOR solo si asignados
    if (userId && role) {
      await assertProjectAccess(id, userId, role);
    }
    return project;
  }

  async getProjectTeam(projectId: string, userId?: string, role?: string) {
    if (userId && role) {
      await assertProjectAccess(projectId, userId, role);
    }
    const team = await projectRepository.findTeamWithUsers(projectId);
    if (!team) throw AppError.notFound('Proyecto no encontrado');
    return team;
  }

  async deleteProject(id: string, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    await projectRepository.softDelete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'AuditProject',
        entityId: id,
        previousValues: { name: existing.name, status: existing.status },
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      },
    });
  }
}

export const projectService = new ProjectService();
