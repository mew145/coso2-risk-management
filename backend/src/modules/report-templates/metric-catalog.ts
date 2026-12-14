import { dashboardService } from '../dashboard/dashboard.service.js';
import { clientService } from '../projects/client.service.js';
import { kriRepository } from '../kri/kri.repository.js';
import { riskRepository } from '../risks/risk.repository.js';
import type { ChartKind, ChartSeries } from '../reports/chart-svg/types.js';
import { NIVEL_COLORS, SIG_COLORS, KRI_COLORS, BRAND } from '../reports/chart-svg/palette.js';

export interface MetricContext {
  projectId?: string;
  projectIds?: string[];
  clientId?: string;
}

/** Resultado neutral de una métrica — alimenta tanto recharts (preview) como ECharts (PDF). */
export interface MetricResult {
  categories?: string[];
  series: ChartSeries[];
  heatmap?: { xLabels: string[]; yLabels: string[]; data: Array<[number, number, number]>; max?: number };
  gaugeValue?: number;
  max?: number;
  valueFmt?: 'pct' | 'int' | 'float';
  kpi?: { value: string; sublabel?: string };
  empty?: boolean;
}

export interface MetricDef {
  key: string;
  label: string;
  group: string;
  scope: 'PROJECT' | 'PORTFOLIO' | 'CLIENT';
  defaultKind: ChartKind | 'kpi';
  allowedKinds: Array<ChartKind | 'kpi'>;
  load(ctx: MetricContext): Promise<MetricResult>;
}

const NIVEL_LABEL: Record<string, string> = { EFICAZ: 'Eficaz', EFICAZ_CON_SALVEDADES: 'Eficaz c/salv.', INEFICAZ: 'Ineficaz', NO_EVALUADO: 'No eval.' };
const SIG_LABEL: Record<string, string> = { MUY_SIGNIFICATIVAS: 'Muy sig.', SIGNIFICATIVAS: 'Significativas', NO_SIGNIFICATIVAS: 'No sig.' };
const TIPO_LABEL: Record<string, string> = { CONTROL_INEXISTENTE: 'Inexistente', CONTROL_NO_DISENADO: 'No diseñado', CONTROL_MAL_APLICADO: 'Mal aplicado' };
const LEVEL_LABEL: Record<string, string> = { BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Crítico' };
const LEVEL_COLOR: Record<string, string> = { BAJO: BRAND.green, MEDIO: BRAND.yellow, ALTO: '#F97316', CRITICO: BRAND.red };
const INST_LABEL: Record<string, string> = { EN_PROGRESO: 'En progreso', PENDIENTE_REVISION: 'Pend. rev.', OBSERVADO: 'Observado', PENDIENTE_APROBACION: 'Pend. aprob.', APROBADO: 'Aprobado' };
const INST_ORDER = ['EN_PROGRESO', 'PENDIENTE_REVISION', 'OBSERVADO', 'PENDIENTE_APROBACION', 'APROBADO'];

const EMPTY: MetricResult = { series: [], empty: true };

export const METRIC_CATALOG: Record<string, MetricDef> = {
  'cgr.cpoSystem': {
    key: 'cgr.cpoSystem', label: 'CPO del Sistema', group: 'COSO / CGR', scope: 'PROJECT',
    defaultKind: 'gauge', allowedKinds: ['gauge', 'kpi'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const cgr = await dashboardService.getCGR(ctx.projectId);
      if (cgr.cpoProject === null) return EMPTY;
      return { series: [{ name: 'CPO', data: [cgr.cpoProject] }], gaugeValue: cgr.cpoProject, max: 1, valueFmt: 'float', kpi: { value: cgr.cpoProject.toFixed(4), sublabel: NIVEL_LABEL[cgr.nivelProject] } };
    },
  },
  'cgr.cpoByComponent': {
    key: 'cgr.cpoByComponent', label: 'CPO por componente', group: 'COSO / CGR', scope: 'PROJECT',
    defaultKind: 'bar', allowedKinds: ['bar', 'radar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const cgr = await dashboardService.getCGR(ctx.projectId);
      const bc = cgr.byComponent ?? [];
      if (bc.length === 0) return EMPTY;
      return { categories: bc.map((c) => c.name), max: 1, valueFmt: 'float', series: [{ name: 'CPO', data: bc.map((c) => c.cpo), itemColors: bc.map((c) => NIVEL_COLORS[c.nivel] ?? BRAND.slate) }] };
    },
  },
  'coso.radar': {
    key: 'coso.radar', label: 'Madurez (radar)', group: 'COSO / CGR', scope: 'PROJECT',
    defaultKind: 'radar', allowedKinds: ['radar', 'bar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const radar = await dashboardService.getRadar(ctx.projectId);
      const valid = radar.filter((r) => r.score !== null);
      if (valid.length < 3) return EMPTY;
      return { categories: valid.map((r) => r.componentName), max: 1, valueFmt: 'float', series: [{ name: 'Madurez', data: valid.map((r) => r.score as number), color: BRAND.navy }] };
    },
  },
  'risk.matrix': {
    key: 'risk.matrix', label: 'Matriz P×I', group: 'Riesgos', scope: 'PROJECT',
    defaultKind: 'heatmap', allowedKinds: ['heatmap'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const matrix = await riskRepository.matrixSummary(ctx.projectId);
      if (matrix.length === 0) return EMPTY;
      const labels = ['1', '2', '3', '4', '5'];
      return { series: [], heatmap: { xLabels: labels, yLabels: labels, data: matrix.map((c) => [c.impact - 1, c.probability - 1, c.count] as [number, number, number]), max: Math.max(1, ...matrix.map((c) => c.count)) } };
    },
  },
  'risk.byLevel': {
    key: 'risk.byLevel', label: 'Riesgos por nivel', group: 'Riesgos', scope: 'PROJECT',
    defaultKind: 'donut', allowedKinds: ['donut', 'pie', 'bar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const matrix = await riskRepository.matrixSummary(ctx.projectId);
      const by: Record<string, number> = {};
      for (const c of matrix) by[c.riskLevel] = (by[c.riskLevel] ?? 0) + c.count;
      const keys = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'].filter((k) => (by[k] ?? 0) > 0);
      if (keys.length === 0) return EMPTY;
      return { valueFmt: 'int', series: [{ name: 'Nivel', data: keys.map((k) => ({ name: LEVEL_LABEL[k]!, value: by[k] ?? 0 })), itemColors: keys.map((k) => LEVEL_COLOR[k]!) }] };
    },
  },
  'kri.semaforo': {
    key: 'kri.semaforo', label: 'KRI semáforo', group: 'KRI', scope: 'PROJECT',
    defaultKind: 'donut', allowedKinds: ['donut', 'pie', 'bar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const c = await kriRepository.getStatusCounts(ctx.projectId);
      const keys = (['GREEN', 'YELLOW', 'RED', 'SIN_MEDICION'] as const).filter((k) => c[k] > 0);
      if (keys.length === 0) return EMPTY;
      const lab: Record<string, string> = { GREEN: 'Verde', YELLOW: 'Amarillo', RED: 'Rojo', SIN_MEDICION: 'Sin medición' };
      return { valueFmt: 'int', series: [{ name: 'Estado', data: keys.map((k) => ({ name: lab[k]!, value: c[k] })), itemColors: keys.map((k) => KRI_COLORS[k] ?? BRAND.slate) }] };
    },
  },
  'def.bySignificatividad': {
    key: 'def.bySignificatividad', label: 'Deficiencias por significatividad', group: 'Deficiencias', scope: 'PROJECT',
    defaultKind: 'bar', allowedKinds: ['bar', 'pie', 'donut'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const cgr = await dashboardService.getCGR(ctx.projectId);
      const keys = ['MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS', 'NO_SIGNIFICATIVAS'];
      if (cgr.deficiencies.total === 0) return EMPTY;
      return { categories: keys.map((k) => SIG_LABEL[k]!), valueFmt: 'int', series: [{ name: 'Deficiencias', data: keys.map((k) => cgr.deficiencies.significatividad[k] ?? 0), itemColors: keys.map((k) => SIG_COLORS[k]!) }] };
    },
  },
  'def.byType': {
    key: 'def.byType', label: 'Deficiencias por tipo', group: 'Deficiencias', scope: 'PROJECT',
    defaultKind: 'bar', allowedKinds: ['bar', 'pie'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const cgr = await dashboardService.getCGR(ctx.projectId);
      const keys = Object.keys(TIPO_LABEL);
      if (cgr.deficiencies.total === 0) return EMPTY;
      return { categories: keys.map((k) => TIPO_LABEL[k]!), valueFmt: 'int', series: [{ name: 'Deficiencias', data: keys.map((k) => cgr.deficiencies.tipoDeficiencia[k] ?? 0), color: BRAND.navy }] };
    },
  },
  'def.byComponent': {
    key: 'def.byComponent', label: 'Deficiencias por componente (Pareto)', group: 'Deficiencias', scope: 'PROJECT',
    defaultKind: 'pareto', allowedKinds: ['pareto', 'bar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const cgr = await dashboardService.getCGR(ctx.projectId);
      const bc = (cgr.byComponent ?? []).filter((c) => c.deficiencies > 0);
      if (bc.length === 0) return EMPTY;
      return { valueFmt: 'int', series: [{ name: 'Deficiencias', data: bc.map((c) => ({ name: c.name, value: c.deficiencies })) }] };
    },
  },
  'progress.funnel': {
    key: 'progress.funnel', label: 'Embudo de cuestionarios', group: 'Avance', scope: 'PROJECT',
    defaultKind: 'funnel', allowedKinds: ['funnel', 'bar'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const s = await dashboardService.getSummary(ctx.projectId);
      const keys = INST_ORDER.filter((k) => (s.instances.byStatus[k] ?? 0) > 0);
      if (keys.length === 0) return EMPTY;
      return { valueFmt: 'int', series: [{ name: 'Cuestionarios', data: keys.map((k) => ({ name: INST_LABEL[k]!, value: s.instances.byStatus[k] ?? 0 })) }] };
    },
  },
  'progress.coverage': {
    key: 'progress.coverage', label: 'Avance (% aprobados)', group: 'Avance', scope: 'PROJECT',
    defaultKind: 'kpi', allowedKinds: ['kpi'],
    async load(ctx) {
      if (!ctx.projectId) return EMPTY;
      const s = await dashboardService.getSummary(ctx.projectId);
      return { series: [{ name: 'Avance', data: [s.instances.progressPct] }], valueFmt: 'int', kpi: { value: `${s.instances.progressPct}%`, sublabel: `${s.instances.total} cuestionarios` } };
    },
  },
  'portfolio.cpoByProject': {
    key: 'portfolio.cpoByProject', label: 'CPO por proyecto', group: 'Portafolio', scope: 'PORTFOLIO',
    defaultKind: 'bar', allowedKinds: ['bar'],
    async load(ctx) {
      if (!ctx.projectIds || ctx.projectIds.length === 0) return EMPTY;
      const rows = await Promise.all(ctx.projectIds.map(async (id) => {
        const cgr = await dashboardService.getCGR(id);
        return { name: cgr.projectName, cpo: cgr.cpoProject, nivel: cgr.nivelProject };
      }));
      const valid = rows.filter((r) => r.cpo !== null);
      if (valid.length === 0) return EMPTY;
      return { categories: valid.map((r) => r.name), max: 1, valueFmt: 'float', series: [{ name: 'CPO', data: valid.map((r) => r.cpo as number), itemColors: valid.map((r) => NIVEL_COLORS[r.nivel] ?? BRAND.slate) }] };
    },
  },
  'client.cpoEvolution': {
    key: 'client.cpoEvolution', label: 'Evolución del CPO (cliente)', group: 'Cliente', scope: 'CLIENT',
    defaultKind: 'line', allowedKinds: ['line', 'bar'],
    async load(ctx) {
      if (!ctx.clientId) return EMPTY;
      const m = await clientService.getMetrics(ctx.clientId);
      const evaluated = m.perProject.filter((p) => p.cpo !== null);
      if (evaluated.length === 0) return EMPTY;
      return { categories: evaluated.map((p) => new Date(p.date).toLocaleDateString('es-BO', { year: '2-digit', month: 'short' })), max: 1, valueFmt: 'float', series: [{ name: 'CPO', data: evaluated.map((p) => p.cpo as number), color: BRAND.navy }] };
    },
  },
};

export function listMetrics() {
  return Object.values(METRIC_CATALOG).map((m) => ({
    key: m.key, label: m.label, group: m.group, scope: m.scope, defaultKind: m.defaultKind, allowedKinds: m.allowedKinds,
  }));
}

export function getMetric(key: string): MetricDef | undefined {
  return METRIC_CATALOG[key];
}
