import { PAGE, sectionTitle, newSectionPage, drawKpiTile, drawCpoLegend, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { NIVEL_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

export interface EvolucionClienteInput {
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  avgCpo: number | null;
  perProject: Array<{ name: string; date: string | Date; cpo: number | null; nivel: string | null }>;
}

export async function renderEvolucionClientePdf(input: EvolucionClienteInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Evolución — ${input.clientName}`,
    subject: 'Evolución histórica del control interno — Reporte estadístico',
    generatedAt: input.generatedAt,
    codePrefix: 'EVO',
  });
  const headerTitle = `Evolución · ${input.clientName}`;
  const evaluated = input.perProject.filter((p) => p.cpo !== null);

  statCover(doc, {
    title: 'Evolución\ndel Control Interno',
    subtitle: 'Tendencia histórica de la madurez del control a través de las auditorías.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Auditorías', value: String(input.perProject.length) },
      { label: 'Evaluadas', value: String(evaluated.length) },
      { label: 'CPO Promedio', value: input.avgCpo !== null ? input.avgCpo.toFixed(4) : '—' },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Tendencia del CPO', 'Evolución cronológica de la calificación por auditoría.');

  statIntro(doc, {
    objetivo: 'Evaluar la evolución de la madurez del control interno del cliente a lo largo de sus auditorías sucesivas.',
    alcance: `Todas las auditorías registradas del cliente ${input.clientName} con diagnóstico del motor experto.`,
    metodologia: 'Serie cronológica del CPO por auditoría (motor CGR, G/CE-018 v2); la pendiente indica mejora o deterioro del sistema de control.',
  });

  drawCpoLegend(doc);

  if (evaluated.length >= 2) {
    const line: ChartSpec = {
      kind: 'line', width: 495, height: 260, options: { max: 1, min: 0, valueFmt: 'float' },
      categories: evaluated.map((p) => new Date(p.date).toLocaleDateString('es-BO', { year: '2-digit', month: 'short' })),
      series: [{ name: 'CPO', data: evaluated.map((p) => p.cpo as number), color: BRAND.navy }],
    };
    drawChartBlock(doc, line, { caption: 'CPO por auditoría (cronológico)' });
  }

  if (evaluated.length > 0) {
    const bars: ChartSpec = {
      kind: 'bar', width: 495, height: 40 + evaluated.length * 26,
      options: { horizontal: true, max: 1, valueFmt: 'float' },
      categories: evaluated.map((p) => p.name),
      series: [{ name: 'CPO', data: evaluated.map((p) => p.cpo as number), itemColors: evaluated.map((p) => NIVEL_COLORS[p.nivel ?? 'NO_EVALUADO'] ?? BRAND.slate) }],
    };
    drawChartBlock(doc, bars, { caption: 'CPO por proyecto' });
  } else {
    drawKpiTile(doc, PAGE.margin, doc.y, PAGE.contentWidth, 60, 'Sin evaluaciones', 'Aún no hay auditorías con diagnóstico del motor', { accent: 'navy' });
  }

  // Lectura de resultados
  const insights: string[] = [];
  if (evaluated.length === 0) {
    insights.push('El cliente no tiene auditorías con diagnóstico emitido; no es posible analizar tendencia.');
  } else if (evaluated.length === 1) {
    insights.push(`Existe una sola auditoría evaluada (CPO ${(evaluated[0]!.cpo as number).toFixed(3)}); la tendencia se podrá medir a partir de la siguiente.`);
  } else {
    const first = evaluated[0]!;
    const last = evaluated[evaluated.length - 1]!;
    const delta = (last.cpo as number) - (first.cpo as number);
    const dir = delta > 0.02 ? 'mejora' : delta < -0.02 ? 'deterioro' : 'estabilidad';
    insights.push(`Entre la primera y la última auditoría el CPO pasó de ${(first.cpo as number).toFixed(3)} a ${(last.cpo as number).toFixed(3)} (${delta >= 0 ? '+' : ''}${delta.toFixed(3)}): ${dir} del sistema de control interno.`);
    if (input.avgCpo !== null) insights.push(`El CPO promedio histórico del cliente es ${input.avgCpo.toFixed(4)}.`);
    const best = [...evaluated].sort((a, b) => (b.cpo as number) - (a.cpo as number))[0]!;
    insights.push(`El mejor resultado corresponde a "${best.name}" (CPO ${(best.cpo as number).toFixed(3)}).`);
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
