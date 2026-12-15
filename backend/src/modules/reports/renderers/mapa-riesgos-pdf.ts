import { PAGE, sectionTitle, newSectionPage, drawKpiTile, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const LEVEL_COLOR: Record<string, string> = {
  BAJO: BRAND.green,
  MEDIO: BRAND.yellow,
  ALTO: '#F97316',
  CRITICO: BRAND.red,
};
const LEVEL_LABEL: Record<string, string> = { BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Crítico' };
const LEVEL_ORDER = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];

export interface MapaRiesgosInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  matrix: Array<{ probability: number; impact: number; riskLevel: string; count: number }>;
}

export async function renderMapaRiesgosPdf(input: MapaRiesgosInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Mapa de Riesgos — ${input.projectName}`,
    subject: 'Auditoría COSO II — Reporte estadístico de riesgos',
    generatedAt: input.generatedAt,
    codePrefix: 'MRI',
  });
  const headerTitle = `Mapa de Riesgos · ${input.clientName}`;

  const total = input.matrix.reduce((acc, c) => acc + c.count, 0);
  const byLevel: Record<string, number> = {};
  for (const c of input.matrix) byLevel[c.riskLevel] = (byLevel[c.riskLevel] ?? 0) + c.count;
  const critAlto = (byLevel.CRITICO ?? 0) + (byLevel.ALTO ?? 0);

  statCover(doc, {
    title: 'Mapa\nde Riesgos',
    subtitle: 'Distribución estadística de riesgos por Probabilidad × Impacto.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'Riesgos Totales', value: String(total) },
      { label: 'Alto + Crítico', value: String(critAlto) },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Panorama de Riesgos', 'Concentración y severidad de los riesgos identificados.');

  statIntro(doc, {
    objetivo: 'Mostrar la concentración y severidad de los riesgos identificados en el proyecto mediante la matriz Probabilidad × Impacto del marco COSO ERM.',
    alcance: `Totalidad de riesgos registrados y vigentes del proyecto "${input.projectName}" del cliente ${input.clientName}.`,
    metodologia: 'Valoración P×I en escala 1–5; nivel resultante: Bajo (menor a 6), Medio (6–9), Alto (10–15), Crítico (16 o más).',
  });

  // KPIs
  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, String(total), 'Riesgos Totales', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, String(critAlto), 'Alto + Crítico', { accent: 'risk' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(byLevel.CRITICO ?? 0), 'Críticos', { accent: 'risk' });
  doc.y = ty + 84;

  // Heatmap 5x5 Probabilidad (Y) × Impacto (X)
  const labels = ['1', '2', '3', '4', '5'];
  const data: Array<[number, number, number]> = input.matrix.map((c) => [c.impact - 1, c.probability - 1, c.count]);
  const maxCount = Math.max(1, ...input.matrix.map((c) => c.count));
  const heat: ChartSpec = {
    kind: 'heatmap', width: 460, height: 320,
    options: { heatmap: { xLabels: labels, yLabels: labels, data, max: maxCount } },
    series: [],
  };
  drawChartBlock(doc, heat, { caption: 'Matriz Probabilidad × Impacto' });

  // Distribución por nivel (donut)
  const levelPairs = LEVEL_ORDER.filter((l) => (byLevel[l] ?? 0) > 0).map((l) => ({ name: LEVEL_LABEL[l]!, value: byLevel[l] ?? 0 }));
  if (levelPairs.length > 0) {
    const donut: ChartSpec = {
      kind: 'donut', width: 360, height: 260,
      series: [{ name: 'Nivel', data: levelPairs, itemColors: LEVEL_ORDER.filter((l) => (byLevel[l] ?? 0) > 0).map((l) => LEVEL_COLOR[l]!) }],
    };
    drawChartBlock(doc, donut, { caption: 'Distribución por nivel de riesgo' });

    // Barras por nivel
    const bars: ChartSpec = {
      kind: 'bar', width: 460, height: 200,
      options: { valueFmt: 'int' },
      categories: LEVEL_ORDER.map((l) => LEVEL_LABEL[l]!),
      series: [{ name: 'Riesgos', data: LEVEL_ORDER.map((l) => byLevel[l] ?? 0), itemColors: LEVEL_ORDER.map((l) => LEVEL_COLOR[l]!) }],
    };
    drawChartBlock(doc, bars, { caption: 'Conteo por nivel' });
  }

  // Lectura de resultados
  const insights: string[] = [];
  if (total === 0) {
    insights.push('El proyecto no registra riesgos a la fecha de emisión. Verifique que el levantamiento de riesgos esté completo antes de concluir.');
  } else {
    const pctCrit = Math.round(((byLevel.CRITICO ?? 0) / total) * 100);
    const pctCritAlto = Math.round((critAlto / total) * 100);
    insights.push(`Se identifican ${total} riesgos; el ${pctCritAlto}% se concentra en los niveles Alto y Crítico (${critAlto}), de los cuales ${byLevel.CRITICO ?? 0} son Críticos (${pctCrit}%).`);
    const hottest = [...input.matrix].sort((a, b) => b.count - a.count)[0];
    if (hottest && hottest.count > 0) {
      insights.push(`La celda con mayor concentración es Probabilidad ${hottest.probability} × Impacto ${hottest.impact} con ${hottest.count} riesgo(s) — nivel ${LEVEL_LABEL[hottest.riskLevel] ?? hottest.riskLevel}.`);
    }
    if (critAlto > 0) {
      insights.push('Los riesgos Alto/Crítico requieren plan de mitigación con responsable y fecha; priorícelos en el seguimiento del comité.');
    }
    if ((byLevel.BAJO ?? 0) === 0 && (byLevel.MEDIO ?? 0) === 0 && total > 0) {
      insights.push('No hay riesgos en niveles Bajo/Medio: la cartera está totalmente sesgada a severidad alta — revise si la escala de valoración se aplica con criterio uniforme.');
    }
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
