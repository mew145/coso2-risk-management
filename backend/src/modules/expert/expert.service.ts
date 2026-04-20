import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import {
  classifyLinguistic,
  defuzzifyCentroid,
  standardMemberships,
  triangularMF,
  trapezoidalMF,
  type Linguistic,
} from './fuzzy.utils.js';
import { computeQuestionScore } from './question-score.js';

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

interface MFRow {
  factorId: string;
  name: string;
  type: string;
  parameters: unknown;
}

interface FuzzyRuleRow {
  id: string;
  componentId: string;
  antecedents: unknown;
  consequent: unknown;
  weight: number;
  isActive: boolean;
}

interface MQRow {
  id: string;
  factorId: string;
}

interface ResponseRow {
  id: string;
  mainQuestionId: string;
  designAnswer: string | null;
  complianceScore: number | null;
}

interface Memberships {
  Deficiente: number;
  Aceptable: number;
  Satisfactorio: number;
}

interface FactorComputed {
  factorId: string;
  name: string;
  code: string | null;
  parentId: string | null;
  componentId: string;
  isLeaf: boolean;
  score: number | null;
  memberships: Memberships;
  linguistic: Linguistic;
}

interface ComponentComputed {
  componentId: string;
  name: string;
  score: number | null;
  crispFuzzy: number;
  memberships: Memberships;
  linguistic: Linguistic;
  rulesFired: number;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function argmaxLinguistic(m: Memberships): Linguistic {
  const entries: [Linguistic, number][] = [
    ['Deficiente', m.Deficiente],
    ['Aceptable', m.Aceptable],
    ['Satisfactorio', m.Satisfactorio],
  ];
  let best: Linguistic = 'Deficiente';
  let bestV = -1;
  for (const [k, v] of entries) {
    if (v > bestV) {
      bestV = v;
      best = k;
    }
  }
  return best;
}

function applyMF(mf: MFRow, x: number): number {
  const params = mf.parameters as number[];
  if (mf.type === 'trapezoidal') return trapezoidalMF(x, params);
  return triangularMF(x, params);
}

export class ExpertService {
  async computeDiagnosis(instanceId: string, userId: string) {
    const instance = await prisma.questionnaireInstance.findUnique({
      where: { id: instanceId },
      select: { id: true, templateId: true },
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
        influence: true,
        orderIndex: true,
        componentId: true,
        parentId: true,
      },
    })) as FactorRow[];

    const factorIds = factors.map((f) => f.id);

    const questions = (await prisma.mainQuestion.findMany({
      where: { factorId: { in: factorIds } },
      select: { id: true, factorId: true },
    })) as MQRow[];

    const responses = (await prisma.questionResponse.findMany({
      where: { instanceId },
      select: { id: true, mainQuestionId: true, designAnswer: true, complianceScore: true },
    })) as ResponseRow[];

    const mfs = (await prisma.membershipFunctionConfig.findMany({
      where: { factorId: { in: factorIds } },
      select: { factorId: true, name: true, type: true, parameters: true },
    })) as MFRow[];

    const fuzzyRules = (await prisma.fuzzyRule.findMany({
      where: { componentId: { in: componentIds }, isActive: true },
      select: {
        id: true,
        componentId: true,
        antecedents: true,
        consequent: true,
        weight: true,
        isActive: true,
      },
    })) as FuzzyRuleRow[];

    const responseByMQ = new Map<string, ResponseRow>();
    for (const r of responses) responseByMQ.set(r.mainQuestionId, r);

    const questionsByFactor = new Map<string, MQRow[]>();
    for (const q of questions) {
      const arr = questionsByFactor.get(q.factorId) ?? [];
      arr.push(q);
      questionsByFactor.set(q.factorId, arr);
    }

    const mfsByFactor = new Map<string, MFRow[]>();
    for (const m of mfs) {
      const arr = mfsByFactor.get(m.factorId) ?? [];
      arr.push(m);
      mfsByFactor.set(m.factorId, arr);
    }

    const childrenByParent = new Map<string, FactorRow[]>();
    for (const f of factors) {
      if (f.parentId) {
        const arr = childrenByParent.get(f.parentId) ?? [];
        arr.push(f);
        childrenByParent.set(f.parentId, arr);
      }
    }
    const factorById = new Map<string, FactorRow>();
    for (const f of factors) factorById.set(f.id, f);

    const isLeaf = (id: string) => !childrenByParent.has(id);

    const factorScores = new Map<string, number | null>();
    const factorMemberships = new Map<string, Memberships>();

    // LEAF
    for (const f of factors) {
      if (!isLeaf(f.id)) continue;
      const qs = questionsByFactor.get(f.id) ?? [];
      const scores: number[] = [];
      for (const q of qs) {
        const s = computeQuestionScore(responseByMQ.get(q.id) ?? null);
        if (s !== null) scores.push(s);
      }
      const leafScore = scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
      factorScores.set(f.id, leafScore);

      let mem: Memberships = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
      if (leafScore !== null) {
        const factorMFs = mfsByFactor.get(f.id) ?? [];
        if (factorMFs.length > 0) {
          for (const mf of factorMFs) {
            const val = applyMF(mf, leafScore);
            if (mf.name === 'Deficiente' || mf.name === 'Aceptable' || mf.name === 'Satisfactorio') {
              mem[mf.name as Linguistic] = val;
            }
          }
        } else {
          mem = standardMemberships(leafScore);
        }
      }
      factorMemberships.set(f.id, mem);
    }

    // INTERNAL — bottom-up: iterate until all resolved
    const unresolved = new Set(factors.filter((f) => !isLeaf(f.id)).map((f) => f.id));
    while (unresolved.size > 0) {
      let progressed = false;
      for (const fid of Array.from(unresolved)) {
        const children = childrenByParent.get(fid) ?? [];
        if (children.every((c) => factorScores.has(c.id))) {
          let num = 0;
          let den = 0;
          for (const c of children) {
            const s = factorScores.get(c.id);
            if (s === null || s === undefined) continue;
            const w = c.optimalScore || 1;
            num += s * w;
            den += w;
          }
          const score = den === 0 ? null : num / den;
          factorScores.set(fid, score);
          const mem = score === null ? { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 } : standardMemberships(score);
          factorMemberships.set(fid, mem);
          unresolved.delete(fid);
          progressed = true;
        }
      }
      if (!progressed) break;
    }

    // Build factor results
    const factorResults: FactorComputed[] = factors.map((f) => {
      const score = factorScores.get(f.id) ?? null;
      const mem = factorMemberships.get(f.id) ?? { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
      const linguistic = argmaxLinguistic(mem);
      return {
        factorId: f.id,
        name: f.name,
        code: f.code,
        parentId: f.parentId,
        componentId: f.componentId,
        isLeaf: isLeaf(f.id),
        score: score === null ? null : round4(score),
        memberships: {
          Deficiente: round4(mem.Deficiente),
          Aceptable: round4(mem.Aceptable),
          Satisfactorio: round4(mem.Satisfactorio),
        },
        linguistic,
      };
    });

    // Component results
    const componentResults: ComponentComputed[] = [];
    const componentCrisps: number[] = [];
    for (const c of components) {
      const rootFactors = factors.filter((f) => f.componentId === c.id && f.parentId === null);
      let num = 0;
      let den = 0;
      for (const rf of rootFactors) {
        const s = factorScores.get(rf.id);
        if (s === null || s === undefined) continue;
        const w = rf.influence || 1;
        num += s * w;
        den += w;
      }
      const componentScore = den === 0 ? null : num / den;

      // Fuzzy rules
      const rules = fuzzyRules.filter((r) => r.componentId === c.id);
      const muOut: Memberships = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
      let rulesFired = 0;
      for (const rule of rules) {
        const ants = rule.antecedents as Array<{ factorId: string; linguisticValue: Linguistic }>;
        const cons = rule.consequent as { linguisticValue: Linguistic };
        if (!ants || ants.length === 0) continue;
        let mu = Infinity;
        let valid = true;
        for (const a of ants) {
          const mem = factorMemberships.get(a.factorId);
          if (!mem) {
            valid = false;
            break;
          }
          const val = mem[a.linguisticValue] ?? 0;
          if (val < mu) mu = val;
        }
        if (!valid || mu === Infinity) continue;
        const weighted = mu * rule.weight;
        if (weighted > 0) rulesFired++;
        const lv = cons.linguisticValue;
        if (muOut[lv] < weighted) muOut[lv] = weighted;
      }

      const muTotal = muOut.Deficiente + muOut.Aceptable + muOut.Satisfactorio;
      let finalMu: Memberships = muOut;
      if (muTotal === 0) {
        finalMu = componentScore === null
          ? { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 }
          : standardMemberships(componentScore);
      }
      const crisp = defuzzifyCentroid(finalMu as unknown as Record<string, number>);
      const linguistic = classifyLinguistic(crisp);

      componentResults.push({
        componentId: c.id,
        name: c.name,
        score: componentScore === null ? null : round4(componentScore),
        crispFuzzy: round4(crisp),
        memberships: {
          Deficiente: round4(finalMu.Deficiente),
          Aceptable: round4(finalMu.Aceptable),
          Satisfactorio: round4(finalMu.Satisfactorio),
        },
        linguistic,
        rulesFired,
      });
      if (componentScore !== null) componentCrisps.push(crisp);
    }

    // Overall
    let overallAssessment: string;
    if (componentCrisps.length === 0) {
      overallAssessment = 'NO_EVALUADO (0.00)';
    } else {
      const avg = componentCrisps.reduce((a, b) => a + b, 0) / componentCrisps.length;
      const lv = classifyLinguistic(avg);
      overallAssessment = `${lv} (${avg.toFixed(2)})`;
    }

    // Recommendations
    const recommendations: string[] = [];
    for (const cr of componentResults) {
      const scoreStr = cr.score === null ? 'N/D' : cr.score.toFixed(2);
      if (cr.linguistic === 'Deficiente') {
        recommendations.push(`Fortalecer urgentemente el componente ${cr.name}: puntaje ${scoreStr}.`);
      } else if (cr.linguistic === 'Aceptable') {
        recommendations.push(`Mejorar controles en ${cr.name} (puntaje ${scoreStr}).`);
      }
    }
    const leafSorted = factorResults
      .filter((fr) => fr.isLeaf && fr.score !== null)
      .sort((a, b) => (a.score ?? 1) - (b.score ?? 1))
      .slice(0, 3);
    for (const fr of leafSorted) {
      recommendations.push(
        `Factor crítico: ${fr.name} (${fr.code ?? 'N/A'}) — puntaje ${(fr.score ?? 0).toFixed(2)}`,
      );
    }

    // Delete previous & create new
    await prisma.expertDiagnosis.deleteMany({ where: { instanceId } });
    const diagnosis = await prisma.expertDiagnosis.create({
      data: {
        instanceId,
        factorResults: factorResults as unknown as object,
        componentResults: componentResults as unknown as object,
        overallAssessment,
        recommendations: recommendations as unknown as object,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'ExpertDiagnosis',
        entityId: diagnosis.id,
        newValues: { overall: overallAssessment },
      },
    });

    return {
      id: diagnosis.id,
      instanceId: diagnosis.instanceId,
      factorResults,
      componentResults,
      overallAssessment,
      recommendations,
      createdAt: diagnosis.createdAt,
    };
  }

  async getLatestDiagnosis(instanceId: string) {
    const d = await prisma.expertDiagnosis.findFirst({
      where: { instanceId },
      orderBy: { createdAt: 'desc' },
    });
    if (!d) throw AppError.notFound('No hay diagnóstico para esta instancia');
    return {
      id: d.id,
      instanceId: d.instanceId,
      factorResults: d.factorResults,
      componentResults: d.componentResults,
      overallAssessment: d.overallAssessment,
      recommendations: d.recommendations,
      createdAt: d.createdAt,
    };
  }
}

export const expertService = new ExpertService();
