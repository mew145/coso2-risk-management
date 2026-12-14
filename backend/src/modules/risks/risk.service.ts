import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import {
  riskRepository,
  mitigationPlanRepository,
  computeRiskLevel,
  riskSelect,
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
import { RiskLevel, RiskNature, RiskOrigin, RiskResponseStrategy, AuditAction, ObjectiveCategory } from '../../generated/prisma/client.js';
import type { RebaselineInherentInput } from './risk.dto.js';
import { appetiteService } from '../appetite/appetite.service.js';

/** 409 de optimistic locking (forma/código estables: el frontend depende de STALE_VERSION). */
function staleRisk(): AppError {
  return new AppError(
    'El riesgo fue modificado por otro usuario. Refresca la página y vuelve a intentar.',
    409,
    'STALE_VERSION',
  );
}

export class RiskService {
  async createRisk(dto: CreateRiskInput, userId: string, ipAddress?: string, role?: string) {
    if (role) await assertProjectAccess(dto.projectId, userId, role);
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

    // Ciclo COSO: si deriva de una deficiencia, validar pertenencia al proyecto
    let sourceDeficiencyId: string | undefined;
    if (dto.sourceDeficiencyId) {
      const deficiency = await prisma.controlDeficiency.findFirst({
        where: { id: dto.sourceDeficiencyId, deletedAt: null },
        select: { id: true, componentId: true, instance: { select: { projectId: true } } },
      });
      if (!deficiency) throw AppError.notFound('Deficiencia origen no encontrada');
      if (deficiency.instance?.projectId !== dto.projectId) {
        throw AppError.badRequest('La deficiencia origen no pertenece al proyecto del riesgo');
      }
      sourceDeficiencyId = dto.sourceDeficiencyId;
    }
    const origin = (sourceDeficiencyId ? 'DERIVADO_DEFICIENCIA' : dto.origin) as
      | RiskOrigin
      | undefined;

    const data = {
      projectId: dto.projectId,
      componentId: dto.componentId,
      description: dto.description,
      probability: dto.probability,
      impact: dto.impact,
      riskLevel,
      nature: dto.nature as RiskNature | undefined,
      category: dto.category,
      responsibleUserId: dto.responsibleUserId,
      status: dto.status,
      origin,
      sourceDeficiencyId,
      // COSO ERM comp 4 — línea base inherente = P×I al crear (nunca queda null)
      inherentProbability: dto.probability,
      inherentImpact: dto.impact,
    };
    const auditInput = (riskId: string) => ({
      userId,
      action: AuditAction.CREATE,
      entityType: 'Risk',
      entityId: riskId,
      newValues: {
        description: dto.description,
        probability: dto.probability,
        impact: dto.impact,
        riskLevel,
        ...(sourceDeficiencyId ? { origin, sourceDeficiencyId } : {}),
      },
      ipAddress: ipAddress ?? null,
    });

    let risk: Awaited<ReturnType<typeof riskRepository.create>>;
    if (sourceDeficiencyId) {
      // Idempotencia SIN carrera: advisory lock por deficiencia dentro de la transacción
      // → dos "Generar riesgo" concurrentes se serializan y el segundo ve el primero (409).
      // (No hay índice único en sourceDeficiencyId; no se toca el schema.)
      const defId = sourceDeficiencyId;
      risk = await prisma
        .$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'risk-derived:' + defId}))`;
          const existing = await tx.risk.findFirst({
            where: { sourceDeficiencyId: defId, deletedAt: null },
            select: { id: true },
          });
          if (existing) throw AppError.conflict('Esta deficiencia ya tiene un riesgo derivado');
          const created = await tx.risk.create({ data, select: riskSelect });
          await writeAuditLog(auditInput(created.id), { tx });
          return created;
        })
        .catch((err: unknown) => {
          // Defensa en profundidad: si algún día existe un índice único → 409, no 500
          if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2002') {
            throw AppError.conflict('Esta deficiencia ya tiene un riesgo derivado');
          }
          throw err;
        });
    } else {
      risk = await prisma.$transaction(async (tx) => {
        const created = await tx.risk.create({ data, select: riskSelect });
        await writeAuditLog(auditInput(created.id), { tx });
        return created;
      });
    }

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

    // Fast-fail (la garantía real es el UPDATE condicional del repositorio)
    if (existing.version !== dto.expectedVersion) throw staleRisk();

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

    // COSO ERM — validar que objetivo/evento (si vienen) sean del mismo proyecto
    if (dto.objectiveId) await this._assertObjectiveInProject(dto.objectiveId, existing.projectId);
    if (dto.riskEventId) await this._assertRiskEventInProject(dto.riskEventId, existing.projectId);

    const updateData: Parameters<typeof riskRepository.update>[1] = {};
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.componentId !== undefined) updateData.componentId = dto.componentId;
    if (dto.probability !== undefined) updateData.probability = dto.probability;
    if (dto.impact !== undefined) updateData.impact = dto.impact;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.responsibleUserId !== undefined) updateData.responsibleUserId = dto.responsibleUserId;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.nature !== undefined) updateData.nature = dto.nature as RiskNature;
    // probability/impact afectan SOLO riskLevel (inherente vigente); inherent* es inmutable aquí
    if (riskLevel !== existing.riskLevel) updateData.riskLevel = riskLevel;

    // COSO ERM comp 5 + vínculos
    if (dto.responseStrategy !== undefined) updateData.responseStrategy = dto.responseStrategy as RiskResponseStrategy | null;
    if (dto.objectiveId !== undefined) updateData.objectiveId = dto.objectiveId ?? null;
    if (dto.riskEventId !== undefined) updateData.riskEventId = dto.riskEventId ?? null;

    // COSO ERM comp 4 — residual + residualLevel derivado (mismos umbrales computeRiskLevel)
    if (dto.residualProbability !== undefined) updateData.residualProbability = dto.residualProbability ?? null;
    if (dto.residualImpact !== undefined) updateData.residualImpact = dto.residualImpact ?? null;
    if (dto.residualProbability !== undefined || dto.residualImpact !== undefined) {
      const rp = dto.residualProbability ?? existing.residualProbability;
      const ri = dto.residualImpact ?? existing.residualImpact;
      updateData.residualLevel = rp != null && ri != null ? computeRiskLevel(rp, ri) : null;
    }

    // UPDATE condicional (WHERE version = expectedVersion): cierra la carrera TOCTOU.
    // Mutación + AuditLog atómicos: si la auditoría falla, el UPDATE se revierte.
    const risk = await prisma.$transaction(async (tx) => {
      const updated = await riskRepository.update(id, updateData, dto.expectedVersion, tx);
      if (!updated) throw staleRisk();

      if (Object.keys(updateData).length > 0) {
        await writeAuditLog(
          {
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
          { tx },
        );
      }
      return updated;
    });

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

    await prisma.$transaction(async (tx) => {
      await riskRepository.softDelete(id, tx);
      await writeAuditLog(
        {
          userId,
          action: 'DELETE',
          entityType: 'Risk',
          entityId: id,
          previousValues: { description: existing.description, riskLevel: existing.riskLevel },
          newValues: { deletedAt: new Date().toISOString() },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }

  // ── COSO ERM comp 4/5 — validaciones de pertenencia al proyecto ──
  // TOCTOU: la ventana lectura→write es aceptada (baja probabilidad e impacto). Sin locks.
  private async _assertObjectiveInProject(objectiveId: string, projectId: string) {
    const obj = await prisma.objective.findFirst({
      where: { id: objectiveId, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!obj) throw AppError.notFound('Objetivo no encontrado');
    if (obj.projectId !== projectId) throw AppError.badRequest('El objetivo no pertenece al proyecto del riesgo');
  }

  private async _assertRiskEventInProject(riskEventId: string, projectId: string) {
    const ev = await prisma.riskEvent.findFirst({
      where: { id: riskEventId, deletedAt: null },
      select: { id: true, projectId: true },
    });
    if (!ev) throw AppError.notFound('Evento no encontrado');
    if (ev.projectId !== projectId) throw AppError.badRequest('El evento no pertenece al proyecto del riesgo');
  }

  /**
   * COSO ERM — actualiza la línea base inherente a demanda (inmutable salvo esta acción).
   * Setea inherent* = probability/impact actuales. RBAC ADMIN/GERENTE en la ruta.
   */
  async rebaselineInherent(id: string, dto: RebaselineInherentInput, userId: string, ipAddress?: string) {
    const existing = await riskRepository.findById(id);
    if (!existing) throw AppError.notFound('Riesgo no encontrado');

    if (existing.version !== dto.expectedVersion) throw staleRisk();

    return prisma.$transaction(async (tx) => {
      const risk = await riskRepository.update(
        id,
        { inherentProbability: existing.probability, inherentImpact: existing.impact },
        dto.expectedVersion,
        tx,
      );
      if (!risk) throw staleRisk();

      await writeAuditLog(
        {
          userId,
          action: AuditAction.UPDATE,
          entityType: 'Risk',
          entityId: id,
          previousValues: { inherentProbability: existing.inherentProbability, inherentImpact: existing.inherentImpact },
          newValues: { inherentProbability: existing.probability, inherentImpact: existing.impact, rebaseline: true },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );

      return risk;
    });
  }

  /**
   * COSO ERM comp 4 — exposición POR RIESGO (Sprint 3).
   * residualScore usa inherente si aún no hay residual. withinTolerance compara
   * contra Objective.toleranceThreshold del objetivo vinculado (null si no aplica).
   * Los campos de apetito (categoryMax/appetite/withinAppetite) se calculan en Sprint 4.
   */
  async getExposure(id: string, userId?: string, role?: string) {
    const risk = await riskRepository.findById(id);
    if (!risk) throw AppError.notFound('Riesgo no encontrado');
    if (userId && role) await assertProjectAccess(risk.projectId, userId, role);

    const inherentScore = risk.probability * risk.impact;
    const residualScore =
      risk.residualProbability != null && risk.residualImpact != null
        ? risk.residualProbability * risk.residualImpact
        : inherentScore; // sin residual aún → usa inherente

    let toleranceThreshold: number | null = null;
    let category: ObjectiveCategory | null = null;
    if (risk.objectiveId) {
      const obj = await prisma.objective.findFirst({
        where: { id: risk.objectiveId, deletedAt: null },
        select: { toleranceThreshold: true, category: true },
      });
      toleranceThreshold = obj?.toleranceThreshold ?? null;
      category = obj?.category ?? null;
    }

    const withinTolerance = toleranceThreshold != null ? residualScore <= toleranceThreshold : null;

    // COSO ERM comp 8 — campos de apetito (lógica centralizada en appetite.service)
    const appetite = await appetiteService.getRiskAppetiteFields(risk.projectId, category);

    return {
      riskId: id,
      inherentScore,
      residualScore,
      toleranceThreshold,
      withinTolerance,
      categoryMaxResidualScore: appetite.categoryMaxResidualScore,
      appetiteMaxExposureScore: appetite.appetiteMaxExposureScore,
      withinAppetite: appetite.withinAppetite,
    };
  }

  async findRisks(params: Parameters<typeof riskRepository.findAll>[0], userId: string, role: string) {
    const projectIds = await accessibleProjectIds(userId, role);
    return riskRepository.findAll({ ...params, projectIds });
  }

  async findById(id: string, userId?: string, role?: string) {
    const risk = await riskRepository.findByIdDetailed(id);
    if (!risk) throw AppError.notFound('Riesgo no encontrado');
    if (userId && role) {
      await assertProjectAccess(risk.projectId, userId, role);
    }
    return risk;
  }

  async getProjectMatrix(projectId: string | undefined, userId: string, role: string) {
    // Sin projectId → matriz agregada de los proyectos accesibles (todos para ADMIN/GERENTE)
    if (!projectId) {
      const projectIds = await accessibleProjectIds(userId, role);
      const cells = await riskRepository.matrixSummary(undefined, projectIds);
      return {
        projectId: null,
        projectName: projectIds === null ? 'Todos los proyectos' : 'Mis proyectos',
        cells,
      };
    }

    await assertProjectAccess(projectId, userId, role);

    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const cells = await riskRepository.matrixSummary(projectId);
    return { projectId: project.id, projectName: project.name, cells };
  }

  /**
   * Ciclo COSO — sugiere (NO crea) un riesgo a partir de una deficiencia
   * significativa. El auditor edita P×I antes de confirmar (POST /risks).
   * P×I sugerido según significatividad (Tabla Nº 6):
   *   MUY_SIGNIFICATIVAS → 4×5 (CRÍTICO) · SIGNIFICATIVAS → 3×4 (ALTO) · NO → 2×3 (MEDIO)
   */
  async suggestRiskFromDeficiency(deficiencyId: string, userId: string, role: string) {
    const def = await prisma.controlDeficiency.findFirst({
      where: { id: deficiencyId, deletedAt: null },
      select: {
        id: true,
        componentId: true,
        significatividad: true,
        titulo: true,
        condicion: true,
        component: { select: { name: true } },
        instance: { select: { projectId: true } },
      },
    });
    if (!def) throw AppError.notFound('Deficiencia no encontrada');
    await assertProjectAccess(def.instance.projectId, userId, role);

    const PXI: Record<string, { probability: number; impact: number }> = {
      MUY_SIGNIFICATIVAS: { probability: 4, impact: 5 },
      SIGNIFICATIVAS: { probability: 3, impact: 4 },
      NO_SIGNIFICATIVAS: { probability: 2, impact: 3 },
    };
    const { probability, impact } = PXI[def.significatividad] ?? { probability: 3, impact: 3 };

    const existing = await riskRepository.findDerivedRisk(deficiencyId);

    return {
      alreadyDerived: !!existing,
      existingRiskId: existing?.id ?? null,
      suggestion: {
        projectId: def.instance.projectId,
        componentId: def.componentId,
        componentName: def.component.name,
        description: def.condicion?.trim() ? def.condicion : def.titulo,
        probability,
        impact,
        riskLevel: computeRiskLevel(probability, impact),
        nature: 'CONTROL' as const, // deficiencia de control existente
        origin: 'DERIVADO_DEFICIENCIA' as const,
        sourceDeficiencyId: def.id,
      },
    };
  }

  async addMitigationPlan(
    riskId: string,
    dto: CreateMitigationPlanInput,
    userId: string,
    ipAddress?: string,
  ) {
    const risk = await riskRepository.findById(riskId);
    if (!risk) throw AppError.notFound('Riesgo no encontrado');

    return prisma.$transaction(async (tx) => {
      const plan = await mitigationPlanRepository.create(
        {
          riskId,
          proposedActions: dto.proposedActions,
          responsibleUserId: dto.responsibleUserId,
          deadline: dto.deadline,
          expectedResidualRisk: dto.expectedResidualRisk,
          followUpStatus: dto.followUpStatus,
        },
        tx,
      );

      await writeAuditLog(
        {
          userId,
          action: 'CREATE',
          entityType: 'MitigationPlan',
          entityId: plan.id,
          newValues: { riskId, proposedActions: dto.proposedActions },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );

      return plan;
    });
  }

  async updateMitigationPlan(
    id: string,
    dto: UpdateMitigationPlanInput,
    userId: string,
    ipAddress?: string,
  ) {
    const existing = await mitigationPlanRepository.findById(id);
    if (!existing) throw AppError.notFound('Plan de mitigación no encontrado');

    return prisma.$transaction(async (tx) => {
      const plan = await mitigationPlanRepository.update(id, dto, tx);

      await writeAuditLog(
        {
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
        { tx },
      );

      return plan;
    });
  }

  async deleteMitigationPlan(id: string, userId: string, ipAddress?: string) {
    const existing = await mitigationPlanRepository.findById(id);
    if (!existing) throw AppError.notFound('Plan de mitigación no encontrado');

    await prisma.$transaction(async (tx) => {
      await mitigationPlanRepository.delete(id, tx);
      await writeAuditLog(
        {
          userId,
          action: 'DELETE',
          entityType: 'MitigationPlan',
          entityId: id,
          previousValues: { proposedActions: existing.proposedActions },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }
}

export const riskService = new RiskService();
