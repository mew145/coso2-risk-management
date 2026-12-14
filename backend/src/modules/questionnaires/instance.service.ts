import { prisma } from '../../config/prisma.js';
import { ApprovalStatus, ProjectStatus, ReportStage } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { getIO } from '../../websocket/socket.js';
import { WS_EVENTS } from '../../websocket/events.js';
import { notificationService } from '../notifications/notification.service.js';
import { expertService } from '../expert/expert.service.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.service.js';
import { deriveDeficiencyType, DEFAULT_CGR_CONFIG } from '../expert/engine/cgr-engine.js';
import type { DeficiencyType as CGRDeficiencyTypeStr } from '../expert/engine/cgr-engine.js';
import { DeficiencyType } from '../../generated/prisma/client.js';
import { logger } from '../../shared/utils/logger.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { thresholdForEscala } from '../reports/cgr-project-cpo.js';
import {
  construirPlanilla,
  leerPlanilla,
  validarFilas,
  type ControlPlanilla,
  type Escala,
} from './instance-excel.js';
import type {
  CreateInstanceInput,
  UpdateResponseInput,
  InstanceQueryInput,
} from './instance.dto.js';
import { AuditAction } from '../../generated/prisma/client.js';

const VALID_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  [ApprovalStatus.EN_PROGRESO]: [ApprovalStatus.PENDIENTE_REVISION],
  [ApprovalStatus.PENDIENTE_REVISION]: [ApprovalStatus.OBSERVADO, ApprovalStatus.PENDIENTE_APROBACION],
  // OBSERVADO → PENDIENTE_REVISION: el auditor reenvía tras subsanar observaciones
  [ApprovalStatus.OBSERVADO]: [ApprovalStatus.EN_PROGRESO, ApprovalStatus.PENDIENTE_REVISION],
  [ApprovalStatus.PENDIENTE_APROBACION]: [ApprovalStatus.APROBADO, ApprovalStatus.OBSERVADO],
  [ApprovalStatus.APROBADO]: [],
};

/** Estados en los que las respuestas son editables (resto: solo lectura). */
const WRITABLE_STATUSES: ApprovalStatus[] = [ApprovalStatus.EN_PROGRESO, ApprovalStatus.OBSERVADO];

/** Etapas del ciclo de informe que congelan la evaluación (no se escribe ni se reabre). */
const LOCKED_REPORT_STAGES: ReportStage[] = [ReportStage.INFORME_FINAL, ReportStage.ENTREGADO];

const APPROVAL_STATUS_LABEL: Record<ApprovalStatus, string> = {
  EN_PROGRESO: 'En progreso',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pendiente de aprobación',
  APROBADO: 'Aprobado',
};

/** Cuántos números de control incompletos se listan en el mensaje de error. */
const INCOMPLETE_PREVIEW = 5;

export interface IncompleteControl {
  mainQuestionId: string;
  numero: string;
  motivo: 'SIN_DISENO' | 'SIN_EFICACIA' | 'EFICACIA_INVALIDA' | 'NA_SIN_JUSTIFICACION';
}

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
    numero: string | null;
    seccion: string | null;
    subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
    response: {
      id: string;
      designAnswer: string | null;
      complianceScore: number | null;
      workPaperRef: string | null;
      workPaperRefDesign: string | null;
      naJustification: string | null;
      doneBy: string | null;
      complianceTests: { aplicaron?: string; comoSeLlevaron?: string; quienRealizo?: string } | null;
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
  reason?: string;
  metadata?: object;
};

export class InstanceService {
  // ── Refactoring 1: Extract Method ──────────────────────────────────────────
  // The auditLog.create block was duplicated in createInstance, upsertResponse,
  // and changeInstanceStatus. Extracted to eliminate the repetition.
  // `tx` → el AuditLog se escribe dentro de la transacción de la mutación (atomicidad).
  private async _writeAuditLog(data: AuditLogInput, tx?: Prisma.TransactionClient) {
    await writeAuditLog({
      userId: data.userId,
      action: data.action,
      entityType: data.entityType,
      entityId: data.entityId,
      previousValues: data.previousValues ?? undefined,
      newValues: data.newValues ?? undefined,
      ipAddress: data.ipAddress ?? null,
      reason: data.reason,
      metadata: data.metadata,
    }, { tx });
  }

  /**
   * Las respuestas solo se escriben en EN_PROGRESO u OBSERVADO, y nunca si el
   * proyecto está CERRADO o el informe ya está en INFORME_FINAL/ENTREGADO.
   */
  private async _assertResponsesWritable(instance: { status: ApprovalStatus; projectId: string }) {
    if (instance.status === ApprovalStatus.APROBADO) {
      throw AppError.badRequest('La instancia está aprobada y no puede modificarse');
    }
    if (!WRITABLE_STATUSES.includes(instance.status)) {
      throw AppError.badRequest(
        `La instancia está en estado "${APPROVAL_STATUS_LABEL[instance.status]}"; ` +
        'solo se puede responder en "En progreso" u "Observado"',
      );
    }
    const project = await prisma.auditProject.findUnique({
      where: { id: instance.projectId },
      select: { status: true, reportStage: true },
    });
    if (project?.status === ProjectStatus.CERRADO) {
      throw AppError.badRequest('El proyecto está cerrado; las respuestas no pueden modificarse');
    }
    if (project && LOCKED_REPORT_STAGES.includes(project.reportStage)) {
      throw AppError.badRequest(
        'El informe del proyecto ya está en etapa final o entregado; las respuestas no pueden modificarse',
      );
    }
  }

  /**
   * G/CE-018 v2 p. 49-50: todos los controles deben calificarse salvo N/A, y los
   * N/A requieren justificación. Retorna los controles incompletos (en orden).
   */
  async findIncompleteControls(instanceId: string, templateId: string): Promise<IncompleteControl[]> {
    const [tmpl, questions, responses] = await Promise.all([
      prisma.questionnaireTemplate.findUnique({ where: { id: templateId }, select: { escala: true } }),
      prisma.mainQuestion.findMany({
        where: { factor: { component: { templateId } } },
        orderBy: [
          { factor: { component: { orderIndex: 'asc' } } },
          { factor: { orderIndex: 'asc' } },
          { orderIndex: 'asc' },
        ],
        select: { id: true, numero: true },
      }),
      prisma.questionResponse.findMany({
        where: { instanceId },
        select: { mainQuestionId: true, designAnswer: true, complianceScore: true, naJustification: true },
      }),
    ]);
    const binaria = tmpl?.escala === 'BINARIA';
    const byQ = new Map(responses.map((r) => [r.mainQuestionId, r]));
    const out: IncompleteControl[] = [];
    questions.forEach((q, idx) => {
      const numero = q.numero ?? String(idx + 1);
      const r = byQ.get(q.id);
      if (!r || !r.designAnswer) {
        out.push({ mainQuestionId: q.id, numero, motivo: 'SIN_DISENO' });
      } else if (r.designAnswer === 'NA') {
        if (!r.naJustification?.trim()) out.push({ mainQuestionId: q.id, numero, motivo: 'NA_SIN_JUSTIFICACION' });
      } else if (r.complianceScore == null) {
        out.push({ mainQuestionId: q.id, numero, motivo: 'SIN_EFICACIA' });
      } else if (binaria && r.complianceScore !== 0 && r.complianceScore !== 1) {
        out.push({ mainQuestionId: q.id, numero, motivo: 'EFICACIA_INVALIDA' });
      }
    });
    return out;
  }

  private async _assertComplete(instanceId: string, templateId: string) {
    const incomplete = await this.findIncompleteControls(instanceId, templateId);
    if (incomplete.length === 0) return;
    const preview = incomplete.slice(0, INCOMPLETE_PREVIEW).map((c) => c.numero).join(', ');
    const more = incomplete.length > INCOMPLETE_PREVIEW ? ', …' : '';
    throw AppError.badRequest(
      `No se puede enviar a revisión: ${incomplete.length} control(es) sin calificar o con N/A sin justificar ` +
      `(${preview}${more}). Todos los controles deben calificarse, excepto los no aplicables, que requieren justificación.`,
      'INCOMPLETE_INSTANCE',
    );
  }

  async createInstance(dto: CreateInstanceInput, userId: string, role: string, ipAddress?: string) {
    await assertProjectAccess(dto.projectId, userId, role);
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

    // "Supervisado por" (Tabla Nº 3): SUPERVISOR/GERENTE asignado al proyecto; default = supervisor del proyecto
    const supervisorId = dto.supervisorId ?? project.supervisorId;
    if (dto.supervisorId) {
      const [sup, assignment] = await Promise.all([
        prisma.user.findUnique({ where: { id: dto.supervisorId }, select: { id: true, role: true, deletedAt: true } }),
        prisma.auditProject.findFirst({
          where: {
            id: dto.projectId,
            OR: [
              { managerId: dto.supervisorId },
              { supervisorId: dto.supervisorId },
              { auditors: { some: { auditorId: dto.supervisorId } } },
            ],
          },
          select: { id: true },
        }),
      ]);
      if (!sup || sup.deletedAt) throw AppError.notFound('Supervisor no encontrado');
      if (sup.role !== 'SUPERVISOR' && sup.role !== 'GERENTE') {
        throw AppError.badRequest('El supervisor de la instancia debe tener rol Supervisor o Gerente');
      }
      if (!assignment) {
        throw AppError.badRequest('El supervisor indicado no está asignado al proyecto');
      }
    }

    const instance = await prisma.$transaction(async (tx) => {
      const instance = await tx.questionnaireInstance.create({
        data: {
          projectId: dto.projectId,
          templateId: dto.templateId,
          auditorId: dto.auditorId,
          supervisorId,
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
          supervisorId,
          status: instance.status,
          dueDate: instance.dueDate?.toISOString() ?? null,
        },
        ipAddress,
      }, tx);
      return instance;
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

  async listInstances(filters: InstanceQueryInput, userId: string, role: string) {
    const { cursor, limit, ...filterFields } = filters;

    const where: Record<string, unknown> = { deletedAt: null };
    // Tenancy: roles no globales solo ven instancias de proyectos asignados
    const allowedIds = await accessibleProjectIds(userId, role);
    if (filterFields.projectId) {
      if (allowedIds !== null && !allowedIds.includes(filterFields.projectId)) {
        return buildPaginatedResult([], limit, 0);
      }
      where.projectId = filterFields.projectId;
    } else if (allowedIds !== null) {
      where.projectId = { in: allowedIds };
    }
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
          supervisorId: true,
          status: true,
          dueDate: true,
          reopenedAt: true,
          createdAt: true,
          updatedAt: true,
          template: { select: { formCode: true, name: true, escala: true } },
          project: {
            select: {
              id: true,
              name: true,
              supervisorId: true,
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
    const userMap = await this._usersById(
      instances
        .flatMap((i) => [i.auditorId, i.supervisorId ?? i.project?.supervisorId])
        .filter((x): x is string => !!x),
    );

    const pageItems = instances.map((ins) => ({
      id: ins.id,
      projectId: ins.projectId,
      templateId: ins.templateId,
      auditorId: ins.auditorId,
      supervisorId: ins.supervisorId,
      status: ins.status,
      dueDate: ins.dueDate,
      reopenedAt: ins.reopenedAt,
      createdAt: ins.createdAt,
      updatedAt: ins.updatedAt,
      template: ins.template,
      project: ins.project,
      auditor: userMap.get(ins.auditorId) ?? null,
      // Instancias legacy sin supervisorId → supervisor del proyecto
      supervisor: userMap.get(ins.supervisorId ?? ins.project?.supervisorId ?? '') ?? null,
      progress: {
        answered: answeredMap.get(ins.id) ?? 0,
        total: totalMap.get(ins.templateId) ?? 0,
      },
    }));

    return buildPaginatedResult(pageItems, limit, totalCount);
  }

  private async _usersById(ids: string[]) {
    const unique = [...new Set(ids)];
    const map = new Map<string, { id: string; fullName: string; email: string }>();
    if (unique.length === 0) return map;
    const users = await prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true, email: true },
    });
    for (const u of users ?? []) map.set(u.id, u);
    return map;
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
      numero: string | null;
      seccion: string | null;
      factorId: string;
      subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
    }>,
    responses: Array<{
      id: string;
      mainQuestionId: string;
      designAnswer: string | null;
      complianceScore: number | null;
      workPaperRef: string | null;
      workPaperRefDesign: string | null;
      naJustification: string | null;
      doneBy: string | null;
      complianceTests?: unknown;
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
        numero: q.numero,
        seccion: q.seccion,
        subQuestions: q.subQuestions,
        response: r
          ? {
              id: r.id,
              designAnswer: r.designAnswer,
              complianceScore: r.complianceScore,
              workPaperRef: r.workPaperRef,
              workPaperRefDesign: r.workPaperRefDesign,
              naJustification: r.naJustification,
              doneBy: r.doneBy,
              complianceTests: (r.complianceTests ?? null) as
                | { aplicaron?: string; comoSeLlevaron?: string; quienRealizo?: string }
                | null,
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
        supervisorId: true,
        status: true,
        dueDate: true,
        reopenedAt: true,
        reopenedById: true,
        reopenReason: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        template: { select: { id: true, formCode: true, name: true, description: true, escala: true, version: true } },
        project: {
          select: {
            id: true,
            name: true,
            status: true,
            reportStage: true,
            supervisorId: true,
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
        numero: true,
        seccion: true,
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
        workPaperRefDesign: true,
        naJustification: true,
        doneBy: true,
        complianceTests: true,
        subChecks: { select: { subQuestionId: true, isChecked: true } },
      },
    });

    const userMap = await this._usersById(
      [instance.auditorId, instance.supervisorId ?? instance.project?.supervisorId, instance.reopenedById].filter(
        (x): x is string => !!x,
      ),
    );

    return {
      id: instance.id,
      projectId: instance.projectId,
      templateId: instance.templateId,
      auditorId: instance.auditorId,
      supervisorId: instance.supervisorId,
      status: instance.status,
      dueDate: instance.dueDate,
      reopenedAt: instance.reopenedAt,
      reopenReason: instance.reopenReason,
      reopenedBy: instance.reopenedById ? (userMap.get(instance.reopenedById) ?? null) : null,
      createdAt: instance.createdAt,
      updatedAt: instance.updatedAt,
      template: instance.template,
      project: instance.project,
      auditor: userMap.get(instance.auditorId) ?? null,
      // Instancias legacy sin supervisorId → supervisor del proyecto
      supervisor: userMap.get(instance.supervisorId ?? instance.project?.supervisorId ?? '') ?? null,
      progress: { answered: responses.length, total: questions.length },
      components: this._buildComponentTree(components, factors, questions, responses),
    };
  }

  async upsertResponse(
    instanceId: string,
    mainQuestionId: string,
    dto: UpdateResponseInput,
    userId: string,
    role: string,
    ipAddress?: string,
  ) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');

    // Tenancy: acceso al proyecto + un AUDITOR solo responde su propia instancia
    await assertProjectAccess(instance.projectId, userId, role);
    if (role === 'AUDITOR' && instance.auditorId !== userId) {
      throw AppError.forbidden('Solo el auditor asignado puede responder esta instancia');
    }

    await this._assertResponsesWritable(instance);

    // G/CE-018 v2 p. 50: los controles N/A requieren explicar la razón en papeles de trabajo
    if (dto.designAnswer === 'NA' && !dto.naJustification?.trim()) {
      throw AppError.badRequest(
        'Debe registrar la justificación de por qué el control no es aplicable (N/A)',
        'NA_JUSTIFICATION_REQUIRED',
      );
    }

    const question = await prisma.mainQuestion.findUnique({
      where: { id: mainQuestionId },
      select: { id: true, factor: { select: { component: { select: { templateId: true } } } } },
    });
    if (!question) throw AppError.notFound('Pregunta no encontrada');
    if (question.factor?.component?.templateId !== instance.templateId) {
      throw AppError.badRequest('La pregunta no pertenece al cuestionario de esta instancia');
    }

    // G/CE-018 v2 §5.16.2 f): en cuestionarios v2 la eficacia es exclusivamente 0 ó 1
    const tmpl = await prisma.questionnaireTemplate.findUnique({ where: { id: instance.templateId }, select: { escala: true } });
    if (tmpl?.escala === 'BINARIA' && dto.complianceScore != null && dto.complianceScore !== 0 && dto.complianceScore !== 1) {
      throw AppError.badRequest('En el cuestionario G/CE-018 v2 la eficacia del control solo puede ser 0 (no funciona) o 1 (funciona)');
    }

    if (dto.subChecks && dto.subChecks.length > 0) {
      const subIds = [...new Set(dto.subChecks.map((sc) => sc.subQuestionId))];
      const validSubs = await prisma.subQuestion.count({
        where: { id: { in: subIds }, mainQuestionId },
      });
      if (validSubs !== subIds.length) {
        throw AppError.badRequest('Uno o más sub-criterios no pertenecen a la pregunta indicada');
      }
    }

    // Threshold CGR per-component (G/CE-018 v2 Tabla Nº 5). Lee config del componente
    // que aloja a la pregunta; si no hay, usa default global (3).
    const cgrConfig = await prisma.fuzzyEngineConfig.findFirst({
      where: { component: { factors: { some: { questions: { some: { id: mainQuestionId } } } } } },
      select: { cgrBinaryThreshold: true },
    });
    // Plantillas G/CE-018 v2 (BINARIA): eficacia 0/1 ⇒ umbral 1; CE/18 anteriores: config (default 3)
    const threshold = thresholdForEscala(tmpl?.escala, cgrConfig?.cgrBinaryThreshold ?? DEFAULT_CGR_CONFIG.binaryThreshold);
    const derivedTypeStr = deriveDeficiencyType(
      dto.designAnswer ?? null,
      dto.complianceScore ?? null,
      threshold,
    );
    const derivedType: DeficiencyType | null = derivedTypeStr
      ? (DeficiencyType[derivedTypeStr as CGRDeficiencyTypeStr] ?? null)
      : null;

    // complianceTests: undefined = no tocar; null = limpiar (DB null); object = setear.
    // Para Json? Prisma acepta `null` para SQL NULL en versiones recientes.
    const complianceTestsForCreate =
      dto.complianceTests === undefined || dto.complianceTests === null
        ? undefined
        : (dto.complianceTests as unknown as object);
    const complianceTestsForUpdate =
      dto.complianceTests === undefined
        ? undefined
        : dto.complianceTests === null
          ? null
          : (dto.complianceTests as unknown as object);

    // La justificación N/A solo se conserva cuando el control es N/A
    const naJustification = dto.designAnswer === 'NA' ? (dto.naJustification?.trim() || null) : null;

    // Atomicidad: respuesta + sub-criterios + AuditLog en una sola transacción.
    const { response, subChecks } = await prisma.$transaction(async (tx) => {
      const previous = await tx.questionResponse.findUnique({
        where: { instanceId_mainQuestionId: { instanceId, mainQuestionId } },
        select: {
          designAnswer: true,
          complianceScore: true,
          workPaperRefDesign: true,
          workPaperRef: true,
          naJustification: true,
        },
      });

      const response = await tx.questionResponse.upsert({
        where: { instanceId_mainQuestionId: { instanceId, mainQuestionId } },
        create: {
          instanceId,
          mainQuestionId,
          designAnswer: dto.designAnswer ?? null,
          complianceScore: dto.complianceScore ?? null,
          workPaperRef: dto.workPaperRef ?? null,
          workPaperRefDesign: dto.workPaperRefDesign ?? null,
          naJustification: naJustification,
          doneBy: dto.doneBy ?? null,
          deficiencyType: derivedType,
          ...(complianceTestsForCreate !== undefined ? { complianceTests: complianceTestsForCreate } : {}),
        },
        update: {
          designAnswer: dto.designAnswer ?? null,
          complianceScore: dto.complianceScore ?? null,
          workPaperRef: dto.workPaperRef ?? null,
          workPaperRefDesign: dto.workPaperRefDesign ?? null,
          naJustification: naJustification,
          doneBy: dto.doneBy ?? null,
          deficiencyType: derivedType,
          ...(complianceTestsForUpdate !== undefined ? { complianceTests: complianceTestsForUpdate as object } : {}),
        },
      });

      if (dto.subChecks && dto.subChecks.length > 0) {
        for (const sc of dto.subChecks) {
          await tx.subQuestionCheck.upsert({
            where: { responseId_subQuestionId: { responseId: response.id, subQuestionId: sc.subQuestionId } },
            create: { responseId: response.id, subQuestionId: sc.subQuestionId, isChecked: sc.isChecked },
            update: { isChecked: sc.isChecked },
          });
        }
      }

      await this._writeAuditLog({
        userId,
        action: AuditAction.UPDATE,
        entityType: 'QuestionResponse',
        entityId: response.id,
        previousValues: previous ?? undefined,
        newValues: {
          instanceId,
          mainQuestionId,
          designAnswer: response.designAnswer,
          complianceScore: response.complianceScore,
          workPaperRefDesign: response.workPaperRefDesign,
          workPaperRef: response.workPaperRef,
          naJustification: response.naJustification,
        },
        ipAddress,
      }, tx);

      const subChecks = await tx.subQuestionCheck.findMany({
        where: { responseId: response.id },
        select: { subQuestionId: true, isChecked: true },
      });
      return { response, subChecks };
    });

    const subChecksMap: Record<string, boolean> = {};
    for (const c of subChecks) subChecksMap[c.subQuestionId] = c.isChecked;

    return {
      id: response.id,
      designAnswer: response.designAnswer,
      complianceScore: response.complianceScore,
      workPaperRef: response.workPaperRef,
      workPaperRefDesign: response.workPaperRefDesign,
      naJustification: response.naJustification,
      doneBy: response.doneBy,
      complianceTests: (response.complianceTests ?? null) as
        | { aplicaron?: string; comoSeLlevaron?: string; quienRealizo?: string }
        | null,
      subChecks: subChecksMap,
    };
  }

  // ─── Planilla Excel (hechos iniciales del sistema experto) ──────────────────

  /** Controles del formulario de la instancia, ordenados como el cuestionario, con su respuesta actual. */
  private async _controlesPlanilla(instanceId: string, templateId: string) {
    const questions = await prisma.mainQuestion.findMany({
      where: { factor: { component: { templateId } } },
      select: {
        id: true,
        text: true,
        numero: true,
        seccion: true,
        factor: { select: { name: true, code: true, componentId: true, component: { select: { name: true } } } },
        responses: {
          where: { instanceId },
          select: {
            designAnswer: true,
            complianceScore: true,
            workPaperRefDesign: true,
            workPaperRef: true,
            naJustification: true,
          },
        },
      },
      orderBy: [
        { factor: { component: { orderIndex: 'asc' } } },
        { factor: { orderIndex: 'asc' } },
        { orderIndex: 'asc' },
      ],
    });
    return questions;
  }

  /** Descarga la planilla del formulario para completarla fuera de línea. */
  async exportResponsesTemplate(instanceId: string, userId: string, role: string) {
    const instance = await prisma.questionnaireInstance.findUnique({
      where: { id: instanceId },
      select: {
        id: true,
        deletedAt: true,
        projectId: true,
        templateId: true,
        template: { select: { formCode: true, name: true, escala: true } },
        project: { select: { name: true } },
      },
    });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

    const questions = await this._controlesPlanilla(instanceId, instance.templateId);
    const controles: ControlPlanilla[] = questions.map((q) => {
      const r = q.responses[0];
      return {
        id: q.id,
        componente: q.factor.component.name,
        factor: q.factor.code ? `${q.factor.code} ${q.factor.name}` : q.factor.name,
        numero: q.numero,
        seccion: q.seccion,
        control: q.text,
        designAnswer: r?.designAnswer ?? null,
        complianceScore: r?.complianceScore ?? null,
        workPaperRefDesign: r?.workPaperRefDesign ?? null,
        workPaperRef: r?.workPaperRef ?? null,
        naJustification: r?.naJustification ?? null,
      };
    });
    const buffer = await construirPlanilla(
      {
        formulario: `${instance.template.formCode} — ${instance.template.name}`,
        proyecto: instance.project.name,
        escala: (instance.template.escala === 'ESCALA_0_5' ? 'ESCALA_0_5' : 'BINARIA') as Escala,
      },
      controles,
    );
    return { buffer, filename: `planilla-${instance.template.formCode}-${instanceId.slice(0, 8)}.xlsx` };
  }

  /**
   * Importa respuestas desde la planilla Excel. Valida TODAS las filas antes de escribir
   * (todo o nada); cada respuesta modificada deja su AuditLog en la misma transacción.
   */
  async importResponsesFromExcel(
    instanceId: string,
    buffer: Buffer,
    userId: string,
    role: string,
    ipAddress?: string,
  ) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);
    if (role === 'AUDITOR' && instance.auditorId !== userId) {
      throw AppError.forbidden('Solo el auditor asignado puede responder esta instancia');
    }
    await this._assertResponsesWritable(instance);

    let filas: Awaited<ReturnType<typeof leerPlanilla>>;
    try {
      filas = await leerPlanilla(buffer);
    } catch (err) {
      throw AppError.badRequest((err as Error).message, 'PLANILLA_INVALIDA');
    }

    const tmpl = await prisma.questionnaireTemplate.findUnique({
      where: { id: instance.templateId },
      select: { escala: true },
    });
    const escala: Escala = tmpl?.escala === 'ESCALA_0_5' ? 'ESCALA_0_5' : 'BINARIA';
    const questions = await this._controlesPlanilla(instanceId, instance.templateId);
    const byId = new Map(questions.map((q) => [q.id, q]));

    const { respuestas, errores, omitidas } = validarFilas(filas, {
      controlesValidos: new Set(byId.keys()),
      escala,
    });
    if (errores.length > 0) {
      const err = AppError.badRequest(
        `La planilla tiene ${errores.length} fila(s) con errores; no se importó ninguna respuesta`,
        'PLANILLA_CON_ERRORES',
      ) as AppError & { errors: Array<{ field: string; code: string; message: string }> };
      err.errors = errores.slice(0, 50).map((e) => ({ field: `Fila ${e.fila}`, code: 'FILA_INVALIDA', message: e.mensaje }));
      throw err;
    }

    // Umbral de eficacia por componente (igual que upsertResponse)
    const componentIds = [...new Set(questions.map((q) => q.factor.componentId))];
    const configs = await prisma.fuzzyEngineConfig.findMany({
      where: { componentId: { in: componentIds } },
      select: { componentId: true, cgrBinaryThreshold: true },
    });
    const thrByComp = new Map(configs.map((c) => [c.componentId, c.cgrBinaryThreshold]));

    const igual = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
    const cambios = respuestas.filter((r) => {
      const prev = byId.get(r.mainQuestionId)?.responses[0];
      return !(
        prev &&
        igual(prev.designAnswer, r.designAnswer) &&
        igual(prev.complianceScore, r.complianceScore) &&
        igual(prev.workPaperRefDesign, r.workPaperRefDesign) &&
        igual(prev.workPaperRef, r.workPaperRef) &&
        igual(prev.naJustification, r.naJustification)
      );
    });

    if (cambios.length > 0) {
      await prisma.$transaction(
        async (tx) => {
          for (const r of cambios) {
            const q = byId.get(r.mainQuestionId)!;
            const threshold = thresholdForEscala(
              tmpl?.escala,
              thrByComp.get(q.factor.componentId) ?? DEFAULT_CGR_CONFIG.binaryThreshold,
            );
            const tipo = deriveDeficiencyType(r.designAnswer, r.complianceScore, threshold);
            const deficiencyType = tipo ? (DeficiencyType[tipo as CGRDeficiencyTypeStr] ?? null) : null;
            const data = {
              designAnswer: r.designAnswer,
              complianceScore: r.complianceScore,
              workPaperRefDesign: r.workPaperRefDesign,
              workPaperRef: r.workPaperRef,
              naJustification: r.naJustification,
              deficiencyType,
            };
            const response = await tx.questionResponse.upsert({
              where: { instanceId_mainQuestionId: { instanceId, mainQuestionId: r.mainQuestionId } },
              create: { instanceId, mainQuestionId: r.mainQuestionId, ...data },
              update: data,
            });
            await this._writeAuditLog(
              {
                userId,
                action: AuditAction.UPDATE,
                entityType: 'QuestionResponse',
                entityId: response.id,
                previousValues: q.responses[0] ?? undefined,
                newValues: { instanceId, mainQuestionId: r.mainQuestionId, ...data },
                ipAddress,
                reason: 'Importación desde planilla Excel',
              },
              tx,
            );
          }
        },
        { timeout: 120_000 },
      );
      await invalidateDashboardCache(instance.projectId);
    }

    return {
      filasLeidas: filas.length,
      actualizadas: cambios.length,
      sinCambios: respuestas.length - cambios.length,
      omitidas,
    };
  }

  async getTransitions(instanceId: string, userId: string, role: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id: instanceId } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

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

  async changeInstanceStatus(
    id: string,
    newStatus: ApprovalStatus,
    userId: string,
    role: string,
    ipAddress?: string,
    comment?: string,
  ) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

    const currentStatus = instance.status;
    const allowed = VALID_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(newStatus)) {
      throw AppError.badRequest(
        `Transición de estado inválida: no se puede pasar de ${currentStatus} a ${newStatus}`,
      );
    }

    // AUDITOR: solo envía a revisión (desde EN_PROGRESO u OBSERVADO) su propia instancia.
    if (role === 'AUDITOR') {
      const isSubmit =
        newStatus === ApprovalStatus.PENDIENTE_REVISION &&
        (currentStatus === ApprovalStatus.EN_PROGRESO || currentStatus === ApprovalStatus.OBSERVADO);
      if (!isSubmit) {
        throw AppError.forbidden('El auditor solo puede enviar a revisión sus cuestionarios');
      }
      if (instance.auditorId !== userId) {
        throw AppError.forbidden('Solo el auditor asignado puede enviar esta instancia a revisión');
      }
    } else if (role !== 'ADMIN' && role !== 'GERENTE' && role !== 'SUPERVISOR') {
      throw AppError.forbidden('No tiene permisos para cambiar el estado de la instancia');
    }

    // Completitud (G/CE-018 v2 p. 49-50) antes de enviar a revisión
    if (newStatus === ApprovalStatus.PENDIENTE_REVISION) {
      await this._assertComplete(id, instance.templateId);
    }

    const transitionAction =
      newStatus === ApprovalStatus.APROBADO ? AuditAction.APPROVE
      : newStatus === ApprovalStatus.OBSERVADO ? AuditAction.REJECT
      : newStatus === ApprovalStatus.EN_PROGRESO ? AuditAction.RESTORE
      : AuditAction.UPDATE;

    // Update condicionado al estado previo + WorkflowTransition + AuditLog en una sola transacción
    const { updated, transitionId } = await prisma.$transaction(async (tx) => {
      const res = await tx.questionnaireInstance.updateMany({
        where: { id, status: currentStatus, deletedAt: null },
        data: { status: newStatus },
      });
      if (res.count === 0) {
        throw new AppError(
          'La instancia cambió de estado mientras procesaba la solicitud. Recargue e intente nuevamente.',
          409,
          'STALE_STATUS',
        );
      }
      const transition = await tx.workflowTransition.create({
        data: {
          instanceId: id,
          projectId: instance.projectId,
          fromStatus: currentStatus,
          toStatus: newStatus,
          userId,
          comment: comment ?? null,
        },
        select: { id: true },
      });
      const fresh = await tx.questionnaireInstance.findUnique({ where: { id } });

      await this._writeAuditLog({
        userId,
        action: transitionAction,
        entityType: 'QuestionnaireInstance',
        entityId: id,
        previousValues: { status: currentStatus },
        newValues: { status: newStatus },
        reason: comment,
        ipAddress,
      }, tx);

      return { updated: fresh, transitionId: transition.id };
    });

    // Post-commit: el estado de la instancia afecta progreso/cobertura del dashboard
    await invalidateDashboardCache(instance.projectId);

    void this._notifyStatusChange(id, instance.auditorId, instance.projectId, currentStatus, newStatus);

    // Auto-diagnose al aprobar: encolar job en BullMQ (no bloquea request thread).
    // Si BullMQ falla, fallback a ejecución inline (degradación grácil).
    if (newStatus === ApprovalStatus.APROBADO) {
      void this._enqueueDiagnose(id, userId, transitionId);
    }

    return updated;
  }

  /**
   * Reapertura excepcional de una instancia APROBADO (ISA 230 ¶16): documenta
   * motivo, quién y cuándo. Solo ADMIN; vuelve a OBSERVADO para corrección.
   */
  async reopenInstance(id: string, reason: string, userId: string, role: string, ipAddress?: string) {
    if (role !== 'ADMIN') {
      throw AppError.forbidden('Solo un administrador puede reabrir una instancia aprobada');
    }
    const trimmed = reason?.trim() ?? '';
    if (trimmed.length < 20) {
      throw AppError.badRequest('El motivo de reapertura debe tener al menos 20 caracteres');
    }

    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

    if (instance.status !== ApprovalStatus.APROBADO) {
      throw AppError.badRequest('Solo se puede reabrir una instancia en estado Aprobado');
    }

    const project = await prisma.auditProject.findUnique({
      where: { id: instance.projectId },
      select: { status: true, reportStage: true, supervisorId: true, name: true },
    });
    if (project?.status === ProjectStatus.CERRADO) {
      throw AppError.badRequest('No se puede reabrir una instancia de un proyecto cerrado');
    }
    if (project && LOCKED_REPORT_STAGES.includes(project.reportStage)) {
      throw AppError.badRequest(
        'No se puede reabrir: el informe del proyecto ya está en etapa Informe final o Entregado',
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.questionnaireInstance.updateMany({
        where: { id, status: ApprovalStatus.APROBADO, deletedAt: null },
        data: {
          status: ApprovalStatus.OBSERVADO,
          reopenedAt: now,
          reopenedById: userId,
          reopenReason: trimmed,
        },
      });
      if (res.count === 0) {
        throw new AppError(
          'La instancia cambió de estado mientras procesaba la solicitud. Recargue e intente nuevamente.',
          409,
          'STALE_STATUS',
        );
      }
      await tx.workflowTransition.create({
        data: {
          instanceId: id,
          projectId: instance.projectId,
          fromStatus: ApprovalStatus.APROBADO,
          toStatus: ApprovalStatus.OBSERVADO,
          userId,
          comment: trimmed,
        },
      });
      const fresh = await tx.questionnaireInstance.findUnique({ where: { id } });

      await this._writeAuditLog({
        userId,
        action: AuditAction.UPDATE,
        entityType: 'QuestionnaireInstance',
        entityId: id,
        previousValues: {
          status: instance.status,
          reopenedAt: instance.reopenedAt?.toISOString() ?? null,
          reopenedById: instance.reopenedById ?? null,
          reopenReason: instance.reopenReason ?? null,
        },
        newValues: {
          status: ApprovalStatus.OBSERVADO,
          reopenedAt: now.toISOString(),
          reopenedById: userId,
          reopenReason: trimmed,
        },
        reason: trimmed,
        metadata: { operation: 'REOPEN' },
        ipAddress,
      }, tx);
      return fresh;
    });

    await invalidateDashboardCache(instance.projectId);

    void this._notifyReopen(
      id,
      instance.auditorId,
      instance.supervisorId ?? project?.supervisorId ?? null,
      instance.projectId,
      project?.name ?? '',
      trimmed,
      userId,
    );

    return updated;
  }

  private async _notifyReopen(
    instanceId: string,
    auditorId: string,
    supervisorId: string | null,
    projectId: string,
    projectName: string,
    reason: string,
    actorId: string,
  ) {
    try {
      const title = 'Cuestionario reabierto';
      const message = `Se reabrió un cuestionario aprobado del proyecto "${projectName}". Motivo: ${reason}`;
      const metadata = { instanceId, projectId, fromStatus: 'APROBADO', toStatus: 'OBSERVADO' };
      const io = getIO();
      const recipients = [...new Set([auditorId, supervisorId].filter((x): x is string => !!x))].filter(
        (uid) => uid !== actorId,
      );
      for (const uid of recipients) {
        const notif = await notificationService.createForUser(uid, 'WORKFLOW_TRANSITION', title, message, metadata);
        io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
        io.to(`user:${uid}`).emit(WS_EVENTS.WORKFLOW_TRANSITION, {
          instanceId,
          fromStatus: 'APROBADO',
          toStatus: 'OBSERVADO',
        });
      }
    } catch {
      // Non-critical path
    }
  }

  private async _enqueueDiagnose(instanceId: string, userId: string, transitionId?: string): Promise<void> {
    try {
      // Import dinámico para evitar circular con jobs/queue
      const { getDiagnoseQueue } = await import('../../jobs/queue.js');
      await getDiagnoseQueue().add(
        'compute',
        { instanceId, userId },
        // idempotency por aprobación: una instancia reabierta y re-aprobada vuelve a diagnosticarse.
        // Sin ':' — BullMQ rechaza custom ids con ':' (salvo formato legacy de 3 partes).
        { jobId: `diagnose-${instanceId}-${transitionId ?? 'manual'}` },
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

  async updateDueDate(id: string, dueDate: Date | null, userId: string, role: string, ipAddress?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.questionnaireInstance.update({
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
      }, tx);

      return updated;
    });
  }

  async softDeleteInstance(id: string, userId: string, role: string, ipAddress?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance || instance.deletedAt) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(instance.projectId, userId, role);

    if (instance.status === ApprovalStatus.APROBADO) {
      throw AppError.badRequest('No se puede eliminar una instancia aprobada');
    }

    await prisma.$transaction(async (tx) => {
      await tx.questionnaireInstance.update({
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
      }, tx);
    });

    await invalidateDashboardCache(instance.projectId);
  }
}

export const instanceService = new InstanceService();
