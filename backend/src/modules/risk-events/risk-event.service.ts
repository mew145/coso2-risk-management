import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { riskEventRepository, type RiskEventFilters } from './risk-event.repository.js';
import { AuditAction, EventType } from '../../generated/prisma/client.js';
import type { CreateRiskEventInput, UpdateRiskEventInput } from './risk-event.dto.js';

/** 409 de optimistic locking (forma/código estables: el frontend depende de STALE_VERSION). */
function staleRiskEvent(): AppError {
  return new AppError(
    'El evento fue modificado por otro usuario. Refresca la página y vuelve a intentar.',
    409,
    'STALE_VERSION',
  );
}

export class RiskEventService {
  /**
   * Valida que el objetivo (si se indica) pertenezca al mismo proyecto del evento.
   * TOCTOU: la ventana entre esta lectura y el write es aceptada (baja probabilidad e
   * impacto: requeriría mover el objetivo de proyecto en milisegundos). Sin locks.
   */
  private async assertObjectiveInProject(objectiveId: string, projectId: string) {
    const objective = await prisma.objective.findFirst({
      where: { id: objectiveId, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!objective) throw AppError.notFound('Objetivo no encontrado');
    if (objective.projectId !== projectId) {
      throw AppError.badRequest('El objetivo no pertenece al proyecto del evento');
    }
  }

  async createRiskEvent(dto: CreateRiskEventInput, userId: string, ipAddress?: string, role?: string) {
    if (role) await assertProjectAccess(dto.projectId, userId, role);
    const project = await prisma.auditProject.findFirst({
      where: { id: dto.projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    if (dto.objectiveId) await this.assertObjectiveInProject(dto.objectiveId, dto.projectId);

    // Mutación + AuditLog atómicos (trazabilidad COSO)
    return prisma.$transaction(async (tx) => {
      const created = await riskEventRepository.create(
        {
          projectId: dto.projectId,
          objectiveId: dto.objectiveId ?? null,
          componentId: dto.componentId ?? null,
          title: dto.title,
          description: dto.description ?? null,
          type: dto.type as EventType,
          source: dto.source ?? null,
          status: dto.status,
        },
        tx,
      );

      await writeAuditLog(
        {
          userId,
          action: AuditAction.CREATE,
          entityType: 'RiskEvent',
          entityId: created.id,
          newValues: {
            projectId: dto.projectId,
            title: dto.title,
            type: dto.type,
            objectiveId: dto.objectiveId ?? null,
          },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );

      return created;
    });
  }

  async updateRiskEvent(id: string, dto: UpdateRiskEventInput, userId: string, ipAddress?: string, role?: string) {
    const existing = await riskEventRepository.findById(id);
    if (!existing) throw AppError.notFound('Evento no encontrado');
    if (role) await assertProjectAccess(existing.projectId, userId, role);

    // Fast-fail (la garantía real es el UPDATE condicional del repositorio)
    if (existing.version !== dto.expectedVersion) throw staleRiskEvent();

    // Si se reasigna el objetivo, validar que pertenezca al proyecto del evento
    if (dto.objectiveId) await this.assertObjectiveInProject(dto.objectiveId, existing.projectId);

    const data: Parameters<typeof riskEventRepository.update>[1] = {};
    if (dto.objectiveId !== undefined) data.objectiveId = dto.objectiveId ?? null;
    if (dto.componentId !== undefined) data.componentId = dto.componentId ?? null;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description ?? null;
    if (dto.type !== undefined) data.type = dto.type as EventType;
    if (dto.source !== undefined) data.source = dto.source ?? null;
    if (dto.status !== undefined) data.status = dto.status;

    // UPDATE condicional (WHERE version = expectedVersion): cierra la carrera TOCTOU
    // Mutación + AuditLog atómicos (trazabilidad COSO)
    return prisma.$transaction(async (tx) => {
      const updated = await riskEventRepository.update(id, data, dto.expectedVersion, tx);
      if (!updated) throw staleRiskEvent();

      if (Object.keys(data).length > 0) {
        await writeAuditLog(
          {
            userId,
            action: AuditAction.UPDATE,
            entityType: 'RiskEvent',
            entityId: id,
            previousValues: { title: existing.title, type: existing.type, objectiveId: existing.objectiveId, status: existing.status },
            newValues: JSON.parse(JSON.stringify(data)),
            ipAddress: ipAddress ?? null,
          },
          { tx },
        );
      }

      return updated;
    });
  }

  async findRiskEvents(
    filters: RiskEventFilters,
    cursor: string | undefined,
    limit: number | undefined,
    userId: string,
    role: string,
  ) {
    const projectIds = await accessibleProjectIds(userId, role);
    return riskEventRepository.findAll({ ...filters, projectIds }, cursor, limit ?? 25);
  }

  async findById(id: string, userId: string, role: string) {
    const result = await riskEventRepository.findById(id);
    if (!result) throw AppError.notFound('Evento no encontrado');
    await assertProjectAccess(result.projectId, userId, role);
    return result;
  }

  async deleteRiskEvent(id: string, userId: string, ipAddress?: string, role?: string) {
    const existing = await riskEventRepository.findById(id);
    if (!existing) throw AppError.notFound('Evento no encontrado');
    if (role) await assertProjectAccess(existing.projectId, userId, role);

    // Atómico: soft delete + limpiar FK colgando + AuditLog en la MISMA transacción.
    const deletedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.riskEvent.update({ where: { id }, data: { deletedAt } });
      const clearedRisks = await tx.risk.updateMany({ where: { riskEventId: id }, data: { riskEventId: null } });

      await writeAuditLog(
        {
          userId,
          action: AuditAction.DELETE,
          entityType: 'RiskEvent',
          entityId: id,
          previousValues: { title: existing.title, type: existing.type },
          newValues: {
            deletedAt: deletedAt.toISOString(),
            clearedRiskEventIdFromRisks: clearedRisks.count,
          },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }
}

export const riskEventService = new RiskEventService();
