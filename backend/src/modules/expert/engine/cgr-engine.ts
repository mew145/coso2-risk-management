// CGR Engine — Calificación oficial Contraloría General del Estado (Bolivia)
// Implementa metodología G/CE-018 v2 (Resolución CGR/295/2008).
// FUENTE: https://www.contraloria.gob.bo/wp-content/uploads/2022/06/20121217_328.pdf
//
// Fórmulas (pág. 49-53):
//   - Binaria por pregunta: complianceScore >= threshold → 1, sino 0
//   - VO (factor)  = N° preguntas calificables (excluyendo NA)
//   - VR (factor)  = Σ calificaciones binarias
//   - CPO (factor) = VR / VO
//   - VO (componente) = Σ VO de factores hijos
//   - FC (componente) = (Σ VO total) / N° componentes / VO_componente
//   - VOP = VO * FC,  VRP = VR * FC
//   - CPO sistema = Σ VRP / Σ VOP
// Tabla Nº 4 (niveles eficacia):
//   - CPO >= 0.67 → EFICAZ
//   - 0.34 <= CPO < 0.67 → EFICAZ_CON_SALVEDADES
//   - CPO < 0.34 → INEFICAZ
// Tabla Nº 6 (significatividad deficiencias) — inverso por nivel.
// Tabla Nº 5 (matriz diseño × eficacia) — deriveDeficiencyType.
//   Desde KB-6 se infiere con reglas de producción (knowledge-base/gce018-produccion.ts),
//   no con if/else: el conocimiento vive en la base y el motor lo encadena.

import { encadenarHaciaAdelante, type ResultadoEncadenamiento } from './production.js';
import { REGLAS_PRODUCCION_GCE018, H } from './knowledge-base/gce018-produccion.js';

export type NivelEficacia = 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ';

export type SignificatividadDeficiencia =
  | 'NO_SIGNIFICATIVAS'
  | 'SIGNIFICATIVAS'
  | 'MUY_SIGNIFICATIVAS';

export type DeficiencyType =
  | 'CONTROL_INEXISTENTE'   // diseño=NO, eficacia=0
  | 'CONTROL_NO_DISENADO'   // diseño=NO, eficacia=1
  | 'CONTROL_MAL_APLICADO'  // diseño=SI, eficacia=0
  | 'NINGUNA';              // diseño=SI, eficacia=1

export interface CGRConfig {
  binaryThreshold: number;   // default 3 (complianceScore≥3 → 1)
}

export const DEFAULT_CGR_CONFIG: CGRConfig = { binaryThreshold: 3 };

export interface CGRQuestionInput {
  questionId: string;
  designAnswer: string | null;   // 'SI' | 'NO' | 'NA' | null
  complianceScore: number | null;
}

export interface CGRFactorInput {
  factorId: string;
  name: string;
  code: string | null;
  /** Factor padre (árbol: subcomponente → sistema). null/undefined = factor raíz del componente */
  parentId?: string | null;
  /** Solo los factores hoja tienen controles */
  questions: CGRQuestionInput[];
}

export interface CGRComponentInput {
  componentId: string;
  name: string;
  factors: CGRFactorInput[];
}

export interface CGRSystemInput {
  components: CGRComponentInput[];
}

export interface CGRFactorResult {
  factorId: string;
  name: string;
  code: string | null;
  vo: number;
  vr: number;
  cpo: number;       // 0 si vo=0
  naCount: number;
  parentId: string | null;
  isLeaf: boolean;
  /** FC entre hermanos (cuadro resumen del formulario): (ΣVO hermanos / n) / VO */
  fc: number;
}

export interface CGRComponentResult {
  componentId: string;
  componentName: string;
  vo: number;
  vr: number;
  cpo: number;
  fc: number;
  vop: number;
  vrp: number;
  nivel: NivelEficacia;
  significatividadDeficiencias: SignificatividadDeficiencia;
  naCount: number;
  /** VO = 0 (todo N/A o sin controles): no evaluable; el nivel no debe mostrarse */
  sinDatos: boolean;
  factors: CGRFactorResult[];
}

export interface CGRSystemResult {
  components: CGRComponentResult[];
  totalVO: number;
  totalVRP: number;
  totalVOP: number;
  cpoSystem: number;
  nivelSystem: NivelEficacia;
  significatividadSystem: SignificatividadDeficiencia;
  conclusion: string;
  config: CGRConfig;
}

// ── Funciones puras ─────────────────────────────────────────────────────────

export function deriveBinary(
  complianceScore: number | null | undefined,
  threshold: number,
): 0 | 1 {
  return (complianceScore ?? 0) >= threshold ? 1 : 0;
}

export function deriveDeficiencyType(
  designAnswer: string | null | undefined,
  complianceScore: number | null | undefined,
  threshold = DEFAULT_CGR_CONFIG.binaryThreshold,
): DeficiencyType | null {
  const res = inferirDeficienciaControl(designAnswer, deriveBinary(complianceScore, threshold));
  return (res?.hechos[H.TIPO] as DeficiencyType | undefined) ?? null;
}

/**
 * Inferencia simbólica sobre UN control: encadena las reglas de producción de la
 * Tabla Nº 5 (tipo de deficiencia), Tabla Nº 6 (significatividad según el nivel del
 * componente) y p. 79 (subtítulo, condición y causa del hallazgo).
 * Devuelve null si el control no se evalúa (diseño N/A o sin respuesta).
 */
export function inferirDeficienciaControl(
  designAnswer: string | null | undefined,
  eficacia: 0 | 1,
  nivelComponente?: NivelEficacia | null,
): ResultadoEncadenamiento | null {
  if (designAnswer !== 'SI' && designAnswer !== 'NO') return null;
  return encadenarHaciaAdelante(
    {
      [H.DISENO]: designAnswer,
      [H.EFICACIA]: eficacia,
      ...(nivelComponente ? { [H.NIVEL_COMPONENTE]: nivelComponente } : {}),
    },
    REGLAS_PRODUCCION_GCE018,
  );
}

export function classifyByCPO(cpo: number): NivelEficacia {
  if (cpo >= 0.67) return 'EFICAZ';
  if (cpo >= 0.34) return 'EFICAZ_CON_SALVEDADES';
  return 'INEFICAZ';
}

export function classifyDeficiency(cpo: number): SignificatividadDeficiencia {
  if (cpo >= 0.67) return 'NO_SIGNIFICATIVAS';
  if (cpo >= 0.34) return 'SIGNIFICATIVAS';
  return 'MUY_SIGNIFICATIVAS';
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function buildConclusion(
  nivel: NivelEficacia,
  clientName = '[la entidad evaluada]',
): string {
  if (nivel === 'EFICAZ') {
    return `El Proceso de Control Interno evaluado de ${clientName} es EFICAZ sin perjuicio de las deficiencias mencionadas en los resultados de la evaluación.`;
  }
  if (nivel === 'EFICAZ_CON_SALVEDADES') {
    return `El Proceso de Control Interno evaluado de ${clientName} es EFICAZ CON SALVEDADES debido a los efectos significativos de las deficiencias mencionadas en los resultados de la evaluación.`;
  }
  return `El Proceso de Control Interno evaluado de ${clientName} es INEFICAZ debido a los efectos muy significativos de las deficiencias mencionadas en los resultados de la evaluación.`;
}

// ── Motor principal ─────────────────────────────────────────────────────────

export function computeCGRSystem(
  input: CGRSystemInput,
  config: CGRConfig = DEFAULT_CGR_CONFIG,
  clientName?: string,
): CGRSystemResult {
  const threshold = config.binaryThreshold;

  // Step 1: VO/VR por factor hoja; CPO con FC por nivel (cuadros resumen F-6209..F-6213:
  // cada factor/subcomponente/sistema hermano pesa igual ⇒ CPO padre = promedio de CPO hijos con VO>0)
  const componentsTmp = input.components.map((c) => {
    const ids = new Set(c.factors.map((f) => f.factorId));
    const parentOf = (f: CGRFactorInput) => (f.parentId && ids.has(f.parentId) ? f.parentId : null);
    const children = new Map<string, CGRFactorInput[]>();
    for (const f of c.factors) {
      const p = parentOf(f);
      if (p) children.set(p, [...(children.get(p) ?? []), f]);
    }
    const leafStats = new Map<string, { vo: number; vr: number; na: number }>();
    for (const f of c.factors) {
      if (children.has(f.factorId)) continue;
      let vo = 0;
      let vr = 0;
      let na = 0;
      for (const q of f.questions) {
        if (q.designAnswer === 'NA' || q.designAnswer === null || q.designAnswer === undefined) {
          na++;
          continue;
        }
        vo++;
        vr += deriveBinary(q.complianceScore, threshold);
      }
      leafStats.set(f.factorId, { vo, vr, na });
    }
    const memo = new Map<string, { vo: number; vr: number; na: number; cpo: number | null }>();
    const resolve = (f: CGRFactorInput): { vo: number; vr: number; na: number; cpo: number | null } => {
      const m = memo.get(f.factorId);
      if (m) return m;
      const kids = children.get(f.factorId);
      let r: { vo: number; vr: number; na: number; cpo: number | null };
      if (!kids) {
        const l = leafStats.get(f.factorId)!;
        r = { ...l, cpo: l.vo === 0 ? null : l.vr / l.vo };
      } else {
        const rs = kids.map(resolve);
        const cpos = rs.map((x) => x.cpo).filter((x): x is number => x !== null);
        r = {
          vo: rs.reduce((a, x) => a + x.vo, 0),
          vr: rs.reduce((a, x) => a + x.vr, 0),
          na: rs.reduce((a, x) => a + x.na, 0),
          cpo: cpos.length === 0 ? null : cpos.reduce((a, b) => a + b, 0) / cpos.length,
        };
      }
      memo.set(f.factorId, r);
      return r;
    };
    const roots = c.factors.filter((f) => parentOf(f) === null);
    const rootRes = roots.map(resolve);
    const fcAmongSiblings = (f: CGRFactorInput): number => {
      const p = parentOf(f);
      const sibs = p ? children.get(p)! : roots;
      const vos = sibs.map((x) => resolve(x).vo).filter((v) => v > 0);
      const vo = resolve(f).vo;
      return vo === 0 || vos.length === 0 ? 0 : round4(vos.reduce((a, b) => a + b, 0) / vos.length / vo);
    };
    const factorResults: CGRFactorResult[] = c.factors.map((f) => {
      const r = resolve(f);
      return {
        factorId: f.factorId,
        name: f.name,
        code: f.code,
        vo: r.vo,
        vr: r.vr,
        cpo: r.cpo === null ? 0 : round4(r.cpo),
        naCount: r.na,
        parentId: parentOf(f),
        isLeaf: !children.has(f.factorId),
        fc: fcAmongSiblings(f),
      };
    });
    const rootCpos = rootRes.map((x) => x.cpo).filter((x): x is number => x !== null);
    return {
      componentId: c.componentId,
      componentName: c.name,
      vo: rootRes.reduce((a, x) => a + x.vo, 0),
      vr: rootRes.reduce((a, x) => a + x.vr, 0),
      naCount: rootRes.reduce((a, x) => a + x.na, 0),
      cpoFC: rootCpos.length === 0 ? null : rootCpos.reduce((a, b) => a + b, 0) / rootCpos.length,
      factors: factorResults,
    };
  });

  // Step 2: total VO + FC normalization (igualdad importancia entre componentes)
  const totalVO = componentsTmp.reduce((acc, c) => acc + c.vo, 0);
  const nComponents = componentsTmp.length;
  const idealPerComponent = nComponents > 0 ? totalVO / nComponents : 0;

  const components: CGRComponentResult[] = componentsTmp.map((c) => {
    const fc = c.vo === 0 ? 0 : idealPerComponent / c.vo;
    const cpo = c.cpoFC ?? 0;
    const vop = c.vo * fc;
    // VRP = CPO(con FC interno) × VOP: equivale a ΣVRP de los factores corregidos
    const vrp = cpo * vop;
    return {
      componentId: c.componentId,
      componentName: c.componentName,
      vo: c.vo,
      vr: c.vr,
      cpo: round4(cpo),
      fc: round4(fc),
      vop: round4(vop),
      vrp: round4(vrp),
      nivel: classifyByCPO(cpo),
      significatividadDeficiencias: classifyDeficiency(cpo),
      naCount: c.naCount,
      sinDatos: c.cpoFC === null,
      factors: c.factors,
    };
  });

  // Step 3: system-level aggregation
  const totalVOP = components.reduce((acc, c) => acc + c.vop, 0);
  const totalVRP = components.reduce((acc, c) => acc + c.vrp, 0);
  const cpoSystem = totalVOP === 0 ? 0 : totalVRP / totalVOP;
  const nivelSystem = classifyByCPO(cpoSystem);

  return {
    components,
    totalVO,
    totalVOP: round4(totalVOP),
    totalVRP: round4(totalVRP),
    cpoSystem: round4(cpoSystem),
    nivelSystem,
    significatividadSystem: classifyDeficiency(cpoSystem),
    conclusion: buildConclusion(nivelSystem, clientName),
    config,
  };
}
