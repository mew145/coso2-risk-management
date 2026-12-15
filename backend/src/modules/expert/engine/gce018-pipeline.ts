// Motor de inferencia v3 — encadenamiento hacia adelante sobre la memoria de trabajo,
// con la base de conocimiento G/CE-018 v2.
//
//   Hechos iniciales (respuestas)
//     → eficacia 0/1 por pregunta              (§5.16.2 f)
//     → VR/VO/CPO por factor y componente      (§5.16.2 j-k)
//     → CPO del PCI (FC, igualdad componentes) (Tabla Nº 5, p. 53)
//     → fuzzificación con la Tabla Nº 4        (p. 52)
//     → reglas scope=COMPONENTE (Mamdani)      (Tabla Nº 4)
//     → reglas scope=PCI (Mamdani)             (Tabla Nº 4 + p. 81)
//     → reglas de recomendación                (Tabla Nº 6, p. 78-79)
//
// Función PURA (sin BD): el servicio carga datos, llama runGce018Pipeline y persiste.

import { createHash } from 'node:crypto';
import { applyMF } from './mfs.js';
import { evaluateRuleNode } from './rules.js';
import { buildComponentTrace } from './explain.js';
import { computeUncertainty } from './uncertainty.js';
import { classifyByCPO, deriveBinary, inferirDeficienciaControl, type NivelEficacia } from './cgr-engine.js';
import { H as HP, REGLAS_PRODUCCION_GCE018 } from './knowledge-base/gce018-produccion.js';
import {
  DEFAULT_ENGINE_CONFIG,
  ETIQUETA_CGR,
  type ComponentFiringTrace,
  type ComponentUncertainty,
  type EngineConfig,
  type FuzzyRuleInput,
  type Linguistic,
  type Memberships,
  type OutputMFSet,
  type RuleNode,
} from './types.js';
import {
  FUENTE_CPO,
  FUENTE_CPO_FC,
  FUENTE_CPO_PCI,
  FUENTE_EFICACIA_BINARIA,
  FUENTE_MF,
  FUENTE_NA,
  FUENTE_SIN_CALIFICAR,
  KB_VERSION,
  MF_TABLA4,
  VAR,
} from './knowledge-base/gce018.js';
import { WorkingMemory, clave } from './working-memory.js';

export const ENGINE_VERSION_V3 = 'v3-gce018';

const LEVELS: Linguistic[] = ['Deficiente', 'Aceptable', 'Satisfactorio'];

// ── Tipos de entrada/salida ──────────────────────────────────────────────────

export interface PipelineComponent {
  id: string;
  name: string;
  esAmbienteControl: boolean;
}

export interface PipelineFactor {
  id: string;
  name: string;
  code: string | null;
  componentId: string;
  parentId: string | null;
}

export interface PipelineQuestion {
  id: string;
  factorId: string;
}

export interface PipelineResponse {
  mainQuestionId: string;
  designAnswer: string | null;
  complianceScore: number | null;
  /** Justificación de N/A en papeles de trabajo (§5.16.2 d, p. 50) */
  naJustification?: string | null;
}

export interface RecommendationRuleInput {
  id: string;
  name: string;
  scope: string;           // 'component' | 'factor' | 'global'
  scopeId: string | null;
  antecedent: RuleNode;
  templateEs: string;
  severity: string;
  minMu: number;
  source?: string | null;
}

export interface PipelineInput {
  components: PipelineComponent[];
  factors: PipelineFactor[];
  questions: PipelineQuestion[];
  responses: PipelineResponse[];
  binaryThreshold: number;
  componentRules: FuzzyRuleInput[];   // scope=COMPONENTE (componentId null = genérica)
  pciRules: FuzzyRuleInput[];         // scope=PCI
  recommendationRules: RecommendationRuleInput[];
  factorMFs?: Map<string, OutputMFSet>;      // override por factor (BD); default Tabla Nº 4
  outputMFs?: Map<string, OutputMFSet>;      // override por componente (BD); default Tabla Nº 4
  engineConfig?: Map<string, EngineConfig>;  // por componente
  /** Análisis de sensibilidad: fuerza el CPO de factores hoja (0-1) */
  factorCpoOverride?: Map<string, number>;
  /**
   * CPO del Ambiente de Control (F-6209) diagnosticado en OTRA instancia del mismo proyecto.
   * Cada formulario es una instancia: sin esto, GCE-AC no podría aplicarse a F-6210..F-6213 (p. 53).
   */
  ambienteControlExterno?: { cpo: number; instanceId: string; diagnosisId?: string; diagnosticadoEn?: string; aprobado?: boolean } | null;
  /** Qué se evalúa: nombre del formulario/componente (instancia) o 'Proceso de Control Interno'. */
  nombreEvaluacion?: string;
}

export interface Recomendacion {
  code: string;
  severity: string;
  texto: string;
  mu: number;
  sujeto: string;
  fuente: string | null;
}

export interface FactorResultV3 {
  factorId: string;
  name: string;
  code: string | null;
  parentId: string | null;
  componentId: string;
  isLeaf: boolean;
  vr: number;
  vo: number;
  score: number | null;             // = CPO (null si VO=0)
  memberships: Memberships;
  /** null = sin datos (VO = 0): no debe mostrarse como ningún nivel */
  linguistic: Linguistic | null;
  nivelCGR: string;
}

export interface ComponentResultV3 {
  componentId: string;
  name: string;
  vr: number;
  vo: number;
  score: number | null;             // = CPO
  cpo: number | null;
  nivelTabla4: NivelEficacia | null; // clasificación nítida de la guía
  crispFuzzy: number;                // salida defuzzificada
  memberships: Memberships;          // salida inferida
  /** null = sin datos (VO = 0) */
  linguistic: Linguistic | null;
  nivelCGR: string;
  rulesFired: number;
  /** Inferencia simbólica por control (reglas de producción Tabla Nº 5, Nº 6 y p. 79) */
  deficiencias: ResumenDeficiencias;
}

export interface ResumenDeficiencias {
  /** Controles con diseño SI/NO evaluados por las reglas de producción */
  controlesEvaluados: number;
  porTipo: Record<string, number>;
  porSignificatividad: Record<string, number>;
  /** Veces que disparó cada regla de producción en el componente */
  reglasDisparadas: Record<string, number>;
}

export interface PciResult {
  /** Ámbito de la evaluación agregada (formulario de la instancia o PCI) */
  ambito: string;
  /** Origen del CPO de Ambiente de Control (lo usa la recomendación GCE-REC-AMBIENTE-CONTROL, p. 53) */
  ambienteControl: { origen: 'INSTANCIA' | 'PROYECTO' | 'NO_DISPONIBLE'; cpo: number | null; instanceId?: string; diagnosisId?: string; diagnosticadoEn?: string; aprobado?: boolean };
  cpo: number | null;
  nivelTabla4: NivelEficacia | null;
  inputMemberships: Memberships;
  algunComponenteIneficaz: number;
  trace: ComponentFiringTrace;
  memberships: Memberships;
  /** null = sin datos */
  linguistic: Linguistic | null;
  nivelCGR: string;
  crispFuzzy: number;
  uncertainty: ComponentUncertainty;
  /**
   * true = hay controles sin calificar: el diagnóstico es preliminar
   * (G/CE-018 p. 49: todos los controles deben ser calificados).
   */
  preliminar: boolean;
  /** Controles sin calificar: diseño vacío, o diseño SI/NO sin calificación de eficacia */
  controlesSinCalificar: number;
  /** Controles N/A sin justificación en papeles de trabajo (§5.16.2 d, p. 50) */
  naSinJustificar: number;
}

export interface PipelineOutput {
  engineVersion: typeof ENGINE_VERSION_V3;
  kbVersion: string;
  /** Huella (sha256 corta) de la base de conocimiento efectivamente cargada: reglas y MFs activas */
  kbHash: string;
  wm: WorkingMemory;
  factorResults: FactorResultV3[];
  componentResults: ComponentResultV3[];
  pci: PciResult;
  firingTraces: ComponentFiringTrace[];
  uncertainty: Record<string, ComponentUncertainty>;
  recommendations: Recomendacion[];
  warnings: string[];
  overallAssessment: string;
}

// ── Utilidades ───────────────────────────────────────────────────────────────

const ZERO: Memberships = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function roundMems(m: Memberships): Memberships {
  return { Deficiente: round4(m.Deficiente), Aceptable: round4(m.Aceptable), Satisfactorio: round4(m.Satisfactorio) };
}

export function fuzzify(x: number, mfs: OutputMFSet): Memberships {
  return {
    Deficiente: applyMF(mfs.Deficiente.type, x, mfs.Deficiente.params),
    Aceptable: applyMF(mfs.Aceptable.type, x, mfs.Aceptable.params),
    Satisfactorio: applyMF(mfs.Satisfactorio.type, x, mfs.Satisfactorio.params),
  };
}

/** Máxima pertenencia; en empate gana el nivel superior (la Tabla Nº 4 incluye el corte en el nivel superior: "0.34 ≤ CPO"). */
export function argmaxNivel(m: Memberships): Linguistic {
  let best: Linguistic = 'Satisfactorio';
  let bestV = -1;
  for (const lv of ['Satisfactorio', 'Aceptable', 'Deficiente'] as Linguistic[]) {
    if (m[lv] > bestV + 1e-9) { bestV = m[lv]; best = lv; }
  }
  return best;
}

const NIVEL_T4_LABEL: Record<NivelEficacia, string> = {
  EFICAZ: 'Eficaz',
  EFICAZ_CON_SALVEDADES: 'Eficaz con salvedades',
  INEFICAZ: 'Ineficaz',
};

/**
 * Explica por qué el nivel inferido difiere del nivel nítido de la Tabla Nº 4 ('' si coinciden).
 * Genérica: cita las reglas que dispararon con fuerza (μ ≥ 0.5) hacia un nivel distinto del de la
 * Tabla Nº 4 (p. ej. reglas agregadas por el ADMIN). Con la base G/CE-018 vigente (solo Tabla Nº 4)
 * el nivel inferido coincide con la tabla y la cadena queda vacía.
 */
export function causaAjuste(
  nivelT4: NivelEficacia | null,
  nivelInferido: string,
  rules: { code?: string | null; ruleId?: string; antecedentMu: number; consequent?: Linguistic }[],
): string {
  if (!nivelT4 || NIVEL_T4_LABEL[nivelT4] === nivelInferido) return '';
  const causas = rules
    .filter((r) => r.antecedentMu >= 0.5 && (!r.consequent || ETIQUETA_CGR[r.consequent] !== NIVEL_T4_LABEL[nivelT4]))
    .map((r) => r.code ?? (r.ruleId ? `regla ${r.ruleId.slice(0, 8)}` : 'regla manual'));
  const unicas = [...new Set(causas)];
  return `; Tabla Nº 4: ${NIVEL_T4_LABEL[nivelT4]}, ajustado por ${unicas.length ? unicas.join(', ') : 'reglas de la base de conocimiento'}`;
}

/** Huella corta (sha256, 12 hex) de la base de conocimiento cargada: reglas activas, MFs y umbral. */
export function computeKbHash(
  input: Pick<PipelineInput, 'componentRules' | 'pciRules' | 'recommendationRules' | 'factorMFs' | 'outputMFs' | 'binaryThreshold'>,
): string {
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
  const entries = (m?: Map<string, OutputMFSet>) => (m ? [...m.entries()].sort(([a], [b]) => a.localeCompare(b)) : []);
  const payload = JSON.stringify({
    umbral: input.binaryThreshold,
    reglas: byId([...input.componentRules, ...input.pciRules]).map((r) => [r.id, r.code ?? null, r.componentId, r.antecedent, r.consequent.linguisticValue, r.weight]),
    recomendaciones: byId(input.recommendationRules).map((r) => [r.id, r.name, r.scope, r.scopeId, r.antecedent, r.templateEs, r.severity, r.minMu]),
    mfFactor: entries(input.factorMFs),
    mfSalida: entries(input.outputMFs),
    // Reglas de producción (versionadas en código): cualquier cambio altera la huella
    produccion: REGLAS_PRODUCCION_GCE018.map((r) => [r.code, r.si, r.entonces]),
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 12);
}

/** CPO con Factor de Corrección: ΣVRP/ΣVOP con FC = (ΣVO/n)/VO ⇒ promedio simple de los CPO (VO > 0). */
export function cpoConFC(cpos: number[]): number | null {
  return cpos.length === 0 ? null : cpos.reduce((a, b) => a + b, 0) / cpos.length;
}

function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\$\{(\w+)\}/g, (_, k: string) => vars[k] ?? `\${${k}}`);
}

// ── Motor ────────────────────────────────────────────────────────────────────

export function runGce018Pipeline(input: PipelineInput): PipelineOutput {
  const wm = new WorkingMemory();
  const warnings: string[] = [];
  const threshold = input.binaryThreshold;

  // Índices
  const childrenByParent = new Map<string, PipelineFactor[]>();
  for (const f of input.factors) {
    if (!f.parentId) continue;
    const arr = childrenByParent.get(f.parentId) ?? [];
    arr.push(f);
    childrenByParent.set(f.parentId, arr);
  }
  const isLeaf = (id: string) => !childrenByParent.has(id);
  const factorById = new Map(input.factors.map((f) => [f.id, f]));
  const questionsByFactor = new Map<string, PipelineQuestion[]>();
  for (const q of input.questions) {
    const arr = questionsByFactor.get(q.factorId) ?? [];
    arr.push(q);
    questionsByFactor.set(q.factorId, arr);
  }
  const responseByQ = new Map<string, PipelineResponse>();
  for (const r of input.responses) responseByQ.set(r.mainQuestionId, r);

  const factorMFs = (fid: string) => input.factorMFs?.get(fid) ?? MF_TABLA4;
  const outputMFs = (cid: string) => input.outputMFs?.get(cid) ?? MF_TABLA4;
  const cfg = (cid: string) => input.engineConfig?.get(cid) ?? DEFAULT_ENGINE_CONFIG;

  // ── 1. Hechos iniciales + eficacia binaria por pregunta ──
  // Los controles sin calificar NO se tratan como N/A: se registran como SIN_CALIFICAR y el
  // diagnóstico queda marcado como preliminar (G/CE-018 p. 49: todos los controles deben calificarse).
  // El cálculo numérico se mantiene alineado con el motor CGR oficial (diseño vacío → fuera del VO;
  // diseño SI/NO sin calificación de eficacia → 0).
  let sinCalificar = 0;
  let naSinJustificar = 0;
  for (const q of input.questions) {
    const r = responseByQ.get(q.id);
    const respKey = clave.respuesta(q.id);
    wm.assert(respKey, 'RESPUESTA', {
      factorId: q.factorId,
      designAnswer: r?.designAnswer ?? null,
      complianceScore: r?.complianceScore ?? null,
    }, 'ENTRADA');

    const design = r?.designAnswer ?? null;
    if (design === null) {
      sinCalificar++;
      wm.assert(clave.eficacia(q.id), 'EFICACIA_PREGUNTA', { aplicable: false, eficacia: null, sinCalificar: true }, 'SIN_CALIFICAR', {
        fuente: `${FUENTE_SIN_CALIFICAR}; sin respuesta de diseño queda fuera del VO (como el motor CGR)`,
        dependeDe: [respKey],
      });
      continue;
    }
    if (design === 'NA') {
      const justificado = !!r?.naJustification?.trim();
      if (!justificado) naSinJustificar++;
      wm.assert(clave.eficacia(q.id), 'EFICACIA_PREGUNTA', { aplicable: false, eficacia: null, justificado }, 'EXCLUSION_NA', {
        fuente: FUENTE_NA,
        dependeDe: [respKey],
      });
      continue;
    }
    const score = r?.complianceScore ?? null;
    if (score === null) sinCalificar++;
    // La eficacia es independiente del diseño (Tabla Nº 5: diseño NO + eficacia 1 = control no diseñado que funciona)
    const eficacia = deriveBinary(score, threshold);
    wm.assert(
      clave.eficacia(q.id),
      'EFICACIA_PREGUNTA',
      { aplicable: true, eficacia, umbral: threshold, ...(score === null && { sinCalificar: true }) },
      score === null ? 'SIN_CALIFICAR' : 'EFICACIA_BINARIA',
      {
        fuente: score === null ? `${FUENTE_SIN_CALIFICAR}; sin calificación de eficacia se computa 0 (como el motor CGR)` : FUENTE_EFICACIA_BINARIA,
        dependeDe: [respKey],
      },
    );
  }
  const preliminar = sinCalificar > 0;
  if (preliminar) {
    warnings.push(`${sinCalificar} controles sin calificar: diagnóstico preliminar (G/CE-018 p. 49: todos los controles deben ser calificados)`);
  }
  if (naSinJustificar > 0) {
    warnings.push(`${naSinJustificar} controles N/A sin justificación en papeles de trabajo (G/CE-018 §5.16.2 d, p. 50)`);
  }

  // ── 2. VR/VO/CPO por factor (hojas primero, luego internos = suma de hojas descendientes) ──
  type VRVO = { vr: number; vo: number; cpo: number | null };
  const factorVRVO = new Map<string, VRVO>();

  for (const f of input.factors) {
    if (!isLeaf(f.id)) continue;
    const qs = questionsByFactor.get(f.id) ?? [];
    let vr = 0;
    let vo = 0;
    const deps: string[] = [];
    for (const q of qs) {
      const e = wm.get<{ aplicable: boolean; eficacia: 0 | 1 | null }>(clave.eficacia(q.id));
      deps.push(clave.eficacia(q.id));
      if (!e?.aplicable) continue;
      vo++;
      vr += e.eficacia ?? 0;
    }
    const override = input.factorCpoOverride?.get(f.id);
    if (override !== undefined && vo > 0) vr = Math.max(0, Math.min(1, override)) * vo;
    const v: VRVO = { vr, vo, cpo: vo === 0 ? null : vr / vo };
    factorVRVO.set(f.id, v);
    wm.assert(clave.cpoFactor(f.id), 'CPO_FACTOR', { ...v, factor: f.name }, override !== undefined ? 'SENSIBILIDAD' : 'CPO', {
      fuente: FUENTE_CPO,
      dependeDe: deps,
    });
  }

  const resolveInternal = (fid: string): VRVO => {
    const cached = factorVRVO.get(fid);
    if (cached) return cached;
    let vr = 0;
    let vo = 0;
    const childCpos: number[] = [];
    for (const ch of childrenByParent.get(fid) ?? []) {
      const c = resolveInternal(ch.id);
      vr += c.vr;
      vo += c.vo;
      if (c.cpo !== null) childCpos.push(c.cpo);
    }
    // FC: cada hijo (con VO > 0) pesa igual → CPO = ΣVRP/ΣVOP = promedio de CPO de los hijos
    const v: VRVO = { vr, vo, cpo: cpoConFC(childCpos) };
    factorVRVO.set(fid, v);
    const f = factorById.get(fid);
    wm.assert(clave.cpoFactor(fid), 'CPO_FACTOR', { ...v, factor: f?.name ?? fid, hijosEvaluados: childCpos.length }, 'CPO_FC', {
      fuente: FUENTE_CPO_FC,
      dependeDe: (childrenByParent.get(fid) ?? []).map((c) => clave.cpoFactor(c.id)),
    });
    return v;
  };
  for (const f of input.factors) if (!isLeaf(f.id)) resolveInternal(f.id);

  // Pertenencias por factor
  const factorResults: FactorResultV3[] = input.factors.map((f) => {
    const v = factorVRVO.get(f.id)!;
    const mems = v.cpo === null ? { ...ZERO } : fuzzify(v.cpo, factorMFs(f.id));
    wm.assert(clave.pertFactor(f.id), 'PERTENENCIA', roundMems(mems), 'FUZZIFICACION_TABLA4', {
      fuente: FUENTE_MF,
      dependeDe: [clave.cpoFactor(f.id)],
    });
    const lv = argmaxNivel(mems);
    return {
      factorId: f.id,
      name: f.name,
      code: f.code,
      parentId: f.parentId,
      componentId: f.componentId,
      isLeaf: isLeaf(f.id),
      vr: round4(v.vr),
      vo: v.vo,
      score: v.cpo === null ? null : round4(v.cpo),
      memberships: roundMems(mems),
      linguistic: v.cpo === null ? null : lv,
      nivelCGR: v.cpo === null ? 'Sin datos' : ETIQUETA_CGR[lv],
    };
  });

  // ── 3. CPO por componente con FC entre sus factores raíz (igual importancia, resumen F-6209..F-6213) ──
  const compVRVO = new Map<string, VRVO>();
  for (const c of input.components) {
    let vr = 0;
    let vo = 0;
    const roots = input.factors.filter((f) => f.componentId === c.id && f.parentId === null);
    const rootCpos: number[] = [];
    for (const f of roots) {
      const fv = factorVRVO.get(f.id)!;
      vr += fv.vr;
      vo += fv.vo;
      if (fv.cpo !== null) rootCpos.push(fv.cpo);
    }
    const v: VRVO = { vr, vo, cpo: cpoConFC(rootCpos) };
    compVRVO.set(c.id, v);
    wm.assert(clave.cpoComponente(c.id), 'CPO_COMPONENTE', { ...v, componente: c.name, factoresEvaluados: rootCpos.length }, 'CPO_FC', {
      fuente: FUENTE_CPO_FC,
      dependeDe: roots.map((f) => clave.cpoFactor(f.id)),
    });
    const mems = v.cpo === null ? { ...ZERO } : fuzzify(v.cpo, MF_TABLA4);
    wm.assert(clave.pertComponente(c.id), 'PERTENENCIA', roundMems(mems), 'FUZZIFICACION_TABLA4', {
      fuente: FUENTE_MF,
      dependeDe: [clave.cpoComponente(c.id)],
    });
    if (v.cpo === null) warnings.push(`Componente ${c.name}: sin preguntas calificables (VO = 0)`);
  }

  // ── 3b. Reglas de producción por control (Tabla Nº 5 → Nº 6 → p. 79) ──
  // Encadenamiento hacia adelante sobre los hechos simbólicos de cada control: diseño, eficacia
  // y nivel (Tabla Nº 4) de su componente. Cada disparo se aserta en la memoria de trabajo con
  // sus dependencias reales, de modo que la cadena del hallazgo llega hasta la respuesta.
  const componentOfFactor = (fid: string) => factorById.get(fid)?.componentId;
  const resumenDef = new Map<string, ResumenDeficiencias>();
  for (const c of input.components) {
    resumenDef.set(c.id, { controlesEvaluados: 0, porTipo: {}, porSignificatividad: {}, reglasDisparadas: {} });
  }
  const inc = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };
  for (const q of input.questions) {
    const design = responseByQ.get(q.id)?.designAnswer ?? null;
    const e = wm.get<{ aplicable: boolean; eficacia: 0 | 1 | null }>(clave.eficacia(q.id));
    if (!e?.aplicable || e.eficacia === null) continue;
    const cid = componentOfFactor(q.factorId);
    if (!cid) continue;
    const cpoComp = compVRVO.get(cid)?.cpo ?? null;
    const res = inferirDeficienciaControl(design, e.eficacia, cpoComp === null ? null : classifyByCPO(cpoComp));
    if (!res) continue;
    // Qué hecho de la memoria de trabajo respalda cada hecho del marco del control
    const origen: Record<string, string> = {
      [HP.DISENO]: clave.respuesta(q.id),
      [HP.EFICACIA]: clave.eficacia(q.id),
      [HP.NIVEL_COMPONENTE]: clave.cpoComponente(cid),
    };
    for (const d of res.disparos) {
      const k = clave.produccion(d.code, q.id);
      wm.assert(k, 'REGLA_PRODUCCION', d.aserta, d.code, {
        fuente: d.fuente,
        dependeDe: [...new Set(d.usa.map((h) => origen[h]).filter((x): x is string => !!x))],
      });
      for (const h of Object.keys(d.aserta)) origen[h] = k;
    }
    const resumen = resumenDef.get(cid)!;
    resumen.controlesEvaluados++;
    inc(resumen.porTipo, String(res.hechos[HP.TIPO]));
    if (res.hechos[HP.SIGNIFICATIVIDAD] !== undefined) inc(resumen.porSignificatividad, String(res.hechos[HP.SIGNIFICATIVIDAD]));
    for (const d of res.disparos) inc(resumen.reglasDisparadas, d.code);
  }

  // ── 4. CPO del PCI (FC → igualdad de componentes ⇒ promedio de CPO de componentes con VO>0) ──
  const evaluables = input.components.filter((c) => (compVRVO.get(c.id)?.vo ?? 0) > 0);
  const totalVO = evaluables.reduce((a, c) => a + compVRVO.get(c.id)!.vo, 0);
  const ideal = evaluables.length > 0 ? totalVO / evaluables.length : 0;
  let sumVRP = 0;
  let sumVOP = 0;
  for (const c of evaluables) {
    const v = compVRVO.get(c.id)!;
    const fc = ideal / v.vo;
    // VRP = CPO del componente (ya corregido por FC interno) × VOP
    sumVRP += (v.cpo ?? 0) * v.vo * fc;
    sumVOP += v.vo * fc;
  }
  const cpoPci = sumVOP === 0 ? null : sumVRP / sumVOP;
  wm.assert(clave.cpoPci(), 'CPO_PCI', { cpo: cpoPci, totalVO, voIdealPorComponente: ideal, componentesEvaluados: evaluables.length }, 'CPO_PCI_FC', {
    fuente: FUENTE_CPO_PCI,
    dependeDe: input.components.map((c) => clave.cpoComponente(c.id)),
  });
  const pciInputMems = cpoPci === null ? { ...ZERO } : fuzzify(cpoPci, MF_TABLA4);
  wm.assert(clave.pertPci(), 'PERTENENCIA', roundMems(pciInputMems), 'FUZZIFICACION_TABLA4', {
    fuente: FUENTE_MF,
    dependeDe: [clave.cpoPci()],
  });

  // ── 5. Inferencia por componente (reglas scope=COMPONENTE) ──
  // Ambiente de Control: en la misma instancia (F-6209) o en otra instancia del proyecto
  const ac = input.components.find((c) => c.esAmbienteControl);
  const acExt = input.ambienteControlExterno ?? null;
  let acMems: Memberships = { ...ZERO };
  let acOrigen: PciResult['ambienteControl'] = { origen: 'NO_DISPONIBLE', cpo: null };
  const acDeps: string[] = [];
  if (ac) {
    acMems = wm.require<Memberships>(clave.pertComponente(ac.id));
    acOrigen = { origen: 'INSTANCIA', cpo: compVRVO.get(ac.id)?.cpo ?? null };
    acDeps.push(clave.pertComponente(ac.id));
  } else if (acExt) {
    wm.assert(clave.cpoAmbienteControlProyecto(), 'CPO_COMPONENTE', { cpo: acExt.cpo, componente: 'Ambiente de Control (proyecto)', instanceId: acExt.instanceId }, 'DIAGNOSTICO_F6209', {
      fuente: `${FUENTE_CPO}; G/CE-018 v2, p. 53 (influencia del Ambiente de Control sobre el resto de componentes)`,
    });
    acMems = fuzzify(acExt.cpo, MF_TABLA4);
    wm.assert(clave.pertAmbienteControlProyecto(), 'PERTENENCIA', roundMems(acMems), 'FUZZIFICACION_TABLA4', {
      fuente: FUENTE_MF,
      dependeDe: [clave.cpoAmbienteControlProyecto()],
    });
    acOrigen = {
      origen: 'PROYECTO',
      cpo: round4(acExt.cpo),
      instanceId: acExt.instanceId,
      ...(acExt.diagnosisId && { diagnosisId: acExt.diagnosisId }),
      ...(acExt.diagnosticadoEn && { diagnosticadoEn: acExt.diagnosticadoEn }),
      ...(acExt.aprobado !== undefined && { aprobado: acExt.aprobado }),
    };
    acDeps.push(clave.pertAmbienteControlProyecto());
  } else {
    warnings.push('Ambiente de Control (F-6209) sin diagnóstico con datos en el proyecto: no se puede evaluar su influencia (G/CE-018 p. 53)');
  }

  // Mapa de pertenencias para factores (permite reglas manuales por factorId)
  const factorMemMap = new Map<string, Memberships>();
  for (const fr of factorResults) factorMemMap.set(fr.factorId, fr.memberships);

  const firingTraces: ComponentFiringTrace[] = [];
  const uncertainty: Record<string, ComponentUncertainty> = {};
  const componentResults: ComponentResultV3[] = [];

  for (const c of input.components) {
    const v = compVRVO.get(c.id)!;
    const selfMems = wm.require<Memberships>(clave.pertComponente(c.id));
    const vars = new Map(factorMemMap);
    vars.set(VAR.SELF, selfMems);
    // El Ambiente de Control no es antecedente de sí mismo (misma instancia F-6209)
    if (c.id !== ac?.id) vars.set(VAR.AMBIENTE_CONTROL, acMems);

    const rules = input.componentRules.filter((r) => r.componentId === null || r.componentId === c.id);
    const config = cfg(c.id);

    let memberships: Memberships;
    let crisp: number;
    let rulesFired = 0;

    if (v.cpo === null) {
      memberships = { ...ZERO };
      crisp = 0;
      firingTraces.push({ componentId: c.id, rules: [], defuzzedOutput: 0, outputMemberships: { ...ZERO }, warning: `Componente ${c.name}: sin datos` });
    } else {
      const { trace } = buildComponentTrace(c.id, rules, vars, outputMFs(c.id), config);
      firingTraces.push(trace);
      rulesFired = trace.rules.length;
      memberships = trace.outputMemberships;
      crisp = trace.defuzzedOutput;
      if (rulesFired === 0) {
        warnings.push(`Componente ${c.name}: ninguna regla de la base de conocimiento disparó; se usa la clasificación de la Tabla Nº 4`);
        memberships = selfMems;
        crisp = v.cpo;
      }
    }

    const lv = argmaxNivel(memberships);
    wm.assert(clave.infComponente(c.id), 'INFERENCIA_COMPONENTE', {
      componente: c.name,
      memberships: roundMems(memberships),
      nivel: v.cpo === null ? null : ETIQUETA_CGR[lv],
      salidaDefuzzificada: round4(crisp),
      reglasDisparadas: firingTraces[firingTraces.length - 1]!.rules.map((r) => ({ code: r.code ?? r.ruleId, mu: round4(r.antecedentMu), consecuente: ETIQUETA_CGR[r.consequent] })),
    }, 'MAMDANI_COMPONENTE', {
      dependeDe: c.id === ac?.id ? [clave.pertComponente(c.id)] : [clave.pertComponente(c.id), ...acDeps],
    });

    uncertainty[c.id] = computeUncertainty(memberships);
    componentResults.push({
      componentId: c.id,
      name: c.name,
      vr: round4(v.vr),
      vo: v.vo,
      score: v.cpo === null ? null : round4(v.cpo),
      cpo: v.cpo === null ? null : round4(v.cpo),
      nivelTabla4: v.cpo === null ? null : classifyByCPO(v.cpo),
      crispFuzzy: round4(crisp),
      memberships: roundMems(memberships),
      linguistic: v.cpo === null ? null : lv,
      nivelCGR: v.cpo === null ? 'Sin datos' : ETIQUETA_CGR[lv],
      rulesFired,
      deficiencias: resumenDef.get(c.id)!,
    });
  }

  // ── 6. Inferencia del PCI (reglas scope=PCI) ──
  const conDatos = componentResults.filter((c) => c.cpo !== null);
  const algunIneficaz = conDatos.length === 0 ? 0 : Math.max(...conDatos.map((c) => c.memberships.Deficiente));
  const algunMems: Memberships = {
    Deficiente: algunIneficaz,
    Aceptable: conDatos.length === 0 ? 0 : Math.max(...conDatos.map((c) => c.memberships.Aceptable)),
    Satisfactorio: conDatos.length === 0 ? 0 : Math.min(...conDatos.map((c) => c.memberships.Satisfactorio)),
  };
  const pciVars = new Map<string, Memberships>([
    [VAR.PCI, pciInputMems],
    [VAR.ALGUN_COMPONENTE, algunMems],
    [VAR.AMBIENTE_CONTROL, acMems],
  ]);
  // Config del agregado: la del único componente de la instancia (formularios CGR) o la DEFAULT
  const pciConfig = input.components.length === 1 ? cfg(input.components[0]!.id) : DEFAULT_ENGINE_CONFIG;
  const { trace: pciTrace } = buildComponentTrace('PCI', input.pciRules, pciVars, MF_TABLA4, pciConfig);
  let pciMems = pciTrace.outputMemberships;
  let pciCrisp = pciTrace.defuzzedOutput;
  if (cpoPci === null) {
    pciMems = { ...ZERO };
    pciCrisp = 0;
  } else if (pciTrace.rules.length === 0) {
    warnings.push('PCI: ninguna regla de la base de conocimiento disparó; se usa la clasificación de la Tabla Nº 4');
    pciMems = pciInputMems;
    pciCrisp = cpoPci;
  }
  const pciLv = argmaxNivel(pciMems);
  const pciAjuste = cpoPci === null ? '' : causaAjuste(classifyByCPO(cpoPci), ETIQUETA_CGR[pciLv], pciTrace.rules);
  const pciUnc = computeUncertainty(pciMems);
  wm.assert(clave.infPci(), 'INFERENCIA_PCI', {
    memberships: roundMems(pciMems),
    nivel: cpoPci === null ? null : ETIQUETA_CGR[pciLv],
    salidaDefuzzificada: round4(pciCrisp),
    algunComponenteIneficaz: round4(algunIneficaz),
    reglasDisparadas: pciTrace.rules.map((r) => ({ code: r.code ?? r.ruleId, mu: round4(r.antecedentMu), consecuente: ETIQUETA_CGR[r.consequent] })),
  }, 'MAMDANI_PCI', {
    dependeDe: [clave.pertPci(), ...input.components.map((c) => clave.infComponente(c.id))],
  });

  const nombreEvaluacion = input.nombreEvaluacion ?? 'Proceso de Control Interno';
  const pci: PciResult = {
    ambito: nombreEvaluacion,
    ambienteControl: acOrigen,
    cpo: cpoPci === null ? null : round4(cpoPci),
    nivelTabla4: cpoPci === null ? null : classifyByCPO(cpoPci),
    inputMemberships: roundMems(pciInputMems),
    algunComponenteIneficaz: round4(algunIneficaz),
    trace: { ...pciTrace, outputMemberships: roundMems(pciTrace.outputMemberships) },
    memberships: roundMems(pciMems),
    linguistic: cpoPci === null ? null : pciLv,
    nivelCGR: cpoPci === null ? 'Sin datos' : ETIQUETA_CGR[pciLv],
    crispFuzzy: round4(pciCrisp),
    uncertainty: pciUnc,
    preliminar,
    controlesSinCalificar: sinCalificar,
    naSinJustificar,
  };

  // ── 7. Reglas de recomendación ──
  const recommendations: Recomendacion[] = [];
  const fmt = (n: number | null) => (n === null ? 'N/D' : n.toFixed(2));
  const fire = (r: RecommendationRuleInput, mems: Map<string, Memberships>, sujeto: string, vars: Record<string, string>, deps: string[]) => {
    const mu = evaluateRuleNode(r.antecedent, mems);
    if (mu < r.minMu) return;
    const texto = render(r.templateEs, vars);
    recommendations.push({ code: r.name, severity: r.severity, texto, mu: round4(mu), sujeto, fuente: r.source ?? null });
    wm.assert(clave.recomendacion(r.name, sujeto), 'RECOMENDACION', { texto, severity: r.severity, mu: round4(mu) }, r.name, {
      ...(r.source && { fuente: r.source }),
      dependeDe: deps,
    });
  };

  for (const r of input.recommendationRules) {
    if (r.scope === 'global') {
      const mems = new Map<string, Memberships>([[VAR.PCI, pciMems], [VAR.AMBIENTE_CONTROL, acMems]]);
      fire(r, mems, 'PCI', { nombre: nombreEvaluacion, codigo: 'PCI', cpo: fmt(pci.cpo), nivel: pci.nivelCGR, ajuste: pciAjuste }, [clave.infPci(), ...acDeps]);
    } else if (r.scope === 'component') {
      for (const cr of componentResults) {
        if (cr.cpo === null) continue;
        if (r.scopeId && r.scopeId !== cr.componentId) continue;
        const mems = new Map<string, Memberships>([[VAR.SELF, cr.memberships]]);
        if (cr.componentId !== ac?.id) mems.set(VAR.AMBIENTE_CONTROL, acMems);
        const trace = firingTraces.find((t) => t.componentId === cr.componentId);
        const ajuste = causaAjuste(cr.nivelTabla4, cr.nivelCGR, trace?.rules ?? []);
        fire(r, mems, cr.componentId, { nombre: cr.name, codigo: cr.name, cpo: fmt(cr.cpo), nivel: cr.nivelCGR, ajuste, componentName: cr.name, score: fmt(cr.cpo) }, [clave.infComponente(cr.componentId)]);
      }
    } else if (r.scope === 'factor') {
      for (const fr of factorResults) {
        if (!fr.isLeaf || fr.score === null) continue;
        if (r.scopeId && r.scopeId !== fr.factorId) continue;
        const mems = new Map<string, Memberships>([[VAR.SELF, fr.memberships], [fr.factorId, fr.memberships]]);
        // COMPONENTE: salida inferida del componente del factor (antecedentes compuestos factor Y componente)
        const comp = componentResults.find((c) => c.componentId === fr.componentId);
        const compDeps: string[] = [];
        if (comp && comp.cpo !== null) {
          mems.set(VAR.COMPONENTE, comp.memberships);
          compDeps.push(clave.infComponente(comp.componentId));
        }
        fire(r, mems, fr.factorId, { nombre: fr.name, codigo: fr.code ?? 'N/A', cpo: fmt(fr.score), nivel: fr.nivelCGR, ajuste: '', factorName: fr.name, score: fmt(fr.score), componente: comp?.name ?? 'N/D' }, [clave.pertFactor(fr.factorId), ...compDeps]);
      }
    }
  }
  const sevOrder: Record<string, number> = { critical: 0, warning: 1, info: 2 };
  recommendations.sort((a, b) => (sevOrder[a.severity] ?? 3) - (sevOrder[b.severity] ?? 3) || b.mu - a.mu);

  const overallAssessment = cpoPci === null
    ? 'Sin datos suficientes'
    : `${ETIQUETA_CGR[pciLv]} (CPO ${cpoPci.toFixed(2)}${pciAjuste})`;

  return {
    engineVersion: ENGINE_VERSION_V3,
    kbVersion: KB_VERSION,
    kbHash: computeKbHash(input),
    wm,
    factorResults,
    componentResults,
    pci,
    firingTraces,
    uncertainty,
    recommendations,
    warnings,
    overallAssessment,
  };
}
