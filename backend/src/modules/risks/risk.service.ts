import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import {
  riskRepository,
  mitigationPlanRepository,
  computeRiskLevel,
} from './risk.repository.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { notificationService } from '../notifications/notification.service.js';
import type {
  CreateRiskInput,
  UpdateRiskInput,
  CreateMitigationPlanInput,
  UpdateMitigationPlanInput,
} from './risk.dto.js';
import { RiskLevel } from '../../generated/prisma/client.js';

export class RiskService {
  async createRisk(dto: CreateRiskInput, userId: string, ipAddress?: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: dto.projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const component = await prisma.cosoComponent.findUnique({
      where: { id: dto.componentId },
      select: { id: true },
    });
    if (!component) throw AppError.notFound('Componente no encontrado');

    const riskLevel = computeRiskLevel(dto.probability, dto.impact);

    const risk = await riskRepository.create({
      projectId: dto.projectId,
      componentId: dto.componentId,
      description: dto.description,
      probability: dto.probability,
      impact: dto.impact,
      riskLevel,
      category: dto.category,
      responsibleUserId: dto.responsibleUserId,
      status: dto.status,
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'Risk',
        entityId: risk.id,
        newValues: {
          description: dto.description,
          probability: dto.probability,
          impact: dto.impact,
          riskLevel,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    if (riskLevel === RiskLevel.CRITICO || riskLevel === RiskLevel.ALTO) {
      void this._notifyRiskCritical(risk.id, dto.projectId, dto.description, riskLevel);
    }

    return risk;
  }

  private async _notifyRiskCritical(
    riskId: string,
    projectId: string,
    description: string,
    level: RiskLevel,
  ) {
    try {
      const project = await prisma.auditProject.findUnique({
        where: { id: projectId },
        select: { managerId: true, supervisorId: true },
      });
      if (!project) return;

      const levelLabel = level === RiskLevel.CRITICO ? 'Crítico' : 'Alto';
      const title = `Riesgo ${levelLabel} identificado`;
      const shortDesc = description.length > 80 ? `${description.substring(0, 80)}…` : description;
      const message = `Se identificó un riesgo de nivel ${levelLabel}: "${shortDesc}"`;
      const metadata = { riskId, level };
      const io = getIO();
      const wsPayload = { riskId, level, description };

      const usersToNotify = [...new Set([project.managerId, project.supervisorId].filter(Boolean))] as string[];
      for (const uid of usersToNotify) {
        const notif = await notificationService.createForUser(uid, 'RISK_ALERT', title, message, metadata);
        io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
        io.to(`user:${uid}`).emit(WS_EVENTS.RISK_CRITICAL, wsPayload);
      }
    } catch {
      // Non-critical path
    }
  }

  async updateRisk(id: string, dto: UpdateRiskInput, userId: string, ipAddress?: string) {
    const existing = await riskRepository.findById(id);
    if (!existing) throw AppError.notFound('Riesgo no encontrado');

    // Optimistic locking: si cliente envió expectedVersion, verificar match
    if (dto.expectedVersion !== undefined &&
        (existing as { version?: number }).version !== undefined &&
        (existing as { version: number }).version !== dto.expectedVersion) {
      throw new AppError(
        'El riesgo fue modificado por otro usuario. Refresca la página y vuelve a intentar.',
        409,
        'STALE_VERSION',
      );
    }

    if (dto.componentId && dto.componentId !== existing.componentId) {
      const component = await prisma.cosoComponent.findUnique({
        where: { id: dto.componentId },
        select: { id: true },
      });
      if (!component) throw AppError.notFound('Componente no encontrado');
    }

    const probability = dto.probability ?? existing.probability;
    const impact = dto.impact ?? existing.impact;
    const riskLevel: RiskLevel =
      dto.probability !== undefined || dto.impact !== undefined
        ? computeRiskLevel(probability, impact)
        : existing.riskLevel;

    const updateData: Parameters<typeof riskRepository.update>[1] = {};
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.componentId !== undefined) updateData.componentId = dto.componentId;
    if (dto.probability !== undefined) updateData.probability = dto.probability;
    if (dto.impact !== undefined) updateData.impact = dto.impact;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.responsibleUserId !== undefined) updateData.responsibleUserId = dto.responsibleUserId;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (riskLevel !== existing.riskLevel) updateData.riskLevel = riskLevel;

    const risk = await riskRepository.update(id, updateData);

    if (Object.keys(updateData).length > 0) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entityType: 'Risk',
          entityId: id,
          previousValues: {
            description: existing.description,
            probability: existing.probability,
            impact: existing.impact,
            riskLevel: existing.riskLevel,
            status: existing.status,
          },
          newValues: JSON.parse(JSON.stringify(updateData)),
          ipAddress: ipAddress ?? null,
        },
      });
    }

    const levelEscalated =
      riskLevel !== existing.riskLevel &&
      (riskLevel === RiskLevel.CRITICO || riskLevel === RiskLevel.ALTO);
    if (levelEscalated) {
      void this._notifyRiskCritical(id, existing.projectId, existing.description, riskLevel);
    }

    return risk;
  }

  async deleteRisk(id: string, userId: string, ipAddress?: string) {
    const existing = await riskRepository.findById(id);
    if (!existing) throw AppError.notFound('Riesgo no encontrado');

    await riskRepository.softDelete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'Risk',
        entityId: id,
        previousValues: { description: existing.description, riskLevel: existing.riskLevel },
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      },
    });
  }

  async findRisks(params: Parameters<typeof riskRepository.findAll>[0]) {
    return riskRepository.findAll(params);
  }

  async findById(id: string, userId?: string, role?: string) {
    const risk = await riskRepository.findByIdDetailed(id);
    if (!risk) throw AppError.notFound('Riesgo no encontrado');
    if (userId && role) {
      await assertProjectAccess(risk.projectId, userId, role);
    }
    return risk;
  }

  async getProjectMatrix(projectId: string) {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const cells = await riskRepository.matrixSummary(projectId);
    return { projectId: project.id, projectName: project.name, cells };
  }

  async addMitigationPlan(
    riskId: string,
    dto: CreateMitigationPlanInput,
    userId: string,
    ipAddress?: string,
  ) {
    const risk = await riskRepository.findById(riskId);
    if (!risk) throw AppError.notFound('Riesgo no encontrado');

    const plan = await mitigationPlanRepository.create({
      riskId,
      proposedActions: dto.proposedActions,
      responsibleUserId: dto.responsibleUserId,
      deadline: dto.deadline,
      expectedResidualRisk: dto.expectedResidualRisk,
      followUpStatus: dto.followUpStatus,
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'MitigationPlan',
        entityId: plan.id,
        newValues: { riskId, proposedActions: dto.proposedActions },
        ipAddress: ipAddress ?? null,
      },
    });

    return plan;
  }

  async updateMitigationPlan(
    id: string,
    dto: UpdateMitigationPlanInput,
    userId: string,
    ipAddress?: string,
  ) {
    const existing = await mitigationPlanRepository.findById(id);
    if (!existing) throw AppError.notFound('Plan de mitigación no encontrado');

    const plan = await mitigationPlanRepository.update(id, dto);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'MitigationPlan',
        entityId: id,
        previousValues: {
          proposedActions: existing.proposedActions,
          followUpStatus: existing.followUpStatus,
        },
        newValues: JSON.parse(JSON.stringify(dto)),
        ipAddress: ipAddress ?? null,
      },
    });

    return plan;
  }

  async deleteMitigationPlan(id: string, userId: string, ipAddress?: string) {
    const existing = await mitigationPlanRepository.findById(id);
    if (!existing) throw AppError.notFound('Plan de mitigación no encontrado');

    await mitigationPlanRepository.delete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'MitigationPlan',
        entityId: id,
        previousValues: { proposedActions: existing.proposedActions },
        ipAddress: ipAddress ?? null,
      },
    });
  }
}

export const riskService = new RiskService();
