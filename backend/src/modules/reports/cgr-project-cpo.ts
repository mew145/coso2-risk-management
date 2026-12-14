/**
 * CPO del Proceso de Control Interno (PCI) a nivel PROYECTO — G/CE-018 v2.
 *
 * Fuente única de verdad compartida por el Informe Ejecutivo CGR (§7.2.1) y el
 * dashboard CGR (dashboard.service). Función PURA: recibe las evaluaciones CGR
 * vigentes de cada instancia y devuelve el cuadro resumen del PCI.
 *
 * Reglas (G/CE-018 v2 §5.16.2 j-k, Tabla Nº 4 y cuadro resumen p. 52):
 *  - Cada cuestionario (F-6209..F-6213) evalúa UN componente del PCI. Los
 *    formularios legacy "-CE18" se agrupan con su código base.
 *  - CPO del componente = CPO del formulario calculado por el motor CGR (FC por nivel).
 *  - Componentes sin datos (VO = 0, todo N/A) se EXCLUYEN: no cuentan como CPO 0.
 *  - FC = (ΣVO / n) / VO, con n = número de componentes evaluados (con datos).
 *    VOP = VO × FC ;  VRP = CPO × VOP ;  CPO PCI = ΣVRP / ΣVOP.
 *  - Si no están evaluados los 5 componentes, la evaluación del PCI es PARCIAL
 *    (`completo = false`): no debe presentarse como conclusión completa.
 */
import { classifyByCPO, classifyDeficiency } from '../expert/engine/cgr-engine.js';

export const CGR_FORM_CODES = ['F-6209', 'F-6210', 'F-6211', 'F-6212', 'F-6213'] as const;

export const CGR_FORM_COMPONENT: Record<string, string> = {
  'F-6209': 'Ambiente de Control',
  'F-6210': 'Evaluación de Riesgos',
  'F-6211': 'Actividades de Control',
  'F-6212': 'Información y Comunicación',
  'F-6213': 'Supervisión',
};

export type NivelEficaciaStr = 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ';
export type SignificatividadStr = 'MUY_SIGNIFICATIVAS' | 'SIGNIFICATIVAS' | 'NO_SIGNIFICATIVAS';

/** Quita el sufijo legacy "-CE18" (y espacios) del código de formulario. */
export function normalizeFormCode(code: string | null | undefined): string {
  return (code ?? '').trim().replace(/-CE18$/i, '');
}

export function isCgrFormCode(code: string): boolean {
  return (CGR_FORM_CODES as readonly string[]).includes(normalizeFormCode(code));
}

/**
 * Umbral binario de eficacia según la escala del cuestionario (§5.16.2 f):
 * BINARIA (0/1) → 1; escala 0-5 legacy → umbral configurado (default 3).
 */
export function thresholdForEscala(escala: string | null | undefined, configured?: number | null): number {
  if (escala === 'BINARIA') return 1;
  return configured ?? 3;
}

/** Forma mínima del JSON `ExpertDiagnosis.cgrEvaluation` que consumimos. */
interface StoredCgrComponent {
  componentId?: string;
  componentName?: string;
  vo?: number;
  vr?: number;
  cpo?: number;
  naCount?: number;
  sinDatos?: boolean;
  factors?: Array<{ factorId?: string; name?: string; code?: string | null; vo?: number; vr?: number; cpo?: number; parentId?: string | null }>;
}

export interface ProjectCpoInstanceInput {
  instanceId: string;
  formCode: string;
  templateName?: string | null;
  /** cgrEvaluation del diagnóstico VIGENTE (supersededAt null); null si no hay diagnóstico */
  cgrEvaluation: unknown;
}

export interface ProjectCpoFactor {
  name: string;
  code: string | null;
  vo: number;
  vr: number;
  cpo: number | null;
}

export interface ProjectCpoForm {
  formCode: string;
  componentName: string;
  componentIds: string[];
  instanceIds: string[];
  /** true si alguna instancia del formulario tiene diagnóstico vigente */
  diagnosticado: boolean;
  /** VO = 0 en todas las instancias diagnosticadas (o sin diagnóstico) → excluido */
  sinDatos: boolean;
  vo: number;
  vr: number;
  naCount: number;
  cpo: number | null;
  fc: number | null;
  vop: number | null;
  vrp: number | null;
  nivel: NivelEficaciaStr | null;
  significatividad: SignificatividadStr | null;
  factors: ProjectCpoFactor[];
}

export interface ProjectCpoResult {
  forms: ProjectCpoForm[];
  /** n = componentes evaluados (con datos) */
  n: number;
  totalVO: number;
  totalVOP: number;
  totalVRP: number;
  cpo: number | null;
  nivel: NivelEficaciaStr | null;
  significatividad: SignificatividadStr | null;
  /** true solo si los 5 formularios F-6209..F-6213 tienen diagnóstico vigente con datos */
  completo: boolean;
  /** Formularios oficiales sin instancia o sin diagnóstico vigente */
  formsFaltantes: string[];
  /** Formularios diagnosticados pero sin controles calificables (VO = 0) */
  formsSinDatos: string[];
  /** Códigos de plantillas que no son F-6209..F-6213 (ignorados en el PCI) */
  formsNoOficiales: string[];
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function computeProjectCPO(instances: ProjectCpoInstanceInput[]): ProjectCpoResult {
  type Acc = {
    formCode: string;
    componentName: string;
    componentIds: Set<string>;
    instanceIds: string[];
    diagnosticado: boolean;
    vo: number;
    vr: number;
    na: number;
    cpoWeighted: number; // Σ cpo × vo de componentes con datos
    factors: Map<string, { name: string; code: string | null; vo: number; vr: number; cpoW: number }>;
  };
  const acc = new Map<string, Acc>();
  const noOficiales = new Set<string>();

  for (const inst of instances) {
    const code = normalizeFormCode(inst.formCode);
    if (!isCgrFormCode(code)) {
      noOficiales.add(inst.formCode);
      continue;
    }
    const a: Acc = acc.get(code) ?? {
      formCode: code,
      componentName: CGR_FORM_COMPONENT[code] ?? inst.templateName ?? code,
      componentIds: new Set<string>(),
      instanceIds: [],
      diagnosticado: false,
      vo: 0,
      vr: 0,
      na: 0,
      cpoWeighted: 0,
      factors: new Map(),
    };
    a.instanceIds.push(inst.instanceId);
    const ev = inst.cgrEvaluation as { components?: StoredCgrComponent[] } | null | undefined;
    if (ev && Array.isArray(ev.components)) {
      a.diagnosticado = true;
      for (const c of ev.components) {
        if (c.componentId) a.componentIds.add(c.componentId);
        const vo = Number(c.vo ?? 0);
        a.na += Number(c.naCount ?? 0);
        const sinDatos = c.sinDatos === true || vo === 0;
        if (sinDatos) continue;
        a.vo += vo;
        a.vr += Number(c.vr ?? 0);
        a.cpoWeighted += Number(c.cpo ?? 0) * vo;
        // Solo factores raíz del componente (subcomponentes/factores de 1er nivel)
        for (const f of c.factors ?? []) {
          if (f.parentId) continue;
          const fvo = Number(f.vo ?? 0);
          const key = `${f.code ?? ''}|${f.name ?? ''}`;
          const fa = a.factors.get(key) ?? { name: f.name ?? '—', code: f.code ?? null, vo: 0, vr: 0, cpoW: 0 };
          fa.vo += fvo;
          fa.vr += Number(f.vr ?? 0);
          fa.cpoW += Number(f.cpo ?? 0) * fvo;
          a.factors.set(key, fa);
        }
      }
    }
    acc.set(code, a);
  }

  const evaluated = [...acc.values()].filter((a) => a.vo > 0);
  const n = evaluated.length;
  const totalVO = evaluated.reduce((s, a) => s + a.vo, 0);
  const ideal = n > 0 ? totalVO / n : 0;

  const forms: ProjectCpoForm[] = [...acc.values()]
    .sort((x, y) => x.formCode.localeCompare(y.formCode))
    .map((a) => {
      const sinDatos = a.vo === 0;
      // Con una instancia por formulario, CPO = CPO del motor (FC por nivel). Si hay
      // varias instancias del mismo formulario, se pondera por VO.
      const cpo = sinDatos ? null : a.cpoWeighted / a.vo;
      const fc = sinDatos ? null : ideal / a.vo;
      const vop = sinDatos || fc === null ? null : a.vo * fc;
      const vrp = cpo === null || vop === null ? null : cpo * vop;
      return {
        formCode: a.formCode,
        componentName: a.componentName,
        componentIds: [...a.componentIds],
        instanceIds: a.instanceIds,
        diagnosticado: a.diagnosticado,
        sinDatos,
        vo: a.vo,
        vr: a.vr,
        naCount: a.na,
        cpo: cpo === null ? null : round4(cpo),
        fc: fc === null ? null : round4(fc),
        vop: vop === null ? null : round4(vop),
        vrp: vrp === null ? null : round4(vrp),
        nivel: cpo === null ? null : classifyByCPO(cpo),
        significatividad: cpo === null ? null : classifyDeficiency(cpo),
        factors: [...a.factors.values()].map((f) => ({
          name: f.name,
          code: f.code,
          vo: f.vo,
          vr: f.vr,
          cpo: f.vo === 0 ? null : round4(f.cpoW / f.vo),
        })),
      };
    });

  const totalVOP = forms.reduce((s, f) => s + (f.vop ?? 0), 0);
  const totalVRP = forms.reduce((s, f) => s + (f.vrp ?? 0), 0);
  const cpo = n === 0 || totalVOP === 0 ? null : totalVRP / totalVOP;

  const formsFaltantes = CGR_FORM_CODES.filter((c) => !acc.get(c)?.diagnosticado);
  const formsSinDatos = forms.filter((f) => f.diagnosticado && f.sinDatos).map((f) => f.formCode);

  return {
    forms,
    n,
    totalVO,
    totalVOP: round4(totalVOP),
    totalVRP: round4(totalVRP),
    cpo: cpo === null ? null : round4(cpo),
    nivel: cpo === null ? null : classifyByCPO(cpo),
    significatividad: cpo === null ? null : classifyDeficiency(cpo),
    completo: formsFaltantes.length === 0 && formsSinDatos.length === 0 && n === CGR_FORM_CODES.length,
    formsFaltantes,
    formsSinDatos,
    formsNoOficiales: [...noOficiales].sort(),
  };
}
