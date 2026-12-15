import { PAGE, sectionTitle, newSectionPage, drawKpiTile, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const STAGE_LABEL: Record<string, string> = {
  PENDIENTE: 'Pendiente', EVALUACION_COMPLETA: 'Evaluación', INFORME_BORRADOR: 'Borrador',
  INFORME_REVISADO: 'Revisado', INFORME_FINAL: 'Final', ENTREGADO: 'Entregado',
};
const INST_LABEL: Record<string, string> = {
  EN_PROGRESO: 'En progreso', PENDIENTE_REVISION: 'Pend. revisión', OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pend. aprobación', APROBADO: 'Aprobado',
};
const INST_ORDER = ['EN_PROGRESO', 'PENDIENTE_REVISION', 'OBSERVADO', 'PENDIENTE_APROBACION', 'APROBADO'];

export interface CoberturaAvanceInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  reportFunnel: Array<{ stage: string; reached: boolean; current: boolean }>;
  instancesByStatus: Record<string, number>;
  progressPct: number;
}

export async function renderCoberturaAvancePdf(input: CoberturaAvanceInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Cobertura y Avance — ${input.projectName}`,
    subject: 'Cobertura y avance de la auditoría — Reporte estadístico',
    generatedAt: input.generatedAt,
    codePrefix: 'COB',
  });
  const headerTitle = `Cobertura y Avance · ${input.clientName}`;
  const totalInst = Object.values(input.instancesByStatus).reduce((a, b) => a + b, 0);
  const currentStage = input.reportFunnel.find((f) => f.current)?.stage ?? 'PENDIENTE';

  statCover(doc, {
    title: 'Cobertura\ny Avance',
    subtitle: 'Estado del ciclo de informe y avance de los cuestionarios.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'Avance', value: `${input.progressPct}%` },
      { label: 'Etapa del Informe', value: STAGE_LABEL[currentStage] ?? currentStage },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Avance de la Auditoría', 'Embudo de cuestionarios y ciclo de informe.');

  statIntro(doc, {
    objetivo: 'Reportar el grado de avance del trabajo de campo y la etapa del ciclo de emisión del informe.',
    alcance: `Cuestionarios COSO aplicados en el proyecto "${input.projectName}" del cliente ${input.clientName}.`,
    metodologia: 'Avance = instancias aprobadas / total; el ciclo de informe sigue las etapas Pendiente, Evaluación, Borrador, Revisado, Final y Entregado.',
  });

  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, `${input.progressPct}%`, 'Avance (aprobados)', { accent: 'success' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, String(totalInst), 'Cuestionarios', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, STAGE_LABEL[currentStage] ?? '—', 'Etapa actual', { accent: 'gold' });
  doc.y = ty + 84;

  // Embudo de cuestionarios por estado
  const funnelPairs = INST_ORDER.filter((s) => (input.instancesByStatus[s] ?? 0) > 0).map((s) => ({ name: INST_LABEL[s]!, value: input.instancesByStatus[s] ?? 0 }));
  if (funnelPairs.length > 0) {
    const funnel: ChartSpec = { kind: 'funnel', width: 460, height: 280, series: [{ name: 'Cuestionarios', data: funnelPairs }] };
    drawChartBlock(doc, funnel, { caption: 'Embudo de cuestionarios por estado' });
  }

  // Ciclo de informe (barras: etapa alcanzada)
  const stages = input.reportFunnel;
  const stageBars: ChartSpec = {
    kind: 'bar', width: 495, height: 220, options: { valueFmt: 'int', max: 1 },
    categories: stages.map((s) => STAGE_LABEL[s.stage] ?? s.stage),
    series: [{ name: 'Alcanzado', data: stages.map((s) => (s.reached ? 1 : 0)), itemColors: stages.map((s) => (s.current ? BRAND.gold : s.reached ? BRAND.navy : BRAND.grid)) }],
  };
  drawChartBlock(doc, stageBars, { caption: 'Ciclo del informe (etapas alcanzadas)' });

  // Lectura de resultados
  const aprobados = input.instancesByStatus.APROBADO ?? 0;
  const enProgreso = input.instancesByStatus.EN_PROGRESO ?? 0;
  const observados = input.instancesByStatus.OBSERVADO ?? 0;
  const insights: string[] = [];
  if (totalInst === 0) {
    insights.push('El proyecto aún no tiene cuestionarios asignados; el trabajo de campo no ha iniciado.');
  } else {
    insights.push(`El avance global es del ${input.progressPct}%: ${aprobados} de ${totalInst} cuestionarios aprobados${enProgreso > 0 ? `, ${enProgreso} todavía en progreso` : ''}.`);
    if (observados > 0) insights.push(`${observados} cuestionario(s) fueron observados en revisión y requieren corrección del auditor antes de re-enviar.`);
    insights.push(`El informe se encuentra en etapa "${STAGE_LABEL[currentStage] ?? currentStage}".${currentStage === 'PENDIENTE' && input.progressPct === 100 ? ' Con el 100% aprobado, corresponde avanzar a Evaluación completa.' : ''}`);
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
