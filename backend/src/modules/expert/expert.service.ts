import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.service.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import {
  computeCGRSystem,
  DEFAULT_CGR_CONFIG,
  type CGRSystemInput,
  type CGRSystemResult,
} from './engine/cgr-engine.js';
import { parseAntecedent } from './engine/rules.js';
import {
  runGce018Pipeline,
  ENGINE_VERSION_V3,
  type PipelineInput,
  type RecommendationRuleInput,
} from './engine/gce018-pipeline.js';
import { KB_FUENTE, MF_TABLA4, SUPUESTOS_DE_DISENO } from './engine/knowledge-base/gce018.js';
import {
  DEFAULT_ENGINE_CONFIG,
  type DefuzzMethod,
  type EngineConfig,
  type FuzzyRuleInput,
  type Linguistic,
  type MFType,
  type OutputMFSet,
  type TNorm,
  type TConorm,
} from './engine/types.js';

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Ambiente de Control = F-6209. Se identifica por nombre (insensible a tildes y mayúsculas). */
export function esAmbienteControl(name: string): boolean {
  return normalizar(name) === 'ambiente de control';
}

function toMFSet(rows: { name: string; type: string; parameters: unknown }[]): OutputMFSet | null {
  if (rows.length < 3) return null;
  const set: Partial<OutputMFSet> = {};
  for (const row of rows) {
    if (row.name === 'Deficiente' || row.name === 'Aceptable' || row.name === 'Satisfactorio') {
      set[row.name as Linguistic] = { type: row.type as MFType, params: row.parameters as number[] };
    }
  }
  return set.Deficiente && set.Aceptable && set.Satisfactorio ? (set as OutputMFSet) : null;
}

/** Umbral de eficacia 0/1 a partir de la escala de la plantilla (no de "la primera config"). */
export function binaryThresholdForEscala(escala: string | null | undefined, configured: number[]): number {
  if (escala !== 'ESCALA_0_5') return 1;
  return configured[0] ?? DEFAULT_CGR_CONFIG.binaryThreshold;
}

interface LoadedInstance {
  pipelineInput: PipelineInput;
  cgrInput: CGRSystemInput;
  enableCGRAny: boolean;
}

export class ExpertService {
  /** Carga desde BD los hechos (respuestas) y la base de conocimiento (reglas, MFs, config). */
  private async loadInstance(instanceId: string): Promise<LoadedInstance> {
    const instance = await prisma.questionnaireInstance.findFirst({
      where: { id: instanceId, deletedAt: null },
      select: { id: true, templateId: true, projectId: true, template: { select: { name: true, escala: true } } },
    });
    if (!instance) throw AppError.notFound('Instancia no encontrada');

    const components = await prisma.cosoComponent.findMany({
      where: { templateId: instance.templateId },
      orderBy: { orderIndex: 'asc' },
      select: { id: true, name: true },
    });
    const componentIds = components.map((c) => c.id);

    const factors = await prisma.factor.findMany({
      where: { componentId: { in: componentIds } },
      orderBy: { orderIndex: 'asc' },
      select: { id: true, name: true, code: true, componentId: true, parentId: true },
    });
    const factorIds = factors.map((f) => f.id);

    const [questions, responses, mfs, fuzzyRules, recRules, outputMFRows, engineConfigRows] = await Promise.all([
      prisma.mainQuestion.findMany({ where: { factorId: { in: factorIds } }, select: { id: true, factorId: true } }),
      prisma.questionResponse.findMany({
        where: { instanceId },
        select: { mainQuestionId: true, designAnswer: true, complianceScore: true, naJustification: true },
      }),
      prisma.membershipFunctionConfig.findMany({
        where: { factorId: { in: factorIds } },
        select: { factorId: true, name: true, type: true, parameters: true },
      }),
      prisma.fuzzyRule.findMany({
        where: { isActive: true, OR: [{ componentId: null }, { componentId: { in: componentIds } }] },
        select: { id: true, componentId: true, code: true, source: true, scope: true, antecedents: true, consequent: true, weight: true },
        orderBy: [{ code: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.recommendationRule.findMany({
        where: { isActive: true },
        select: { id: true, name: true, scope: true, scopeId: true, antecedents: true, templateEs: true, severity: true, minMu: true, source: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.componentOutputMF.findMany({
        where: { componentId: { in: componentIds } },
        select: { componentId: true, name: true, type: true, parameters: true },
      }),
      prisma.fuzzyEngineConfig.findMany({
        where: { componentId: { in: componentIds } },
        select: { componentId: true, tNorm: true, tConorm: true, defuzzMethod: true, cgrBinaryThreshold: true, enableCGR: true },
      }),
    ]);

    const toRuleInput = (r: (typeof fuzzyRules)[number]): FuzzyRuleInput => ({
      id: r.id,
      componentId: r.componentId,
      code: r.code,
      source: r.source,
      antecedent: parseAntecedent(r.antecedents),
      consequent: r.consequent as { linguisticValue: Linguistic },
      weight: r.weight,
    });

    const factorMFs = new Map<string, OutputMFSet>();
    for (const fid of factorIds) {
      const set = toMFSet(mfs.filter((m) => m.factorId === fid));
      if (set) factorMFs.set(fid, set);
    }
    const outputMFs = new Map<string, OutputMFSet>();
    const engineConfig = new Map<string, EngineConfig>();
    for (const c of components) {
      outputMFs.set(c.id, toMFSet(outputMFRows.filter((r) => r.componentId === c.id)) ?? MF_TABLA4);
      const cfg = engineConfigRows.find((e) => e.componentId === c.id);
      engineConfig.set(c.id, cfg ? {
        tNorm: cfg.tNorm as TNorm,
        tConorm: cfg.tConorm as TConorm,
        defuzzMethod: cfg.defuzzMethod as DefuzzMethod,
      } : { ...DEFAULT_ENGINE_CONFIG });
    }

    // Umbral de eficacia según la escala del cuestionario:
    //   BINARIA (G/CE-018 v2, §5.16.2 f: "0" ó "1") → 1
    //   ESCALA_0_5 (CE/18 anteriores) → cgrBinaryThreshold configurado en el componente de la plantilla (default 3)
    const binaryThreshold = binaryThresholdForEscala(instance.template.escala, engineConfigRows.map((r) => r.cgrBinaryThreshold));
    const enableCGRAny = engineConfigRows.length === 0 || engineConfigRows.some((r) => r.enableCGR);

    const recommendationRules: RecommendationRuleInput[] = recRules.map((r) => ({
      id: r.id,
      name: r.name,
      scope: r.scope,
      scopeId: r.scopeId,
      antecedent: parseAntecedent(r.antecedents),
      templateEs: r.templateEs,
      severity: r.severity,
      minMu: r.minMu,
      source: r.source,
    }));

    // Cada formulario CGR es una instancia. Si esta instancia no es F-6209, el Ambiente de Control
    // se toma del último diagnóstico F-6209 del mismo proyecto (G/CE-018 p. 53).
    const ambienteControlExterno = components.some((c) => esAmbienteControl(c.name))
      ? null
      : await this.findProjectAmbienteControl(instance.projectId, instance.id);

    const pipelineInput: PipelineInput = {
      nombreEvaluacion: instance.template.name,
      ambienteControlExterno,
      components: components.map((c) => ({ id: c.id, name: c.name, esAmbienteControl: esAmbienteControl(c.name) })),
      factors,
      questions,
      responses: responses.map((r) => ({ mainQuestionId: r.mainQuestionId, designAnswer: r.designAnswer, complianceScore: r.complianceScore, naJustification: r.naJustification })),
      binaryThreshold,
      componentRules: fuzzyRules.filter((r) => r.scope !== 'PCI').map(toRuleInput),
      pciRules: fuzzyRules.filter((r) => r.scope === 'PCI').map(toRuleInput),
      recommendationRules,
      factorMFs,
      outputMFs,
      engineConfig,
    };

    // Entrada del motor CGR oficial (paralelo, intangible)
    const responseByQ = new Map(responses.map((r) => [r.mainQuestionId, r]));
    const cgrInput: CGRSystemInput = {
      components: components.map((c) => ({
        componentId: c.id,
        name: c.name,
        // Árbol completo: el motor aplica FC por nivel (factores hoja con controles; internos agregan)
        factors: factors
          .filter((f) => f.componentId === c.id)
          .map((f) => ({
            factorId: f.id,
            name: f.name,
            code: f.code,
            parentId: f.parentId,
            questions: questions
              .filter((q) => q.factorId === f.id)
              .map((q) => {
                const r = responseByQ.get(q.id);
                return { questionId: q.id, designAnswer: r?.designAnswer ?? null, complianceScore: r?.complianceScore ?? null };
              }),
          })),
      })),
    };

    return { pipelineInput, cgrInput, enableCGRAny };
  }

  /**
   * CPO del Ambiente de Control (F-6209) del proyecto, para la recomendación de priorizarlo (p. 53).
   * Prefiere instancias APROBADO; entre iguales, el diagnóstico más reciente. Ignora diagnósticos
   * sin datos (CPO null / VO = 0) para no marcar el Ambiente de Control como ineficaz por falta de respuestas.
   */
  private async findProjectAmbienteControl(projectId: string, excludeInstanceId: string) {
    const acInstances = await prisma.questionnaireInstance.findMany({
      where: {
        projectId,
        id: { not: excludeInstanceId },
        deletedAt: null,
        template: {
          OR: [
            { formCode: { startsWith: 'F-6209' } },
            { components: { some: { name: { equals: 'Ambiente de Control', mode: 'insensitive' } } } },
          ],
        },
      },
      select: {
        id: true,
        status: true,
        diagnoses: { where: { supersededAt: null }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, pciResult: true, cgrEvaluation: true, createdAt: true } },
      },
    });
    type Cand = { cpo: number; instanceId: string; diagnosisId: string; at: Date; aprobado: boolean };
    let best: Cand | null = null;
    for (const i of acInstances) {
      const d = i.diagnoses[0];
      if (!d) continue;
      const pci = d.pciResult as { cpo?: number | null } | null;
      const cgr = d.cgrEvaluation as { cpoSystem?: number; totalVO?: number } | null;
      // v3: pciResult.cpo es null cuando no hay datos. v2/CGR: VO total 0 = sin datos.
      const cpo = pci && 'cpo' in pci ? pci.cpo : (cgr?.totalVO ? cgr.cpoSystem : null);
      if (typeof cpo !== 'number') continue;
      const cand: Cand = { cpo, instanceId: i.id, diagnosisId: d.id, at: d.createdAt, aprobado: i.status === 'APROBADO' };
      if (!best || (cand.aprobado && !best.aprobado) || (cand.aprobado === best.aprobado && cand.at > best.at)) best = cand;
    }
    return best
      ? { cpo: best.cpo, instanceId: best.instanceId, diagnosisId: best.diagnosisId, diagnosticadoEn: best.at.toISOString(), aprobado: best.aprobado }
      : null;
  }

  /** Control de acceso por proyecto de la instancia (IDOR). */
  async assertInstanceAccess(instanceId: string, userId: string, role: string): Promise<void> {
    const inst = await prisma.questionnaireInstance.findFirst({
      where: { id: instanceId, deletedAt: null },
      select: { projectId: true },
    });
    if (!inst) throw AppError.notFound('Instancia no encontrada');
    await assertProjectAccess(inst.projectId, userId, role);
  }

  /**
   * ¿La aprobación vigente ya tiene su diagnóstico de cierre? Es decir, hay un diagnóstico
   * vigente posterior a la última transición a APROBADO.
   */
  private async tieneDiagnosticoDeCierre(instanceId: string): Promise<boolean> {
    const aprobacion = await prisma.workflowTransition.findFirst({
      where: { instanceId, toStatus: 'APROBADO' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const vigente = await prisma.expertDiagnosis.findFirst({
      where: { instanceId, supersededAt: null, ...(aprobacion && { createdAt: { gte: aprobacion.createdAt } }) },
      select: { id: true },
    });
    return vigente !== null;
  }

  /**
   * `cierreAprobacion`: diagnóstico que dispara la propia aprobación (worker / fallback inline).
   * Es el único permitido con la instancia APROBADO y solo una vez por aprobación: refleja las
   * respuestas ya bloqueadas. Nunca se expone por HTTP.
   */
  async computeDiagnosis(instanceId: string, userId: string, opts: { cierreAprobacion?: boolean } = {}) {
    // Política (ISA 230 ¶16, NAG 224): instancia APROBADO = papeles de trabajo cerrados
    const estado = await prisma.questionnaireInstance.findFirst({
      where: { id: instanceId, deletedAt: null },
      select: { status: true, projectId: true },
    });
    if (!estado) throw AppError.notFound('Instancia no encontrada');
    const esCierre = estado.status === 'APROBADO' && opts.cierreAprobacion === true;
    if (estado.status === 'APROBADO' && (!esCierre || (await this.tieneDiagnosticoDeCierre(instanceId)))) {
      throw AppError.badRequest('La instancia está aprobada: su diagnóstico no puede regenerarse. Reabra la instancia (con motivo) para modificarlo.');
    }
    const { pipelineInput, cgrInput, enableCGRAny } = await this.loadInstance(instanceId);

    // Motor de inferencia v3 sobre la memoria de trabajo, con la base de conocimiento G/CE-018
    const out = runGce018Pipeline(pipelineInput);

    // Motor CGR oficial (paralelo)
    const cgrEvaluation: CGRSystemResult | null = enableCGRAny
      ? computeCGRSystem(cgrInput, { binaryThreshold: pipelineInput.binaryThreshold })
      : null;

    // Compatibilidad: recommendations sigue siendo string[]; la versión estructurada (con fuente) va en pciResult
    const recommendations = out.recommendations.map((r) => r.texto);
    const pciResult = {
      ...out.pci,
      recomendaciones: out.recommendations,
      kbVersion: out.kbVersion,
      kbHash: out.kbHash,
      kbFuente: KB_FUENTE,
      supuestosDeDiseno: SUPUESTOS_DE_DISENO,
    };
    const workingMemory = out.wm.snapshot();

    // ISA 230 ¶15-16: no se borra el diagnóstico anterior; se marca como reemplazado.
    // Reemplazo + alta + AuditLog atómicos: sin trazabilidad no queda diagnóstico vigente.
    const diagnosis = await prisma.$transaction(async (tx) => {
      await tx.expertDiagnosis.updateMany({
        where: { instanceId, supersededAt: null },
        data: {
          supersededAt: new Date(),
          supersededReason: esCierre ? 'Diagnóstico de cierre al aprobar' : 'Regenerado',
        },
      });
      const created = await tx.expertDiagnosis.create({
        data: {
          instanceId,
          factorResults: out.factorResults as unknown as object,
          componentResults: out.componentResults as unknown as object,
          overallAssessment: out.overallAssessment,
          recommendations: recommendations as unknown as object,
          firingTrace: out.firingTraces as unknown as object,
          uncertainty: out.uncertainty as unknown as object,
          warnings: out.warnings as unknown as object,
          engineVersion: ENGINE_VERSION_V3,
          cgrEvaluation: cgrEvaluation as unknown as object | undefined,
          pciResult: pciResult as unknown as object,
          workingMemory: workingMemory as unknown as object,
        },
      });

      await writeAuditLog({
        userId,
        action: 'CREATE',
        entityType: 'ExpertDiagnosis',
        entityId: created.id,
        newValues: {
          overall: out.overallAssessment,
          engineVersion: ENGINE_VERSION_V3,
          kbVersion: out.kbVersion,
          kbHash: out.kbHash,
          preliminar: out.pci.preliminar,
          controlesSinCalificar: out.pci.controlesSinCalificar,
          hechos: workingMemory.totalHechos,
          warnings: out.warnings.length,
        },
      }, { tx });

      return created;
    }, { timeout: 30000 });

    // Post-commit: el CPO/nivel vigente alimenta el dashboard CGR y el ciclo COSO
    await invalidateDashboardCache(estado.projectId);

    return {
      id: diagnosis.id,
      instanceId: diagnosis.instanceId,
      factorResults: out.factorResults,
      componentResults: out.componentResults,
      overallAssessment: out.overallAssessment,
      recommendations,
      firingTrace: out.firingTraces,
      uncertainty: out.uncertainty,
      warnings: out.warnings,
      engineVersion: ENGINE_VERSION_V3,
      cgrEvaluation,
      pciResult,
      workingMemory,
      createdAt: diagnosis.createdAt,
    };
  }

  async getLatestDiagnosis(instanceId: string) {
    const d = await prisma.expertDiagnosis.findFirst({
      where: { instanceId, supersededAt: null },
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
      cgrEvaluation: d.cgrEvaluation ?? null,
      pciResult: d.pciResult ?? null,
      workingMemory: d.workingMemory ?? null,
      createdAt: d.createdAt,
    };
  }

  /**
   * Sensibilidad: ¿cómo cambia la inferencia si el CPO de un factor hoja varía en `delta`?
   * Re-ejecuta el pipeline v3 completo con el CPO forzado (componente y agregado/PCI).
   */
  async sensitivityAnalysis(instanceId: string, factorId: string, delta: number) {
    const d = await prisma.expertDiagnosis.findFirst({
      where: { instanceId, supersededAt: null },
      orderBy: { createdAt: 'desc' },
      select: { engineVersion: true },
    });
    if (!d) throw AppError.notFound('No hay diagnóstico para esta instancia');
    if (d.engineVersion !== ENGINE_VERSION_V3) {
      throw AppError.badRequest('El diagnóstico fue emitido con un motor anterior; vuelva a ejecutar el diagnóstico');
    }

    const { pipelineInput } = await this.loadInstance(instanceId);
    const base = runGce018Pipeline(pipelineInput);
    const target = base.factorResults.find((f) => f.factorId === factorId);
    if (!target) throw AppError.notFound('Factor no encontrado en el diagnóstico');
    if (!target.isLeaf) throw AppError.badRequest('La sensibilidad solo aplica a factores hoja (con preguntas)');
    if (target.score === null) throw AppError.badRequest('El factor no tiene preguntas calificables');

    const baseScore = target.score;
    const hypotheticalScore = Math.max(0, Math.min(1, baseScore + delta));
    const hypo = runGce018Pipeline({ ...pipelineInput, factorCpoOverride: new Map([[factorId, hypotheticalScore]]) });

    const componentId = target.componentId;
    const baseComp = base.componentResults.find((c) => c.componentId === componentId)!;
    const hypoComp = hypo.componentResults.find((c) => c.componentId === componentId)!;

    return {
      factorId,
      delta,
      baseScore,
      hypotheticalScore: round4(hypotheticalScore),
      componentId,
      baseDefuzzed: baseComp.crispFuzzy,
      hypotheticalDefuzzed: hypoComp.crispFuzzy,
      deltaDefuzzed: round4(hypoComp.crispFuzzy - baseComp.crispFuzzy),
      baseNivel: baseComp.nivelCGR,
      hypotheticalNivel: hypoComp.nivelCGR,
      pci: {
        baseNivel: base.pci.nivelCGR,
        hypotheticalNivel: hypo.pci.nivelCGR,
        baseDefuzzed: base.pci.crispFuzzy,
        hypotheticalDefuzzed: hypo.pci.crispFuzzy,
      },
    };
  }
}

export const expertService = new ExpertService();
