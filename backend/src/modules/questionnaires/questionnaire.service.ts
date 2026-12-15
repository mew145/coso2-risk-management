import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';

interface FactorRow {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  influence: number;
  orderIndex: number;
  componentId: string;
  parentId: string | null;
}

interface FactorNode {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  influence: number;
  orderIndex: number;
  children: FactorNode[];
  questions: Array<{
    id: string;
    text: string;
    orderIndex: number;
    subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
  }>;
}

export class QuestionnaireService {
  async listTemplates() {
    const templates = await prisma.questionnaireTemplate.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { formCode: 'asc' },
      select: {
        id: true,
        formCode: true,
        name: true,
        description: true,
        isActive: true,
        _count: { select: { components: true } },
      },
    });

    const results = await Promise.all(
      templates.map(async (t) => {
        const factorCount = await prisma.factor.count({
          where: { component: { templateId: t.id } },
        });
        const questionCount = await prisma.mainQuestion.count({
          where: { factor: { component: { templateId: t.id } } },
        });
        const subQuestionCount = await prisma.subQuestion.count({
          where: { mainQuestion: { factor: { component: { templateId: t.id } } } },
        });

        return {
          id: t.id,
          formCode: t.formCode,
          name: t.name,
          description: t.description,
          isActive: t.isActive,
          stats: {
            components: t._count.components,
            factors: factorCount,
            questions: questionCount,
            subQuestions: subQuestionCount,
          },
        };
      }),
    );

    return results;
  }

  async getTemplateDetail(formCode: string) {
    const template = await prisma.questionnaireTemplate.findFirst({
      where: { formCode, deletedAt: null },
      select: {
        id: true,
        formCode: true,
        name: true,
        description: true,
        isActive: true,
        components: {
          orderBy: { orderIndex: 'asc' },
          select: { id: true, name: true, orderIndex: true },
        },
      },
    });

    if (!template) {
      throw AppError.notFound('Cuestionario no encontrado');
    }

    const componentIds = template.components.map((c) => c.id);

    const factors = (await prisma.factor.findMany({
      where: { componentId: { in: componentIds } },
      orderBy: { orderIndex: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        optimalScore: true,
        influence: true,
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

    const questionsByFactor = new Map<string, FactorNode['questions']>();
    for (const q of questions) {
      const arr = questionsByFactor.get(q.factorId) ?? [];
      arr.push({
        id: q.id,
        text: q.text,
        orderIndex: q.orderIndex,
        subQuestions: q.subQuestions,
      });
      questionsByFactor.set(q.factorId, arr);
    }

    const nodeById = new Map<string, FactorNode>();
    for (const f of factors) {
      nodeById.set(f.id, {
        id: f.id,
        name: f.name,
        code: f.code,
        optimalScore: f.optimalScore,
        influence: f.influence,
        orderIndex: f.orderIndex,
        children: [],
        questions: questionsByFactor.get(f.id) ?? [],
      });
    }

    const rootsByComponent = new Map<string, FactorNode[]>();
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

    const components = template.components.map((c) => ({
      id: c.id,
      name: c.name,
      orderIndex: c.orderIndex,
      factors: rootsByComponent.get(c.id) ?? [],
    }));

    const totalFactors = factors.length;
    const totalQuestions = questions.length;
    const totalSubQuestions = questions.reduce((acc, q) => acc + q.subQuestions.length, 0);

    return {
      id: template.id,
      formCode: template.formCode,
      name: template.name,
      description: template.description,
      isActive: template.isActive,
      stats: {
        components: template.components.length,
        factors: totalFactors,
        questions: totalQuestions,
        subQuestions: totalSubQuestions,
      },
      components,
    };
  }
}

export const questionnaireService = new QuestionnaireService();
