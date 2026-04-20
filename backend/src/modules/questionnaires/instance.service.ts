import { prisma } from '../../config/prisma.js';
import { ApprovalStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import type {
  CreateInstanceInput,
  UpdateResponseInput,
  InstanceQueryInput,
} from './instance.dto.js';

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

export class InstanceService {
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
      where: { projectId: dto.projectId, templateId: dto.templateId, auditorId: dto.auditorId },
    });

    if (existing) {
      throw AppError.badRequest('Ya existe una instancia para este auditor/cuestionario en el proyecto');
    }

    const instance = await prisma.questionnaireInstance.create({
      data: {
        projectId: dto.projectId,
        templateId: dto.templateId,
        auditorId: dto.auditorId,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'QuestionnaireInstance',
        entityId: instance.id,
        newValues: {
          projectId: dto.projectId,
          templateId: dto.templateId,
          auditorId: dto.auditorId,
          status: instance.status,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    return instance;
  }

  async listInstances(filters: InstanceQueryInput) {
    const where: Record<string, unknown> = {};
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.auditorId) where.auditorId = filters.auditorId;
    if (filters.templateId) where.templateId = filters.templateId;
    if (filters.status) where.status = filters.status;

    const instances = await prisma.questionnaireInstance.findMany({
      where,
      orderBy: { createdAt: 'desc' },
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
    });

    const items = await Promise.all(
      instances.map(async (ins) => {
        const [answered, total] = await Promise.all([
          prisma.questionResponse.count({ where: { instanceId: ins.id } }),
          prisma.mainQuestion.count({
            where: { factor: { component: { templateId: ins.templateId } } },
          }),
        ]);
        return {
          id: ins.id,
          projectId: ins.projectId,
          templateId: ins.templateId,
          auditorId: ins.auditorId,
          status: ins.status,
          createdAt: ins.createdAt,
          updatedAt: ins.updatedAt,
          template: ins.template,
          project: ins.project,
          progress: { answered, total },
        };
      }),
    );

    return { items };
  }

  async getInstanceDetail(id: string) {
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

    if (!instance) throw AppError.notFound('Instancia no encontrada');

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

    const componentTree = components.map((c) => ({
      id: c.id,
      name: c.name,
      orderIndex: c.orderIndex,
      factors: rootsByComponent.get(c.id) ?? [],
    }));

    const total = questions.length;
    const answered = responses.length;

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
      progress: { answered, total },
      components: componentTree,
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
    if (!instance) throw AppError.notFound('Instancia no encontrada');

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

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'QuestionResponse',
        entityId: response.id,
        newValues: {
          instanceId,
          mainQuestionId,
          designAnswer: response.designAnswer,
          complianceScore: response.complianceScore,
        },
        ipAddress: ipAddress ?? null,
      },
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

  async changeInstanceStatus(id: string, newStatus: ApprovalStatus, userId: string, ipAddress?: string) {
    const instance = await prisma.questionnaireInstance.findUnique({ where: { id } });
    if (!instance) throw AppError.notFound('Instancia no encontrada');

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
      },
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE',
        entityType: 'QuestionnaireInstance',
        entityId: id,
        previousValues: { status: currentStatus },
        newValues: { status: newStatus },
        ipAddress: ipAddress ?? null,
      },
    });

    return updated;
  }
}

export const instanceService = new InstanceService();
