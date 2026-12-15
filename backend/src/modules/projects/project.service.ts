import { prisma } from '../../config/prisma.js';
import { ApprovalStatus, ProjectStatus, ReportStage } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { projectRepository, type ProjectFilters } from './project.repository.js';
import type { CreateProjectInput, UpdateProjectInput, AssignTeamInput } from './project.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { notificationService } from '../notifications/notification.service.js';
import { dashboardService, invalidateDashboardCache } from '../dashboard/dashboard.service.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { assertDeficienciasCompletas } from '../deficiencies/deficiency.service.js';

const REPORT_STAGE_LABEL: Record<ReportStage, string> = {
  [ReportStage.PENDIENTE]: 'Pendiente',
  [ReportStage.EVALUACION_COMPLETA]: 'Evaluación completa',
  [ReportStage.INFORME_BORRADOR]: 'Informe borrador',
  [ReportStage.INFORME_REVISADO]: 'Informe revisado',
  [ReportStage.INFORME_FINAL]: 'Informe final',
  [ReportStage.ENTREGADO]: 'Entregado',
};

// Máquina de estados: mapa de transiciones válidas
const VALID_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  [ProjectStatus.PLANIFICACION]: [ProjectStatus.EN_PROGRESO],
  [ProjectStatus.EN_PROGRESO]: [ProjectStatus.EN_REVISION],
  [ProjectStatus.EN_REVISION]: [ProjectStatus.APROBADO, ProjectStatus.EN_PROGRESO],
  [ProjectStatus.APROBADO]: [ProjectStatus.CERRADO],
  [ProjectStatus.CERRADO]: [],
};

// CGR § 7.3 — máquina de estados del ciclo de Informe
const VALID_REPORT_STAGE_TRANSITIONS: Record<ReportStage, ReportStage[]> = {
  [ReportStage.PENDIENTE]: [ReportStage.EVALUACION_COMPLETA],
  [ReportStage.EVALUACION_COMPLETA]: [ReportStage.INFORME_BORRADOR],
  [ReportStage.INFORME_BORRADOR]: [ReportStage.INFORME_REVISADO, ReportStage.EVALUACION_COMPLETA],
  [ReportStage.INFORME_REVISADO]: [ReportStage.INFORME_FINAL, ReportStage.INFORME_BORRADOR],
  [ReportStage.INFORME_FINAL]: [ReportStage.ENTREGADO, ReportStage.INFORME_REVISADO],
  [ReportStage.ENTREGADO]: [],
};

/** Estados del proyecto que exigen el informe ENTREGADO (cierre del ciclo §7.3). */
const STATUS_REQUIRES_DELIVERED: ProjectStatus[] = [ProjectStatus.APROBADO, ProjectStatus.CERRADO];

const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  [ProjectStatus.PLANIFICACION]: 'Planificación',
  [ProjectStatus.EN_PROGRESO]: 'En progreso',
  [ProjectStatus.EN_REVISION]: 'En revisión',
  [ProjectStatus.APROBADO]: 'Aprobado',
  [ProjectStatus.CERRADO]: 'Cerrado',
};

function staleConflict(): AppError {
  return new AppError(
    'El proyecto cambió mientras procesaba la solicitud. Recargue e intente nuevamente.',
    409,
    'STALE_STATUS',
  );
}

export class ProjectService {
  async createProject(dto: CreateProjectInput, userId: string, ipAddress?: string) {
    return prisma.$transaction(async (tx) => {
      const project = await projectRepository.create(dto, tx);

      await writeAuditLog({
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
            fechaCorte: dto.fechaCorte ?? null,
            origenOrden: dto.origenOrden ?? null,
            categoriasObjetivos: dto.categoriasObjetivos ?? [],
            informesResponsabilidad: dto.informesResponsabilidad ?? [],
          },
          ipAddress: ipAddress ?? null,
        }, { tx });

      return project;
    });
  }

  async updateProject(id: string, dto: UpdateProjectInput, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    const previousValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};

    for (const key of ['name', 'scope', 'managerId', 'supervisorId', 'evaluationPeriodStart', 'evaluationPeriodEnd', 'strengths', 'paragraphEmphasis', 'fechaCorte', 'origenOrden', 'categoriasObjetivos', 'informesResponsabilidad'] as const) {
      if (dto[key] !== undefined && JSON.stringify(dto[key]) !== JSON.stringify((existing as Record<string, unknown>)[key])) {
        previousValues[key] = (existing as Record<string, unknown>)[key];
        newValues[key] = dto[key];
      }
    }
    if (dto.entityProfile !== undefined) {
      previousValues['entityProfile'] = (existing as Record<string, unknown>)['entityProfile'];
      newValues['entityProfile'] = dto.entityProfile;
    }

    const repoData = {
      ...dto,
      ...(dto.entityProfile !== undefined
        ? { entityProfile: dto.entityProfile === null ? null : (dto.entityProfile as unknown as Prisma.InputJsonValue) }
        : {}),
    };
    return prisma.$transaction(async (tx) => {
      const project = await projectRepository.update(id, repoData, tx);

      if (Object.keys(newValues).length > 0) {
        await writeAuditLog({
            userId,
            action: 'UPDATE',
            entityType: 'AuditProject',
            entityId: id,
            previousValues: previousValues as never,
            newValues: newValues as never,
            ipAddress: ipAddress ?? null,
          }, { tx });
      }

      return project;
    });
  }

  async changeReportStage(
    id: string,
    newStage: ReportStage,
    userId: string,
    ipAddress?: string,
    comment?: string,
    role?: string,
  ) {
    const existing = await projectRepository.findById(id);
    if (!existing) throw AppError.notFound('Proyecto no encontrado');
    // SUPERVISOR solo en proyectos asignados
    if (role) await assertProjectAccess(id, userId, role);

    const currentStage = (existing as { reportStage: ReportStage }).reportStage;
    const allowed = VALID_REPORT_STAGE_TRANSITIONS[currentStage] ?? [];
    if (!allowed.includes(newStage)) {
      throw AppError.badRequest(
        `Transición inválida del ciclo de informe: no se puede pasar de ${currentStage} a ${newStage}`,
      );
    }

    // §7.3 — Evaluación completa exige todas las instancias APROBADO con diagnóstico vigente
    if (currentStage === ReportStage.PENDIENTE && newStage === ReportStage.EVALUACION_COMPLETA) {
      await this._assertEvaluationComplete(id);
    }

    // Ciclo COSO — gating de coherencia: no aprobar Informe Final con
    // componentes incoherentes (débiles sin riesgos/deficiencias registrados).
    if (newStage === ReportStage.INFORME_FINAL) {
      // G/CE-018 v2 p. 83/87: cada deficiencia con sus 4 atributos y su recomendación
      await assertDeficienciasCompletas(id);
      const cycle = await dashboardService.getCosoCycle(id);
      if (cycle.resumen.aRevisar > 0) {
        throw AppError.badRequest(
          `No se puede aprobar el Informe Final: ${cycle.resumen.aRevisar} componente(s) con incoherencias del ciclo COSO ` +
          `(componentes débiles sin riesgos o deficiencias registrados). Revisa la pestaña "Ciclo COSO" del proyecto.`,
        );
      }
    }

    // Fecha oficial de emisión del informe (§7.2.1 c / §7.2.2 c):
    //  - INFORME_BORRADOR: se fija si aún no existe (fecha provisional del borrador).
    //  - INFORME_FINAL: se fija a ahora (fecha definitiva de emisión).
    const prevFecha = existing.fechaEmisionInforme ?? null;
    let fechaEmisionInforme: Date | undefined;
    if (newStage === ReportStage.INFORME_FINAL) fechaEmisionInforme = new Date();
    else if (newStage === ReportStage.INFORME_BORRADOR && !prevFecha) fechaEmisionInforme = new Date();

    const project = await prisma.$transaction(async (tx) => {
      const updated = await projectRepository.updateReportStage(
        id,
        newStage,
        currentStage,
        tx,
        fechaEmisionInforme ? { fechaEmisionInforme } : {},
      );
      if (!updated) throw staleConflict();

      // Trazabilidad — solo AuditLog (WorkflowTransition requiere instanceId FK)
      await writeAuditLog({
          userId,
          action: 'APPROVE',
          entityType: 'AuditProject',
          entityId: id,
          previousValues: {
            reportStage: currentStage,
            ...(fechaEmisionInforme ? { fechaEmisionInforme: prevFecha } : {}),
          },
          newValues: {
            reportStage: newStage,
            ...(fechaEmisionInforme ? { fechaEmisionInforme } : {}),
          },
          reason: comment,
          ipAddress: ipAddress ?? null,
        }, { tx });
      return updated;
    });

    // Post-commit: el ciclo de informe alimenta el dashboard (cgr / coso-cycle)
    await invalidateDashboardCache(id);

    // Notificar a manager + supervisor en hitos clave del ciclo de informe
    void this._notifyReportStage(id, currentStage, newStage, project.name, userId);

    return project;
  }

  /**
   * Notifica transición de ciclo de informe a manager + supervisor.
   * Path no-crítico: si falla, el cambio de etapa ya se persistió.
   */
  private async _notifyReportStage(
    projectId: string,
    fromStage: ReportStage,
    toStage: ReportStage,
    projectName: string,
    actorId: string,
  ) {
    // Solo hitos relevantes — evita ruido en transiciones intermedias
    const milestones: ReportStage[] = [
      ReportStage.INFORME_REVISADO,
      ReportStage.INFORME_FINAL,
      ReportStage.ENTREGADO,
    ];
    if (!milestones.includes(toStage)) return;

    try {
      const project = await prisma.auditProject.findUnique({
        where: { id: projectId },
        select: { managerId: true, supervisorId: true },
      });
      if (!project) return;

      const title = `Informe ${REPORT_STAGE_LABEL[toStage]}`;
      const message = `El informe del proyecto "${projectName}" pasó de ${REPORT_STAGE_LABEL[fromStage]} a ${REPORT_STAGE_LABEL[toStage]}.`;
      const metadata = { projectId, fromStage, toStage };
      const io = getIO();

      // No notificar al actor (ya sabe que hizo la transición)
      const recipients = [...new Set([project.managerId, project.supervisorId].filter(Boolean))]
        .filter((uid) => uid !== actorId) as string[];

      for (const uid of recipients) {
        const notif = await notificationService.createForUser(uid, 'REPORT_STAGE', title, message, metadata);
        io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
        io.to(`user:${uid}`).emit(WS_EVENTS.WORKFLOW_TRANSITION, { projectId, fromStage, toStage });
      }
    } catch {
      // Non-critical path
    }
  }

  /**
   * Gating PENDIENTE → EVALUACION_COMPLETA: todas las instancias vigentes del
   * proyecto APROBADO y con diagnóstico actual (supersededAt null).
   */
  private async _assertEvaluationComplete(projectId: string) {
    const instances = await projectRepository.findInstancesForGating(projectId);
    if (instances.length === 0) {
      throw AppError.badRequest(
        'No se puede marcar la evaluación como completa: el proyecto no tiene cuestionarios asignados',
      );
    }
    const notApproved = instances.filter((i) => i.status !== ApprovalStatus.APROBADO);
    if (notApproved.length > 0) {
      const codes = notApproved.slice(0, 5).map((i) => i.template.formCode).join(', ');
      throw AppError.badRequest(
        `No se puede marcar la evaluación como completa: ${notApproved.length} cuestionario(s) aún no aprobado(s) (${codes})`,
      );
    }
    const noDiagnosis = instances.filter((i) => i.diagnoses.length === 0);
    if (noDiagnosis.length > 0) {
      const codes = noDiagnosis.slice(0, 5).map((i) => i.template.formCode).join(', ');
      throw AppError.badRequest(
        `No se puede marcar la evaluación como completa: ${noDiagnosis.length} cuestionario(s) aprobado(s) sin diagnóstico vigente (${codes}). Ejecute el diagnóstico.`,
      );
    }
  }

  async changeProjectStatus(id: string, newStatus: ProjectStatus, userId: string, ipAddress?: string, role?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }
    if (role) await assertProjectAccess(id, userId, role);

    const currentStatus = existing.status;
    const allowedNext = VALID_TRANSITIONS[currentStatus] ?? [];

    if (!allowedNext.includes(newStatus)) {
      throw AppError.badRequest(
        `Transición de estado inválida: no se puede pasar de ${currentStatus} a ${newStatus}`,
      );
    }

    // Aprobar/cerrar el proyecto exige el informe entregado al cliente (§7.3)
    if (STATUS_REQUIRES_DELIVERED.includes(newStatus) && existing.reportStage !== ReportStage.ENTREGADO) {
      throw AppError.badRequest(
        `No se puede pasar el proyecto a "${PROJECT_STATUS_LABEL[newStatus]}": el informe debe estar en etapa ` +
        `"Entregado" (actual: ${REPORT_STAGE_LABEL[existing.reportStage]})`,
      );
    }

    const project = await prisma.$transaction(async (tx) => {
      const project = await projectRepository.updateStatus(id, newStatus, currentStatus, tx);
      if (!project) throw staleConflict();

      await writeAuditLog({
          userId,
          action: 'UPDATE',
          entityType: 'AuditProject',
          entityId: id,
          previousValues: { status: currentStatus },
          newValues: { status: newStatus },
          ipAddress: ipAddress ?? null,
        }, { tx });

      return project;
    });

    await invalidateDashboardCache(id);
    return project;
  }

  async assignTeam(id: string, dto: AssignTeamInput, userId: string, ipAddress?: string) {
    const existing = await projectRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Proyecto no encontrado');
    }

    return prisma.$transaction(async (tx) => {
      const project = await projectRepository.updateTeam(id, dto.managerId, dto.supervisorId, dto.auditorIds, tx);

      await writeAuditLog({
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
        }, { tx });

      return project;
    });
  }

  async findProjects(filters: ProjectFilters, cursor?: string, limit = 25, userId?: string, role?: string) {
    // Tenancy: roles no globales solo ven proyectos asignados
    const allowedProjectIds = userId && role ? await accessibleProjectIds(userId, role) : null;
    return projectRepository.findAll({ ...filters, allowedProjectIds }, cursor, limit);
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

    await prisma.$transaction(async (tx) => {
      await projectRepository.softDelete(id, tx);

      await writeAuditLog({
          userId,
          action: 'DELETE',
          entityType: 'AuditProject',
          entityId: id,
          previousValues: { name: existing.name, status: existing.status },
          newValues: { deletedAt: new Date().toISOString() },
          ipAddress: ipAddress ?? null,
        }, { tx });
    });
  }
}

export const projectService = new ProjectService();
