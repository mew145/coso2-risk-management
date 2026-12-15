import { PAGE, sectionTitle, newSectionPage, drawKpiTile, drawCpoLegend, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { SIG_COLORS, NIVEL_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const NIVEL_LABEL: Record<string, string> = { EFICAZ: 'Eficaz', EFICAZ_CON_SALVEDADES: 'Eficaz con salvedades', INEFICAZ: 'Ineficaz', NO_EVALUADO: 'No evaluado' };
const SIG_LABEL: Record<string, string> = { MUY_SIGNIFICATIVAS: 'Muy sig.', SIGNIFICATIVAS: 'Significativas', NO_SIGNIFICATIVAS: 'No sig.' };

export interface EjecutivoVisualInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  cpoProject: number | null;
  nivelProject: string;
  radar: Array<{ name: string; score: number }>;
  significatividad: Record<string, number>;
  totalDeficiencias: number;
}

export async function renderEjecutivoVisualPdf(input: EjecutivoVisualInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Ejecutivo Visual — ${input.projectName}`,
    subject: 'Resumen ejecutivo visual — Reporte estadístico',
    generatedAt: input.generatedAt,
    codePrefix: 'EJV',
  });
  const headerTitle = `Ejecutivo Visual · ${input.clientName}`;

  statCover(doc, {
    title: 'Resumen\nEjecutivo Visual',
    subtitle: 'Una página con los indicadores clave del control interno.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'CPO', value: input.cpoProject !== null ? input.cpoProject.toFixed(4) : '—' },
      { label: 'Nivel', value: NIVEL_LABEL[input.nivelProject] ?? input.nivelProject },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Panorama', 'Indicadores Clave', 'Vista consolidada para la Dirección.');

  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, input.cpoProject !== null ? input.cpoProject.toFixed(3) : '—', 'CPO del Sistema', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, NIVEL_LABEL[input.nivelProject] ?? '—', 'Nivel', { accent: 'gold' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(input.totalDeficiencias), 'Deficiencias', { accent: 'risk' });
  doc.y = ty + 84;

  drawCpoLegend(doc);

  if (input.cpoProject !== null) {
    const gauge: ChartSpec = { kind: 'gauge', width: 340, height: 200, options: { gaugeValue: input.cpoProject, max: 1, valueFmt: 'float' }, series: [] };
    drawChartBlock(doc, gauge, { caption: 'CPO del Sistema' });
  }

  if (input.radar.length >= 3) {
    const radar: ChartSpec = {
      kind: 'radar', width: 440, height: 320,
      options: { radarIndicators: input.radar.map((r) => ({ name: r.name, max: 1 })) },
      series: [{ name: 'Madurez', data: input.radar.map((r) => r.score), color: NIVEL_COLORS[input.nivelProject] ?? BRAND.navy }],
    };
    drawChartBlock(doc, radar, { caption: 'Madurez por componente' });
  }

  const sigKeys = ['MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS', 'NO_SIGNIFICATIVAS'].filter((k) => (input.significatividad[k] ?? 0) > 0);
  if (sigKeys.length > 0) {
    const donut: ChartSpec = {
      kind: 'donut', width: 340, height: 240,
      series: [{ name: 'Significatividad', data: sigKeys.map((k) => ({ name: SIG_LABEL[k]!, value: input.significatividad[k] ?? 0 })), itemColors: sigKeys.map((k) => SIG_COLORS[k]!) }],
    };
    drawChartBlock(doc, donut, { caption: 'Deficiencias por significatividad' });
  }

  // Conclusión ejecutiva (one-pager: breve)
  const insights: string[] = [];
  if (input.cpoProject !== null) {
    insights.push(`Conclusión: el proceso de control interno se califica "${NIVEL_LABEL[input.nivelProject] ?? input.nivelProject}" con CPO ${input.cpoProject.toFixed(4)} (Tabla Nº 4 · G/CE-018 v2).`);
  }
  const muySig = input.significatividad.MUY_SIGNIFICATIVAS ?? 0;
  if (input.totalDeficiencias > 0) {
    insights.push(`${input.totalDeficiencias} deficiencias detectadas${muySig > 0 ? `, ${muySig} de ellas muy significativas — atención de la Dirección requerida` : ''}.`);
  }
  if (input.radar.length >= 3) {
    const weakest = [...input.radar].sort((a, b) => a.score - b.score)[0]!;
    insights.push(`Foco sugerido: componente "${weakest.name}" (madurez ${weakest.score.toFixed(2)}), el más rezagado del sistema.`);
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
