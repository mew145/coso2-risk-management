import { PAGE, sectionTitle, newSectionPage, drawKpiTile, drawCpoLegend, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { NIVEL_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

export interface ComparativoInput {
  generatedBy: string;
  generatedAt: Date;
  projects: Array<{ name: string; cpo: number | null; nivel: string }>;
  componentLabels: string[];
  /** filas por proyecto, valores CPO alineados con componentLabels (null → -1). */
  heatmap: Array<[number, number, number]>; // [componentIdx, projectIdx, cpo*100]
  projectLabels: string[];
}

export async function renderComparativoPortafolioPdf(input: ComparativoInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: 'Comparativo de Portafolio',
    subject: 'Comparativo multi-proyecto — Reporte estadístico',
    generatedAt: input.generatedAt,
    codePrefix: 'CMP',
  });
  const headerTitle = 'Comparativo de Portafolio';
  const evaluated = input.projects.filter((p) => p.cpo !== null);
  const avg = evaluated.length > 0 ? evaluated.reduce((a, p) => a + (p.cpo as number), 0) / evaluated.length : null;

  statCover(doc, {
    title: 'Comparativo\nde Portafolio',
    subtitle: 'Madurez del control interno comparada entre proyectos auditados.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Proyectos', value: String(input.projects.length) },
      { label: 'Evaluados', value: String(evaluated.length) },
      { label: 'CPO Promedio', value: avg !== null ? avg.toFixed(4) : '—' },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'CPO por Proyecto', 'Comparación de la calificación proporcional obtenida.');

  statIntro(doc, {
    objetivo: 'Comparar la madurez del control interno entre los proyectos del portafolio para identificar brechas y mejores prácticas.',
    alcance: `${input.projects.length} proyectos seleccionados del portafolio de auditorías de Delta Consult.`,
    metodologia: 'CPO por proyecto calculado por el motor CGR (G/CE-018 v2); el heatmap cruza proyecto × componente COSO con el CPO porcentual.',
  });

  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, String(input.projects.length), 'Proyectos', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, avg !== null ? avg.toFixed(3) : '—', 'CPO Promedio', { accent: 'gold' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(evaluated.length), 'Evaluados', { accent: 'navy' });
  doc.y = ty + 84;

  drawCpoLegend(doc);

  if (evaluated.length > 0) {
    const bars: ChartSpec = {
      kind: 'bar', width: 495, height: 40 + evaluated.length * 26,
      options: { horizontal: true, max: 1, valueFmt: 'float' },
      categories: evaluated.map((p) => p.name),
      series: [{ name: 'CPO', data: evaluated.map((p) => p.cpo as number), itemColors: evaluated.map((p) => NIVEL_COLORS[p.nivel] ?? BRAND.slate) }],
    };
    drawChartBlock(doc, bars, { caption: 'CPO por proyecto' });
  }

  if (input.heatmap.length > 0 && input.componentLabels.length > 0) {
    const heat: ChartSpec = {
      kind: 'heatmap', width: 495, height: 80 + input.projectLabels.length * 22,
      options: { heatmap: { xLabels: input.componentLabels, yLabels: input.projectLabels, data: input.heatmap, max: 100 } },
      series: [],
    };
    drawChartBlock(doc, heat, { caption: 'Madurez por proyecto × componente (CPO %)' });
  }

  // Lectura de resultados
  const insights: string[] = [];
  if (evaluated.length === 0) {
    insights.push('Ningún proyecto seleccionado tiene diagnóstico del motor experto; ejecute la evaluación antes de comparar.');
  } else {
    const sorted = [...evaluated].sort((a, b) => (b.cpo as number) - (a.cpo as number));
    const best = sorted[0]!;
    const worst = sorted[sorted.length - 1]!;
    if (avg !== null) insights.push(`El CPO promedio del portafolio es ${avg.toFixed(4)} sobre ${evaluated.length} proyectos evaluados.`);
    insights.push(`Mejor desempeño: "${best.name}" (CPO ${(best.cpo as number).toFixed(3)}); mayor brecha: "${worst.name}" (CPO ${(worst.cpo as number).toFixed(3)}).`);
    const ineficaces = evaluated.filter((p) => p.nivel === 'INEFICAZ');
    if (ineficaces.length > 0) insights.push(`${ineficaces.length} proyecto(s) clasifican INEFICAZ y concentran el riesgo del portafolio: ${ineficaces.map((p) => p.name).join(', ')}.`);
    if (input.projects.length > evaluated.length) insights.push(`${input.projects.length - evaluated.length} proyecto(s) sin diagnóstico quedan fuera de la comparación.`);
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `Portafolio · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
