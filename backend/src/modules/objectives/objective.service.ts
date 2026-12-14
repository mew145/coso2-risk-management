import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { objectiveRepository, type ObjectiveFilters } from './objective.repository.js';
import { AuditAction, ObjectiveCategory } from '../../generated/prisma/client.js';
import type { CreateObjectiveInput, UpdateObjectiveInput } from './objective.dto.js';

/** 409 de optimistic locking (forma/código estables: el frontend depende de STALE_VERSION). */
function staleObjective(): AppError {
  return new AppError(
    'El objetivo fue modificado por otro usuario. Refresca la página y vuelve a intentar.',
    409,
    'STALE_VERSION',
  );
}

export class ObjectiveService {
  async createObjective(dto: CreateObjectiveInput, userId: string, ipAddress?: string, role?: string) {
    if (role) await assertProjectAccess(dto.projectId, userId, role);
    const project = await prisma.auditProject.findFirst({
      where: { id: dto.projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    // Mutación + AuditLog atómicos (trazabilidad COSO)
    return prisma.$transaction(async (tx) => {
      const created = await objectiveRepository.create(
        {
          projectId: dto.projectId,
          code: dto.code ?? null,
          title: dto.title,
          description: dto.description ?? null,
          category: dto.category as ObjectiveCategory,
          toleranceThreshold: dto.toleranceThreshold ?? null,
          ownerUserId: dto.ownerUserId ?? null,
          status: dto.status,
        },
        tx,
      );

      await writeAuditLog(
        {
          userId,
          action: AuditAction.CREATE,
          entityType: 'Objective',
          entityId: created.id,
          newValues: {
            projectId: dto.projectId,
            title: dto.title,
            category: dto.category,
            toleranceThreshold: dto.toleranceThreshold ?? null,
          },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );

      return created;
    });
  }

  async updateObjective(id: string, dto: UpdateObjectiveInput, userId: string, ipAddress?: string, role?: string) {
    const existing = await objectiveRepository.findById(id);
    if (!existing) throw AppError.notFound('Objetivo no encontrado');
    if (role) await assertProjectAccess(existing.projectId, userId, role);

    // Fast-fail (la garantía real es el UPDATE condicional del repositorio)
    if (existing.version !== dto.expectedVersion) throw staleObjective();

    const data: Parameters<typeof objectiveRepository.update>[1] = {};
    if (dto.code !== undefined) data.code = dto.code ?? null;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description ?? null;
    if (dto.category !== undefined) data.category = dto.category as ObjectiveCategory;
    if (dto.toleranceThreshold !== undefined) data.toleranceThreshold = dto.toleranceThreshold ?? null;
    if (dto.ownerUserId !== undefined) data.ownerUserId = dto.ownerUserId ?? null;
    if (dto.status !== undefined) data.status = dto.status;

    // UPDATE condicional (WHERE version = expectedVersion): cierra la carrera TOCTOU
    // Mutación + AuditLog atómicos (trazabilidad COSO)
    return prisma.$transaction(async (tx) => {
      const updated = await objectiveRepository.update(id, data, dto.expectedVersion, tx);
      if (!updated) throw staleObjective();

      if (Object.keys(data).length > 0) {
        await writeAuditLog(
          {
            userId,
            action: AuditAction.UPDATE,
            entityType: 'Objective',
            entityId: id,
            previousValues: {
              title: existing.title,
              category: existing.category,
              toleranceThreshold: existing.toleranceThreshold,
              status: existing.status,
            },
            newValues: JSON.parse(JSON.stringify(data)),
            ipAddress: ipAddress ?? null,
          },
          { tx },
        );
      }

      return updated;
    });
  }

  async findObjectives(
    filters: ObjectiveFilters,
    cursor: string | undefined,
    limit: number | undefined,
    userId: string,
    role: string,
  ) {
    const projectIds = await accessibleProjectIds(userId, role);
    return objectiveRepository.findAll({ ...filters, projectIds }, cursor, limit ?? 25);
  }

  async findById(id: string, userId: string, role: string) {
    const result = await objectiveRepository.findById(id);
    if (!result) throw AppError.notFound('Objetivo no encontrado');
    await assertProjectAccess(result.projectId, userId, role);
    return result;
  }

  async deleteObjective(id: string, userId: string, ipAddress?: string, role?: string) {
    const existing = await objectiveRepository.findById(id);
    if (!existing) throw AppError.notFound('Objetivo no encontrado');
    if (role) await assertProjectAccess(existing.projectId, userId, role);

    // Atómico: soft delete + limpiar FKs colgando + AuditLog en la MISMA transacción
    // (si la auditoría falla, el borrado se revierte: trazabilidad COSO).
    const deletedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.objective.update({ where: { id }, data: { deletedAt } });
      const clearedRisks = await tx.risk.updateMany({ where: { objectiveId: id }, data: { objectiveId: null } });
      const clearedEvents = await tx.riskEvent.updateMany({ where: { objectiveId: id }, data: { objectiveId: null } });

      await writeAuditLog(
        {
          userId,
          action: AuditAction.DELETE,
          entityType: 'Objective',
          entityId: id,
          previousValues: { title: existing.title, category: existing.category },
          newValues: {
            deletedAt: deletedAt.toISOString(),
            clearedObjectiveIdFromRisks: clearedRisks.count,
            clearedObjectiveIdFromEvents: clearedEvents.count,
          },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }
}

export const objectiveService = new ObjectiveService();
