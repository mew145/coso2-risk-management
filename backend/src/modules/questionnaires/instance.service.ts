import { prisma } from '../../config/prisma.js';
import { ApprovalStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { notificationService } from '../notifications/notification.service.js';
import { expertService } from '../expert/expert.service.js';
import { logger } from '../../shared/utils/logger.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import type {
  CreateInstanceInput,
  UpdateResponseInput,
  InstanceQueryInput,
} from './instance.dto.js';
import { AuditAction } from '../../generated/prisma/client.js';

const VALID_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  [ApprovalStatus.EN_PROGRESO]: [ApprovalStatus.PENDIENTE_REVISION],
  [ApprovalStatus.PENDIENTE_REVISION]: [ApprovalStatus.OBSERVADO, ApprovalStatus.PENDIENTE_APROBACION],
  [ApprovalStatus.OBSERVADO]: [ApprovalStatus.EN_PROGRESO],
  [ApprovalStatus.PENDIENTE_APROBACION]: [ApprovalStatus.APROBADO, ApprovalStatus.OBSERVADO],
  [ApprovalStatus.APROBADO]: [],
};

interface FactorRow {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  orderIndex: number;
  componentId: string;
  parentId: string | null;
}

interface InstanceFactorNode {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  orderIndex: number;
  children: InstanceFactorNode[];
  questions: Array<{
    id: string;
    text: string;
    orderIndex: number;
    subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
    response: {
      id: string;
      designAnswer: string | null;
      complianceScore: number | null;
      workPaperRef: string | null;
      doneBy: string | null;
      subChecks: Record<string, boolean>;
    } | null;
  }>;
}

type AuditLogInput = {
  userId: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  previousValues?: object;
  newValues?: object;
  ipAddress?: string | null;
};

export class InstanceService {
  // ── Refactoring 1: Extract Method ──────────────────────────────────────────
  // The auditLog.create block was duplicated in createInstance, upsertResponse,
  // and changeInstanceStatus. Extracted to eliminate the repetition.
  private async _writeAuditLog(data: AuditLogInput) {
    await prisma.auditLog.create({
      data: {
        userId: data.userId,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId,
        previousValues: data.previousValues ?? undefined,
        newValues: data.newValues ?? undefined,
        ipAddress: data.ipAddress ?? null,
      },
    });
  }

  async createInstance(dto: CreateInstanceInput, userId: string, ipAddress?: string) {
    const [project, template, auditor] = await Promise.all([
      prisma.auditProject.findUnique({ where: { id: dto.projectId } }),
      prisma.questionnaireTemplate.findUnique({ where: { id: dto.templateId } }),
      prisma.user.findUnique({ where: { id: dto.auditorId } }),
    ]);

    if (!project) throw AppError.notFound('Proyecto no encontrado');
    if (!template) throw AppError.notFound('Cuestionario no encontrado');
    if (!auditor) throw AppError.notFound('Auditor no encontrado');

    const existing = await prisma.questionnaireInstance.findFirst({
      where: { projectId: dto.projectId, templateId: dto.templateId, auditorId: dto.auditorId, deletedAt: null },
    });

    if (existing) {
      throw AppError.badRequest('Ya existe una instancia para este auditor/cuestionario en el proyecto');
    }

    const instance = await prisma.questionnaireInstance.create({
      data: {
        projectId: dto.projectId,
        templateId: dto.templateId,
        auditorId: dto.auditorId,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      },
    });

    await this._writeAuditLog({
      userId,
      action: AuditAction.CREATE,
      entityType: 'QuestionnaireInstance',
      entityId: instance.id,
      newValues: {
        projectId: dto.projectId,
        templateId: dto.templateId,
        auditorId: dto.auditorId,
        status: instance.status,
        dueDate: instance.dueDate?.toISOString() ?? null,
      },
      ipAddress,
    });

    void this._notifyAssignment(
      instance.id,
      dto.auditorId,
      dto.projectId,
      template.name,
      project.name ?? '',
    );

    return instance;
  }

  private async _notifyAssignment(
    instanceId: string,
    auditorId: string,
    projectId: string,
    templateName: string,
    projectName: string,
  ) {
    try {
      const title = 'Cuestionario asignado';
      const message = `Se te asignó el cuestionario "${templateName}" en el proyecto "${projectName}"`;
      const metadata = { instanceId, projectId };
      const notif = await notificationService.createForUser(auditorId, 'ASSIGNMENT', title, message, metadata);
      const io = getIO();
      io.to(`user:${auditorId}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
    } catch {
      // Non-critical path
    }
  }

  async listInstances(filters: InstanceQueryInput) {
    const { cursor, limit, ...filterFields } = filters;

    const where: Record<string, unknown> = { deletedAt: null };
    if (filterFields.projectId) where.projectId = filterFields.projectId;
    if (filterFields.auditorId) where.auditorId = filterFields.auditorId;
    if (filterFields.templateId) where.templateId = filterFields.templateId;
    if (filterFields.status) where.status = filterFields.status;

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [instances, totalCount] = await Promise.all([
      prisma.questionnaireInstance.findMany({
        where,
        ...cursorArgs,
        select: {
          id: true,
          projectId: true,
          templateId: true,
          auditorId: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          template: { select: { formCode: true, name: true } },
          project: {
            select: {
              id: true,
              name: true,
              client: { select: { businessName: true } },
            },
          },
        },
      }),
      prisma.questionnaireInstance.count({ where }),
    ]);

    // Batch progress queries — avoid N+1
    const instanceIds = instances.map((i) => i.id);
    const uniqueTemplateIds = [...new Set(instances.map((i) => i.templateId))];

    const [answeredGroups, totalCounts] = await Promise.all([
      prisma.questionResponse.groupBy({
        by: ['instanceId'],
        where: { instanceId: { in: instanceIds } },
        _count: { id: true },
      }),
      Promise.all(
        uniqueTemplateIds.map(async (tId) => ({
          templateId: tId,
          count: await prisma.mainQuestion.count({
            where: { factor: { component: { templateId: tId } } },
          }),
        })),
      ),
    ]);

    const answeredMap = new Map(answeredGroups.map((g) => [g.instanceId, g._count.id]));
    const totalMap = new Map(totalCounts.map((t) => [t.templateId, t.count]));

    const pageItems = instances.map((ins) => ({
      id: ins.id,
      projectId: ins.projectId,
      templateId: ins.templateId,
      auditorId: ins.auditorId,
      status: ins.status,
      createdAt: ins.createdAt,
      updatedAt: ins.updatedAt,
      template: ins.template,
      project: ins.project,
      progress: {
        answered: answeredMap.get(ins.id) ?? 0,
        total: totalMap.get(ins.templateId) ?? 0,
      },
    }));

    return buildPaginatedResult(pageItems, limit, totalCount);
  }

  // ── Refactoring 2: Extract Method ──────────────────────────────────────────
  // getInstanceDetail original tenía ~153 líneas. La construcción del árbol
  // Factor→Question→Response se extrajo aquí para reducir la longitud del
  // método público y separar la responsabilidad de transformación de datos.
  private _buildComponentTree(
    components: Array<{ id: string; name: string; orderIndex: number }>,
    factors: FactorRow[],
    questions: Array<{
      id: string;
      text: string;
      orderIndex: number;
      factorId: string;
      subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
    }>,
    responses: Array<{
      id: string;
      mainQuestionId: string;
      designAnswer: string | null;
      complianceScore: number | null;
      workPaperRef: string | null;
      doneBy: string | null;
      subChecks: Array<{ subQuestionId: string; isChecked: boolean }>;
    }>,
  ) {
    const responseByQuestion = new Map<string, (typeof responses)[number]>();
    for (const r of responses) responseByQuestion.set(r.mainQuestionId, r);

    const questionsByFactor = new Map<string, InstanceFactorNode['questions']>();
    for (const q of questions) {
      const r = responseByQuestion.get(q.id);
      const subChecks: Record<string, boolean> = {};
      if (r) for (const c of r.subChecks) subChecks[c.subQuestionId] = c.isChecked;
      const arr = questionsByFactor.get(q.factorId) ?? [];
      arr.push({
        id: q.id,
        text: q.text,
        orderIndex: q.orderIndex,
        subQuestions: q.subQuestions,
        response: r
          ? {
              id: r.id,
              designAnswer: r.designAnswer,
              complianceScore: r.complianceScore,
              workPaperRef: r.workPaperRef,
              doneBy: r.doneBy,
              subChecks,
            }
          : null,
      });
      questionsByFactor.set(q.factorId, arr);
    }

    const nodeById = new Map<string, InstanceFactorNode>();
    for (const f of factors) {
      nodeById.set(f.id, {
        id: f.id,
        name: f.name,
        code: f.code,
        optimalScore: f.optimalScore,
        orderIndex: f.orderIndex,
        children: [],
        questions: questionsByFactor.get(f.id) ?? [],
      });
    }

    const rootsByComponent = new Map<string, InstanceFactorNode[]>();
    for (const f of factors) {
      const node = nodeById.get(f.id)!;
      if (f.parentId) {
        const parent = nodeById.get(f.parentId);
        if (parent) parent.children.push(node);
      } else {
        const arr = rootsByComponent.get(f.componentId) ?? [];
        arr.push(node);
        rootsByComponent.set(f.componentId, arr);
      }
    }

    return components.map((c) => ({
      id: c.id,
      name: c.name,
      orderIndex: c.orderIndex,
      factors: rootsByComponent.get(c.id) ?? [],
    }));
  }

  async getInstanceDetail(id: string, userId?: string, role?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({
      where: { id },
      select: {
        id: true,
        projectId: true,
        templateId: true,
        auditorId: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        template: { select: { id: true, formCode: true, name: true, description: true } },
        project: {
          select: {
            id: true,
            name: true,
            client: { select: { businessName: true } },
          },
        },
      },
    });

    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    // Tenancy: auditor de otro proyecto no puede leer
    if (userId && role) {
      await assertProjectAccess(instance.projectId, userId, role);
    }

    const components = await prisma.cosoComponent.findMany({
      where: { templateId: instance.templateId },
      orderBy: { orderIndex: 'asc' },
      select: { id: true, name: true, orderIndex: true },
    });

    const componentIds = components.map((c) => c.id);

    const factors = (await prisma.factor.findMany({
      where: { componentId: { in: componentIds } },
      orderBy: { orderIndex: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        optimalScore: true,
        orderIndex: true,
        componentId: true,
        parentId: true,
      },
    })) as FactorRow[];

    const factorIds = factors.map((f) => f.id);

    const questions = await prisma.mainQuestion.findMany({
      where: { factorId: { in: factorIds } },
      orderBy: { orderIndex: 'asc' },
      select: {
        id: true,
        text: true,
        orderIndex: true,
        factorId: true,
        subQuestions: {
          orderBy: { orderIndex: 'asc' },
          select: { id: true, text: true, orderIndex: true },
        },
      },
    });

    const responses = await prisma.questionResponse.findMany({
      where: { instanceId: instance.id },
      select: {
        id: true,
        mainQuestionId: true,
        designAnswer: true,
        complianceScore: true,
        workPaperRef: true,
        doneBy: true,
        subChecks: { select: { subQuestionId: true, isChecked: true } },
      },
    });

    return {
      id: instance.id,
      projectId: instance.projectId,
      templateId: instance.templateId,
      auditorId: instance.auditorId,
      status: instance.status,
      createdAt: instance.createdAt,
      updatedAt: instance.updatedAt,
      template: instance.template,
      project: instance.project,
      progress: { answered: responses.length, total: questions.length },
      components: this._buildComponentTree(components, factors, questions, responses),
    };
  }

  async upsertResponse(
    instanceId: string,
    mainQuestionId: string,
    dto: UpdateResponseInput,
    userId: string,
    ipAddress?: string,
  ) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    if (instance.status === ApprovalStatus.APROBADO) {
      throw AppError.badRequest('La instancia está aprobada y no puede modificarse');
    }

    const question = await prisma.mainQuestion.findUnique({ where: { id: mainQuestionId } });
    if (!question) throw AppError.notFound('Pregunta no encontrada');

    const response = await prisma.questionResponse.upsert({
      where: { instanceId_mainQuestionId: { instanceId, mainQuestionId } },
      create: {
        instanceId,
        mainQuestionId,
        designAnswer: dto.designAnswer ?? null,
        complianceScore: dto.complianceScore ?? null,
        workPaperRef: dto.workPaperRef ?? null,
        doneBy: dto.doneBy ?? null,
      },
      update: {
        designAnswer: dto.designAnswer ?? null,
        complianceScore: dto.complianceScore ?? null,
        workPaperRef: dto.workPaperRef ?? null,
        doneBy: dto.doneBy ?? null,
      },
    });

    if (dto.subChecks && dto.subChecks.length > 0) {
      await Promise.all(
        dto.subChecks.map((sc) =>
          prisma.subQuestionCheck.upsert({
            where: { responseId_subQuestionId: { responseId: response.id, subQuestionId: sc.subQuestionId } },
            create: { responseId: response.id, subQuestionId: sc.subQuestionId, isChecked: sc.isChecked },
            update: { isChecked: sc.isChecked },
          }),
        ),
      );
    }

    await this._writeAuditLog({
      userId,
      action: AuditAction.UPDATE,
      entityType: 'QuestionResponse',
      entityId: response.id,
      newValues: {
        instanceId,
        mainQuestionId,
        designAnswer: response.designAnswer,
        complianceScore: response.complianceScore,
      },
      ipAddress,
    });

    const subChecks = await prisma.subQuestionCheck.findMany({
      where: { responseId: response.id },
      select: { subQuestionId: true, isChecked: true },
    });

    const subChecksMap: Record<string, boolean> = {};
    for (const c of subChecks) subChecksMap[c.subQuestionId] = c.isChecked;

    return {
      id: response.id,
      designAnswer: response.designAnswer,
      complianceScore: response.complianceScore,
      workPaperRef: response.workPaperRef,
      doneBy: response.doneBy,
      subChecks: subChecksMap,
    };
  }

  async getTransitions(instanceId: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    const transitions = await prisma.workflowTransition.findMany({
      where: { instanceId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        comment: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true } },
      },
    });

    return transitions;
  }

  async changeInstanceStatus(id: string, newStatus: ApprovalStatus, userId: string, ipAddress?: string, comment?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    const currentStatus = instance.status;
    const allowed = VALID_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(newStatus)) {
      throw AppError.badRequest(
        `Transición de estado inválida: no se puede pasar de ${currentStatus} a ${newStatus}`,
      );
    }

    const updated = await prisma.questionnaireInstance.update({
      where: { id },
      data: { status: newStatus },
    });

    await prisma.workflowTransition.create({
      data: {
        instanceId: id,
        projectId: instance.projectId,
        fromStatus: currentStatus,
        toStatus: newStatus,
        userId,
        comment: comment ?? null,
      },
    });

    await this._writeAuditLog({
      userId,
      action: AuditAction.UPDATE,
      entityType: 'QuestionnaireInstance',
      entityId: id,
      previousValues: { status: currentStatus },
      newValues: { status: newStatus, comment: comment ?? null },
      ipAddress,
    });

    void this._notifyStatusChange(id, instance.auditorId, instance.projectId, currentStatus, newStatus);

    // Auto-diagnose al aprobar: encolar job en BullMQ (no bloquea request thread).
    // Si BullMQ falla, fallback a ejecución inline (degradación grácil).
    if (newStatus === ApprovalStatus.APROBADO) {
      void this._enqueueDiagnose(id, userId);
    }

    return updated;
  }

  private async _enqueueDiagnose(instanceId: string, userId: string): Promise<void> {
    try {
      // Import dinámico para evitar circular con jobs/queue
      const { getDiagnoseQueue } = await import('../../jobs/queue.js');
      await getDiagnoseQueue().add(
        'compute',
        { instanceId, userId },
        { jobId: `diagnose:${instanceId}` }, // idempotency: no duplicar para misma instance
      );
      logger.info('auto-diagnose: enqueued', { instanceId });
    } catch (err) {
      logger.warn('auto-diagnose: enqueue failed, falling back to inline', {
        instanceId,
        error: err instanceof Error ? err.message : String(err),
      });
      void this._autoDiagnose(instanceId, userId);
    }
  }

  private async _autoDiagnose(instanceId: string, userId: string): Promise<void> {
    try {
      await expertService.computeDiagnosis(instanceId, userId);
      logger.info('auto-diagnose: computed', { instanceId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('auto-diagnose: failed', { instanceId, error: msg });
      // Notificar al manager del proyecto de la falla para acción manual
      try {
        const inst = await prisma.questionnaireInstance.findUnique({
          where: { id: instanceId },
          select: { projectId: true, project: { select: { managerId: true, name: true } } },
        });
        if (inst?.project?.managerId) {
          await notificationService.createForUser(
            inst.project.managerId,
            'DIAGNOSIS_FAILED',
            'Diagnóstico automático falló',
            `No se pudo generar el diagnóstico para una instancia del proyecto "${inst.project.name}". Ejecútelo manualmente.`,
            { instanceId, error: msg },
          );
        }
      } catch {
        // ignore
      }
    }
  }

  private async _notifyStatusChange(
    instanceId: string,
    auditorId: string,
    projectId: string,
    fromStatus: ApprovalStatus,
    toStatus: ApprovalStatus,
  ) {
    const STATUS_LABELS: Record<ApprovalStatus, string> = {
      EN_PROGRESO: 'En Progreso',
      PENDIENTE_REVISION: 'Pendiente Revisión',
      OBSERVADO: 'Observado',
      PENDIENTE_APROBACION: 'Pendiente Aprobación',
      APROBADO: 'Aprobado',
    };

    try {
      const project = await prisma.auditProject.findUnique({
        where: { id: projectId },
        select: { managerId: true, name: true },
      });

      const title = 'Estado de cuestionario actualizado';
      const message = `Estado cambiado a: ${STATUS_LABELS[toStatus]}`;
      const metadata = { instanceId, fromStatus, toStatus };

      const io = getIO();
      const wsPayload = { instanceId, fromStatus, toStatus };

      // Always notify the auditor
      const auditorNotif = await notificationService.createForUser(auditorId, 'WORKFLOW_TRANSITION', title, message, metadata);
      io.to(`user:${auditorId}`).emit(WS_EVENTS.NOTIFICATION_NEW, auditorNotif);
      io.to(`user:${auditorId}`).emit(WS_EVENTS.WORKFLOW_TRANSITION, wsPayload);

      // Also notify the project manager if different from auditor
      if (project?.managerId && project.managerId !== auditorId) {
        const managerNotif = await notificationService.createForUser(project.managerId, 'WORKFLOW_TRANSITION', title, message, metadata);
        io.to(`user:${project.managerId}`).emit(WS_EVENTS.NOTIFICATION_NEW, managerNotif);
        io.to(`user:${project.managerId}`).emit(WS_EVENTS.WORKFLOW_TRANSITION, wsPayload);
      }
    } catch {
      // Non-critical path — don't fail the main operation
    }
  }

  async updateDueDate(id: string, dueDate: Date | null, userId: string, ipAddress?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    const updated = await prisma.questionnaireInstance.update({
      where: { id },
      data: { dueDate },
    });

    await this._writeAuditLog({
      userId,
      action: AuditAction.UPDATE,
      entityType: 'QuestionnaireInstance',
      entityId: id,
      previousValues: { dueDate: instance.dueDate?.toISOString() ?? null },
      newValues: { dueDate: dueDate?.toISOString() ?? null },
      ipAddress,
    });

    return updated;
  }

  async softDeleteInstance(id: string, userId: string, ipAddress?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    if (instance.status === ApprovalStatus.APROBADO) {
      throw AppError.badRequest('No se puede eliminar una instancia aprobada');
    }

    await prisma.questionnaireInstance.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await this._writeAuditLog({
      userId,
      action: AuditAction.DELETE,
      entityType: 'QuestionnaireInstance',
      entityId: id,
      previousValues: {
        projectId: instance.projectId,
        templateId: instance.templateId,
        auditorId: instance.auditorId,
        status: instance.status,
      },
      ipAddress,
    });
  }
}

export const instanceService = new InstanceService();
