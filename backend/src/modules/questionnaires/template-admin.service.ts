import { prisma } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import type {
  CreateTemplateInput,
  UpdateTemplateInput,
  CreateComponentInput,
  UpdateComponentInput,
  CreateFactorInput,
  UpdateFactorInput,
  CreateQuestionInput,
  UpdateQuestionInput,
  CreateSubQuestionInput,
  UpdateSubQuestionInput,
} from './template-admin.dto.js';

/**
 * Autoría del catálogo COSO (templates) — CRUD de
 * Template → CosoComponent → Factor (árbol) → MainQuestion → SubQuestion.
 *
 * Reglas de integridad:
 * - No se puede modificar/eliminar estructura de un template que YA tiene instancias
 *   (rompería respuestas existentes). Bloquea con 409.
 * - Cada mutación deja AuditLog (requisito COSO).
 * - orderIndex se autoasigna (max+1) si no se envía.
 */

async function audit(
  userId: string,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  entityType: string,
  entityId: string,
  values: Record<string, unknown>,
  ipAddress: string | undefined,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await writeAuditLog({ userId, action, entityType, entityId, newValues: values, ipAddress }, { tx });
}

/** Bloquea cambios estructurales si el template tiene instancias. */
async function assertTemplateEditable(templateId: string): Promise<void> {
  const count = await prisma.questionnaireInstance.count({ where: { templateId, deletedAt: null } });
  if (count > 0) {
    throw new AppError(
      'No se puede modificar la estructura: el cuestionario ya tiene instancias respondidas. Cree una versión nueva.',
      409,
      'TEMPLATE_HAS_INSTANCES',
    );
  }
}

async function templateIdOfComponent(componentId: string): Promise<string> {
  const c = await prisma.cosoComponent.findUnique({ where: { id: componentId }, select: { templateId: true } });
  if (!c) throw AppError.notFound('Componente no encontrado');
  return c.templateId;
}

async function templateIdOfFactor(factorId: string): Promise<string> {
  const f = await prisma.factor.findUnique({
    where: { id: factorId },
    select: { component: { select: { templateId: true } } },
  });
  if (!f) throw AppError.notFound('Factor no encontrado');
  return f.component.templateId;
}

async function templateIdOfQuestion(questionId: string): Promise<string> {
  const q = await prisma.mainQuestion.findUnique({
    where: { id: questionId },
    select: { factor: { select: { component: { select: { templateId: true } } } } },
  });
  if (!q) throw AppError.notFound('Pregunta no encontrada');
  return q.factor.component.templateId;
}

async function templateIdOfSubQuestion(subId: string): Promise<string> {
  const s = await prisma.subQuestion.findUnique({
    where: { id: subId },
    select: { mainQuestion: { select: { factor: { select: { component: { select: { templateId: true } } } } } } },
  });
  if (!s) throw AppError.notFound('Sub-pregunta no encontrada');
  return s.mainQuestion.factor.component.templateId;
}

export class TemplateAdminService {
  // ── Template ──
  async createTemplate(dto: CreateTemplateInput, userId: string, ip?: string) {
    const exists = await prisma.questionnaireTemplate.findUnique({ where: { formCode: dto.formCode } });
    if (exists) throw AppError.conflict(`Ya existe un cuestionario con el código ${dto.formCode}`);
    return prisma.$transaction(async (tx) => {
      const tpl = await tx.questionnaireTemplate.create({
        data: { name: dto.name, formCode: dto.formCode, description: dto.description },
        select: { id: true, formCode: true, name: true, description: true, isActive: true },
      });
      await audit(userId, 'CREATE', 'QuestionnaireTemplate', tpl.id, dto, ip, tx);
      return tpl;
    });
  }

  async updateTemplate(id: string, dto: UpdateTemplateInput, userId: string, ip?: string) {
    const existing = await prisma.questionnaireTemplate.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw AppError.notFound('Cuestionario no encontrado');
    return prisma.$transaction(async (tx) => {
      const tpl = await tx.questionnaireTemplate.update({
        where: { id },
        data: { name: dto.name, description: dto.description, isActive: dto.isActive },
        select: { id: true, formCode: true, name: true, description: true, isActive: true },
      });
      await audit(userId, 'UPDATE', 'QuestionnaireTemplate', id, dto, ip, tx);
      return tpl;
    });
  }

  async deleteTemplate(id: string, userId: string, ip?: string) {
    const existing = await prisma.questionnaireTemplate.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw AppError.notFound('Cuestionario no encontrado');
    const instances = await prisma.questionnaireInstance.count({ where: { templateId: id, deletedAt: null } });
    if (instances > 0) {
      throw new AppError('No se puede eliminar: el cuestionario tiene instancias. Desactívelo en su lugar.', 409, 'TEMPLATE_HAS_INSTANCES');
    }
    await prisma.$transaction(async (tx) => {
      await tx.questionnaireTemplate.update({ where: { id }, data: { deletedAt: new Date() } });
      await audit(userId, 'DELETE', 'QuestionnaireTemplate', id, { formCode: existing.formCode }, ip, tx);
    });
    return { id };
  }

  // ── Component ──
  async createComponent(templateId: string, dto: CreateComponentInput, userId: string, ip?: string) {
    const tpl = await prisma.questionnaireTemplate.findFirst({ where: { id: templateId, deletedAt: null } });
    if (!tpl) throw AppError.notFound('Cuestionario no encontrado');
    await assertTemplateEditable(templateId);
    const orderIndex = dto.orderIndex ?? (await this.nextOrder('cosoComponent', { templateId }));
    return prisma.$transaction(async (tx) => {
      const c = await tx.cosoComponent.create({
        data: { name: dto.name, orderIndex, templateId },
        select: { id: true, name: true, orderIndex: true },
      });
      await audit(userId, 'CREATE', 'CosoComponent', c.id, { ...dto, templateId }, ip, tx);
      return c;
    });
  }

  async updateComponent(id: string, dto: UpdateComponentInput, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfComponent(id));
    return prisma.$transaction(async (tx) => {
      const c = await tx.cosoComponent.update({
        where: { id },
        data: { name: dto.name, orderIndex: dto.orderIndex },
        select: { id: true, name: true, orderIndex: true },
      });
      await audit(userId, 'UPDATE', 'CosoComponent', id, dto, ip, tx);
      return c;
    });
  }

  async deleteComponent(id: string, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfComponent(id));
    const factors = await prisma.factor.count({ where: { componentId: id } });
    if (factors > 0) throw AppError.badRequest('Elimine primero los factores del componente');
    await prisma.$transaction(async (tx) => {
      await tx.cosoComponent.delete({ where: { id } });
      await audit(userId, 'DELETE', 'CosoComponent', id, {}, ip, tx);
    });
    return { id };
  }

  // ── Factor ──
  async createFactor(componentId: string, dto: CreateFactorInput, userId: string, ip?: string) {
    const comp = await prisma.cosoComponent.findUnique({ where: { id: componentId }, select: { templateId: true } });
    if (!comp) throw AppError.notFound('Componente no encontrado');
    await assertTemplateEditable(comp.templateId);
    if (dto.parentId) {
      const parent = await prisma.factor.findUnique({ where: { id: dto.parentId }, select: { componentId: true } });
      if (!parent || parent.componentId !== componentId) {
        throw AppError.badRequest('El factor padre no pertenece a este componente');
      }
    }
    const orderIndex = dto.orderIndex ?? (await this.nextOrder('factor', { componentId, parentId: dto.parentId ?? null }));
    return prisma.$transaction(async (tx) => {
      const f = await tx.factor.create({
        data: {
          name: dto.name,
          code: dto.code,
          optimalScore: dto.optimalScore,
          influence: dto.influence,
          orderIndex,
          componentId,
          parentId: dto.parentId,
        },
        select: { id: true, name: true, code: true, optimalScore: true, influence: true, orderIndex: true, parentId: true },
      });
      await audit(userId, 'CREATE', 'Factor', f.id, { ...dto, componentId }, ip, tx);
      return f;
    });
  }

  async updateFactor(id: string, dto: UpdateFactorInput, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfFactor(id));
    return prisma.$transaction(async (tx) => {
      const f = await tx.factor.update({
        where: { id },
        data: {
          name: dto.name,
          code: dto.code,
          optimalScore: dto.optimalScore,
          influence: dto.influence,
          orderIndex: dto.orderIndex,
        },
        select: { id: true, name: true, code: true, optimalScore: true, influence: true, orderIndex: true, parentId: true },
      });
      await audit(userId, 'UPDATE', 'Factor', id, dto, ip, tx);
      return f;
    });
  }

  async deleteFactor(id: string, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfFactor(id));
    const [children, questions] = await Promise.all([
      prisma.factor.count({ where: { parentId: id } }),
      prisma.mainQuestion.count({ where: { factorId: id } }),
    ]);
    if (children > 0) throw AppError.badRequest('Elimine primero los sub-factores');
    if (questions > 0) throw AppError.badRequest('Elimine primero las preguntas del factor');
    await prisma.$transaction(async (tx) => {
      await tx.factor.delete({ where: { id } });
      await audit(userId, 'DELETE', 'Factor', id, {}, ip, tx);
    });
    return { id };
  }

  // ── MainQuestion ──
  async createQuestion(factorId: string, dto: CreateQuestionInput, userId: string, ip?: string) {
    const factor = await prisma.factor.findUnique({ where: { id: factorId }, select: { component: { select: { templateId: true } } } });
    if (!factor) throw AppError.notFound('Factor no encontrado');
    await assertTemplateEditable(factor.component.templateId);
    const orderIndex = dto.orderIndex ?? (await this.nextOrder('mainQuestion', { factorId }));
    return prisma.$transaction(async (tx) => {
      const q = await tx.mainQuestion.create({
        data: { text: dto.text, orderIndex, factorId },
        select: { id: true, text: true, orderIndex: true },
      });
      await audit(userId, 'CREATE', 'MainQuestion', q.id, { ...dto, factorId }, ip, tx);
      return q;
    });
  }

  async updateQuestion(id: string, dto: UpdateQuestionInput, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfQuestion(id));
    return prisma.$transaction(async (tx) => {
      const q = await tx.mainQuestion.update({
        where: { id },
        data: { text: dto.text, orderIndex: dto.orderIndex },
        select: { id: true, text: true, orderIndex: true },
      });
      await audit(userId, 'UPDATE', 'MainQuestion', id, dto, ip, tx);
      return q;
    });
  }

  async deleteQuestion(id: string, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfQuestion(id));
    const subs = await prisma.subQuestion.count({ where: { mainQuestionId: id } });
    if (subs > 0) throw AppError.badRequest('Elimine primero las sub-preguntas');
    await prisma.$transaction(async (tx) => {
      await tx.mainQuestion.delete({ where: { id } });
      await audit(userId, 'DELETE', 'MainQuestion', id, {}, ip, tx);
    });
    return { id };
  }

  // ── SubQuestion ──
  async createSubQuestion(questionId: string, dto: CreateSubQuestionInput, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfQuestion(questionId));
    const orderIndex = dto.orderIndex ?? (await this.nextOrder('subQuestion', { mainQuestionId: questionId }));
    return prisma.$transaction(async (tx) => {
      const s = await tx.subQuestion.create({
        data: { text: dto.text, orderIndex, mainQuestionId: questionId },
        select: { id: true, text: true, orderIndex: true },
      });
      await audit(userId, 'CREATE', 'SubQuestion', s.id, { ...dto, questionId }, ip, tx);
      return s;
    });
  }

  async updateSubQuestion(id: string, dto: UpdateSubQuestionInput, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfSubQuestion(id));
    return prisma.$transaction(async (tx) => {
      const s = await tx.subQuestion.update({
        where: { id },
        data: { text: dto.text, orderIndex: dto.orderIndex },
        select: { id: true, text: true, orderIndex: true },
      });
      await audit(userId, 'UPDATE', 'SubQuestion', id, dto, ip, tx);
      return s;
    });
  }

  async deleteSubQuestion(id: string, userId: string, ip?: string) {
    await assertTemplateEditable(await templateIdOfSubQuestion(id));
    await prisma.$transaction(async (tx) => {
      await tx.subQuestion.delete({ where: { id } });
      await audit(userId, 'DELETE', 'SubQuestion', id, {}, ip, tx);
    });
    return { id };
  }

  // ── helper: siguiente orderIndex ──
  private async nextOrder(
    model: 'cosoComponent' | 'factor' | 'mainQuestion' | 'subQuestion',
    where: Record<string, unknown>,
  ): Promise<number> {
    // @ts-expect-error indexación dinámica del delegate de prisma
    const last = await prisma[model].findFirst({ where, orderBy: { orderIndex: 'desc' }, select: { orderIndex: true } });
    return (last?.orderIndex ?? -1) + 1;
  }
}

export const templateAdminService = new TemplateAdminService();
