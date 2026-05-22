import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { computeQuestionScore } from './question-score.js';
import { applyMF, standardMemberships } from './engine/mfs.js';
import { buildComponentTrace } from './engine/explain.js';
import { computeUncertainty } from './engine/uncertainty.js';
import { aggregate } from './engine/aggregation.js';
import { parseAntecedent } from './engine/rules.js';
import {
  DEFAULT_OUTPUT_MFS,
  DEFAULT_ENGINE_CONFIG,
  type AggregationOp,
  type ComponentFiringTrace,
  type ComponentUncertainty,
  type DefuzzMethod,
  type EngineConfig,
  type FuzzyRuleInput,
  type Linguistic,
  type MFType,
  type Memberships,
  type OutputMFSet,
  type TNorm,
  type TConorm,
} from './engine/types.js';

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
    if (v > bestV) { bestV = v; best = k; }
  }
  return best;
}

function toMems(std: Record<string, number>): Memberships {
  return {
    Deficiente: std['Deficiente'] ?? 0,
    Aceptable: std['Aceptable'] ?? 0,
    Satisfactorio: std['Satisfactorio'] ?? 0,
  };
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
      select: { id: true, name: true, code: true, optimalScore: true, influence: true, orderIndex: true, componentId: true, parentId: true },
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
      select: { id: true, componentId: true, antecedents: true, consequent: true, weight: true, isActive: true },
    })) as FuzzyRuleRow[];

    const outputMFRows = await prisma.componentOutputMF.findMany({
      where: { componentId: { in: componentIds } },
      select: { componentId: true, name: true, type: true, parameters: true },
    });

    const engineConfigRows = await prisma.fuzzyEngineConfig.findMany({
      where: { componentId: { in: componentIds } },
      select: { componentId: true, tNorm: true, tConorm: true, defuzzMethod: true, aggregationOperator: true },
    });

    // Build lookup maps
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

    // Per-component output MFs
    const outputMFsByComponent = new Map<string, OutputMFSet>();
    for (const c of components) {
      const rows = outputMFRows.filter((r) => r.componentId === c.id);
      let resolved = false;
      if (rows.length >= 3) {
        const set: Partial<OutputMFSet> = {};
        for (const row of rows) {
          const lv = row.name as Linguistic;
          set[lv] = { type: row.type as MFType, params: row.parameters as number[] };
        }
        if (set['Deficiente'] && set['Aceptable'] && set['Satisfactorio']) {
          outputMFsByComponent.set(c.id, set as OutputMFSet);
          resolved = true;
        }
      }
      if (!resolved) outputMFsByComponent.set(c.id, { ...DEFAULT_OUTPUT_MFS });
    }

    // Per-component engine config
    const engineConfigByComponent = new Map<string, EngineConfig>();
    for (const c of components) {
      const cfg = engineConfigRows.find((e) => e.componentId === c.id);
      engineConfigByComponent.set(c.id, cfg ? {
        tNorm: cfg.tNorm as TNorm,
        tConorm: cfg.tConorm as TConorm,
        defuzzMethod: cfg.defuzzMethod as DefuzzMethod,
        aggregationOp: cfg.aggregationOperator as AggregationOp,
      } : { ...DEFAULT_ENGINE_CONFIG });
    }

    const isLeaf = (id: string) => !childrenByParent.has(id);
    const factorScores = new Map<string, number | null>();
    const factorMemberships = new Map<string, Memberships>();

    // LEAF factors: question scores → apply factor MFs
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
        if (factorMFs.length >= 3) {
          for (const mf of factorMFs) {
            const val = applyMF(mf.type, leafScore, mf.parameters as number[]);
            if (mf.name === 'Deficiente' || mf.name === 'Aceptable' || mf.name === 'Satisfactorio') {
              mem[mf.name as Linguistic] = val;
            }
          }
        } else {
          mem = toMems(standardMemberships(leafScore));
        }
      }
      factorMemberships.set(f.id, mem);
    }

    // INTERNAL factors: bottom-up OWA aggregation of children's memberships
    const unresolved = new Set(factors.filter((f) => !isLeaf(f.id)).map((f) => f.id));
    while (unresolved.size > 0) {
      let progressed = false;
      for (const fid of Array.from(unresolved)) {
        const children = childrenByParent.get(fid) ?? [];
        if (!children.every((c) => factorMemberships.has(c.id))) continue;

        const f = factorById.get(fid)!;
        const config = engineConfigByComponent.get(f.componentId) ?? DEFAULT_ENGINE_CONFIG;
        const weights = children.map((c) => c.optimalScore || 1);

        const newMem: Memberships = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
        for (const lv of ['Deficiente', 'Aceptable', 'Satisfactorio'] as Linguistic[]) {
          const vals = children.map((c) => factorMemberships.get(c.id)?.[lv] ?? 0);
          newMem[lv] = aggregate(config.aggregationOp, vals, weights);
        }
        factorMemberships.set(fid, newMem);

        const childScores: number[] = [];
        const childWeights: number[] = [];
        for (let i = 0; i < children.length; i++) {
          const s = factorScores.get(children[i]!.id);
          if (s !== null && s !== undefined) {
            childScores.push(s);
            childWeights.push(children[i]!.optimalScore || 1);
          }
        }
        factorScores.set(fid, childScores.length === 0 ? null : aggregate(config.aggregationOp, childScores, childWeights));

        unresolved.delete(fid);
        progressed = true;
      }
      if (!progressed) break;
    }

    // Factor results
    const factorResults = factors.map((f) => {
      const score = factorScores.get(f.id) ?? null;
      const mem = factorMemberships.get(f.id) ?? { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
      return {
        factorId: f.id,
        name: f.name,
        code: f.code,
        parentId: f.parentId,
        componentId: f.componentId,
        isLeaf: isLeaf(f.id),
        score: score === null ? null : round4(score),
        memberships: { Deficiente: round4(mem.Deficiente), Aceptable: round4(mem.Aceptable), Satisfactorio: round4(mem.Satisfactorio) },
        linguistic: argmaxLinguistic(mem),
      };
    });

    // Component results using buildComponentTrace
    const componentResults = [];
    const firingTraces: ComponentFiringTrace[] = [];
    const uncertaintyMap: Record<string, ComponentUncertainty> = {};
    const warnings: string[] = [];

    for (const c of components) {
      const rules = fuzzyRules.filter((r) => r.componentId === c.id);
      const ruleInputs: FuzzyRuleInput[] = rules.map((r) => ({
        id: r.id,
        componentId: r.componentId,
        antecedent: parseAntecedent(r.antecedents),
        consequent: r.consequent as { linguisticValue: Linguistic },
        weight: r.weight,
      }));

      const outputMFs = outputMFsByComponent.get(c.id) ?? DEFAULT_OUTPUT_MFS;
      const config = engineConfigByComponent.get(c.id) ?? DEFAULT_ENGINE_CONFIG;
      const { trace } = buildComponentTrace(c.id, ruleInputs, factorMemberships, outputMFs, config);
      firingTraces.push(trace);
      if (trace.warning) warnings.push(trace.warning);

      // Fallback: if no rules fired, use crisp root-factor weighted mean
      let finalMems = trace.outputMemberships;
      let finalCrisp = trace.defuzzedOutput;
      if (trace.rules.length === 0) {
        const rootFactors = factors.filter((f) => f.componentId === c.id && f.parentId === null);
        let num = 0; let den = 0;
        for (const rf of rootFactors) {
          const s = factorScores.get(rf.id);
          if (s === null || s === undefined) continue;
          num += s * (rf.influence || 1); den += rf.influence || 1;
        }
        if (den > 0) {
          finalCrisp = num / den;
          finalMems = toMems(standardMemberships(finalCrisp));
        }
      }

      const unc = computeUncertainty(finalMems);
      uncertaintyMap[c.id] = unc;

      // Component crisp score (for display): weighted mean of root factor scores
      const rootFactors = factors.filter((f) => f.componentId === c.id && f.parentId === null);
      let num = 0; let den = 0;
      for (const rf of rootFactors) {
        const s = factorScores.get(rf.id);
        if (s === null || s === undefined) continue;
        num += s * (rf.influence || 1); den += rf.influence || 1;
      }
      const componentScore = den === 0 ? null : num / den;

      componentResults.push({
        componentId: c.id,
        name: c.name,
        score: componentScore === null ? null : round4(componentScore),
        crispFuzzy: round4(finalCrisp),
        memberships: { Deficiente: round4(finalMems.Deficiente), Aceptable: round4(finalMems.Aceptable), Satisfactorio: round4(finalMems.Satisfactorio) },
        linguistic: argmaxLinguistic(finalMems),
        rulesFired: trace.rules.length,
      });
    }

    // Overall assessment via argmax of summed memberships
    const sumMems = componentResults.reduce(
      (acc, cr) => ({ Deficiente: acc.Deficiente + cr.memberships.Deficiente, Aceptable: acc.Aceptable + cr.memberships.Aceptable, Satisfactorio: acc.Satisfactorio + cr.memberships.Satisfactorio }),
      { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 },
    );
    const overallAvg = componentResults.reduce((a, cr) => a + cr.crispFuzzy, 0) / (componentResults.length || 1);
    const overallAssessment = `${argmaxLinguistic(sumMems)} (${overallAvg.toFixed(2)})`;

    // Recommendations
    const recommendations: string[] = [];
    for (const cr of componentResults) {
      const scoreStr = cr.score === null ? 'N/D' : cr.score.toFixed(2);
      if (cr.linguistic === 'Deficiente') recommendations.push(`Fortalecer urgentemente el componente ${cr.name}: puntaje ${scoreStr}.`);
      else if (cr.linguistic === 'Aceptable') recommendations.push(`Mejorar controles en ${cr.name} (puntaje ${scoreStr}).`);
    }
    const leafSorted = factorResults.filter((fr) => fr.isLeaf && fr.score !== null).sort((a, b) => (a.score ?? 1) - (b.score ?? 1)).slice(0, 3);
    for (const fr of leafSorted) recommendations.push(`Factor crítico: ${fr.name} (${fr.code ?? 'N/A'}) — puntaje ${(fr.score ?? 0).toFixed(2)}`);

    await prisma.expertDiagnosis.deleteMany({ where: { instanceId } });
    const diagnosis = await prisma.expertDiagnosis.create({
      data: {
        instanceId,
        factorResults: factorResults as unknown as object,
        componentResults: componentResults as unknown as object,
        overallAssessment,
        recommendations: recommendations as unknown as object,
        firingTrace: firingTraces as unknown as object,
        uncertainty: uncertaintyMap as unknown as object,
        warnings: warnings as unknown as object,
        engineVersion: 'v2',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'ExpertDiagnosis',
        entityId: diagnosis.id,
        newValues: { overall: overallAssessment, engineVersion: 'v2', warnings: warnings.length },
      },
    });

    return {
      id: diagnosis.id,
      instanceId: diagnosis.instanceId,
      factorResults,
      componentResults,
      overallAssessment,
      recommendations,
      firingTrace: firingTraces,
      uncertainty: uncertaintyMap,
      warnings,
      engineVersion: 'v2' as const,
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
      firingTrace: d.firingTrace ?? null,
      uncertainty: d.uncertainty ?? null,
      warnings: d.warnings ?? null,
      engineVersion: d.engineVersion ?? 'v1',
      createdAt: d.createdAt,
    };
  }

  async sensitivityAnalysis(instanceId: string, factorId: string, delta: number) {
    const d = await prisma.expertDiagnosis.findFirst({
      where: { instanceId },
      orderBy: { createdAt: 'desc' },
    });
    if (!d) throw AppError.notFound('No hay diagnóstico para esta instancia');

    type StoredFR = { factorId: string; componentId: string; score: number | null; memberships: Memberships };
    const factorResults = d.factorResults as StoredFR[];
    const target = factorResults.find((fr) => fr.factorId === factorId);
    if (!target) throw AppError.notFound('Factor no encontrado en el diagnóstico');

    const factorMembershipsMap = new Map<string, Memberships>();
    for (const fr of factorResults) factorMembershipsMap.set(fr.factorId, fr.memberships);

    const baseScore = target.score ?? 0;
    const hypotheticalScore = Math.max(0, Math.min(1, baseScore + delta));
    const hypotheticalMems = toMems(standardMemberships(hypotheticalScore));

    const componentId = target.componentId;

    const [rules, outputMFRows, engineConfigRow] = await Promise.all([
      prisma.fuzzyRule.findMany({
        where: { componentId, isActive: true },
        select: { id: true, componentId: true, antecedents: true, consequent: true, weight: true, isActive: true },
      }) as Promise<FuzzyRuleRow[]>,
      prisma.componentOutputMF.findMany({ where: { componentId }, select: { componentId: true, name: true, type: true, parameters: true } }),
      prisma.fuzzyEngineConfig.findFirst({ where: { componentId } }),
    ]);

    const ruleInputs: FuzzyRuleInput[] = rules.map((r) => ({
      id: r.id,
      componentId: r.componentId,
      antecedent: parseAntecedent(r.antecedents),
      consequent: r.consequent as { linguisticValue: Linguistic },
      weight: r.weight,
    }));

    let outputMFs: OutputMFSet = { ...DEFAULT_OUTPUT_MFS };
    if (outputMFRows.length >= 3) {
      const set: Partial<OutputMFSet> = {};
      for (const row of outputMFRows) set[row.name as Linguistic] = { type: row.type as MFType, params: row.parameters as number[] };
      if (set['Deficiente'] && set['Aceptable'] && set['Satisfactorio']) outputMFs = set as OutputMFSet;
    }

    const config: EngineConfig = engineConfigRow ? {
      tNorm: engineConfigRow.tNorm as TNorm,
      tConorm: engineConfigRow.tConorm as TConorm,
      defuzzMethod: engineConfigRow.defuzzMethod as DefuzzMethod,
      aggregationOp: engineConfigRow.aggregationOperator as AggregationOp,
    } : { ...DEFAULT_ENGINE_CONFIG };

    const hypotheticalMap = new Map(factorMembershipsMap);
    hypotheticalMap.set(factorId, hypotheticalMems);

    const { trace: baseTrace } = buildComponentTrace(componentId, ruleInputs, factorMembershipsMap, outputMFs, config);
    const { trace: hypoTrace } = buildComponentTrace(componentId, ruleInputs, hypotheticalMap, outputMFs, config);

    return {
      factorId,
      delta,
      baseScore,
      hypotheticalScore,
      componentId,
      baseDefuzzed: round4(baseTrace.defuzzedOutput),
      hypotheticalDefuzzed: round4(hypoTrace.defuzzedOutput),
      deltaDefuzzed: round4(hypoTrace.defuzzedOutput - baseTrace.defuzzedOutput),
    };
  }
}

export const expertService = new ExpertService();
