import { PAGE, sectionTitle, newSectionPage, drawKpiTile, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { SIG_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const SIG_LABEL: Record<string, string> = { MUY_SIGNIFICATIVAS: 'Muy significativas', SIGNIFICATIVAS: 'Significativas', NO_SIGNIFICATIVAS: 'No significativas' };
const TIPO_LABEL: Record<string, string> = { CONTROL_INEXISTENTE: 'Control inexistente', CONTROL_NO_DISENADO: 'Control no diseñado', CONTROL_MAL_APLICADO: 'Control mal aplicado' };

export interface DeficienciasCgrInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  total: number;
  significatividad: Record<string, number>;
  tipoDeficiencia: Record<string, number>;
  byComponent: Array<{ name: string; deficiencies: number }>;
}

export async function renderDeficienciasCgrPdf(input: DeficienciasCgrInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Deficiencias CGR — ${input.projectName}`,
    subject: 'Deficiencias de control — Reporte estadístico CGR',
    generatedAt: input.generatedAt,
    codePrefix: 'DEF',
  });
  const headerTitle = `Deficiencias CGR · ${input.clientName}`;
  const muy = input.significatividad.MUY_SIGNIFICATIVAS ?? 0;

  statCover(doc, {
    title: 'Deficiencias\nde Control',
    subtitle: 'Análisis estadístico de deficiencias por significatividad, tipo y componente.',
    tag: 'Reporte Estadístico · CGR',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'Deficiencias Totales', value: String(input.total) },
      { label: 'Muy Significativas', value: String(muy) },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Panorama de Deficiencias', 'Severidad y concentración de las deficiencias detectadas.');

  statIntro(doc, {
    objetivo: 'Cuantificar y clasificar las deficiencias de control interno detectadas durante la evaluación del proyecto.',
    alcance: `Deficiencias documentadas en los cuestionarios del proyecto "${input.projectName}" del cliente ${input.clientName}.`,
    metodologia: 'Tipificación según Tabla Nº 5 (Diseño × Eficacia) y significatividad según Tabla Nº 6 de la G/CE-018 v2 de la CGE.',
  });

  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, String(input.total), 'Total', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, String(muy), 'Muy significativas', { accent: 'risk' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(input.significatividad.SIGNIFICATIVAS ?? 0), 'Significativas', { accent: 'gold' });
  doc.y = ty + 84;

  // Significatividad (barras Tabla Nº 6)
  const sigKeys = ['MUY_SIGNIFICATIVAS', 'SIGNIFICATIVAS', 'NO_SIGNIFICATIVAS'];
  const sigBars: ChartSpec = {
    kind: 'bar', width: 460, height: 220, options: { valueFmt: 'int' },
    categories: sigKeys.map((k) => SIG_LABEL[k]!),
    series: [{ name: 'Deficiencias', data: sigKeys.map((k) => input.significatividad[k] ?? 0), itemColors: sigKeys.map((k) => SIG_COLORS[k]!) }],
  };
  drawChartBlock(doc, sigBars, { caption: 'Por significatividad (Tabla Nº 6)' });

  // Tipo (Tabla Nº 5)
  const tipoKeys = Object.keys(TIPO_LABEL);
  const tipoBars: ChartSpec = {
    kind: 'bar', width: 460, height: 220, options: { valueFmt: 'int' },
    categories: tipoKeys.map((k) => TIPO_LABEL[k]!),
    series: [{ name: 'Deficiencias', data: tipoKeys.map((k) => input.tipoDeficiencia[k] ?? 0), color: BRAND.navy }],
  };
  drawChartBlock(doc, tipoBars, { caption: 'Por tipo de deficiencia (Tabla Nº 5)' });

  // Pareto por componente
  const withDef = input.byComponent.filter((c) => c.deficiencies > 0);
  if (withDef.length > 0) {
    const pareto: ChartSpec = {
      kind: 'pareto', width: 495, height: 300,
      series: [{ name: 'Deficiencias', data: withDef.map((c) => ({ name: c.name, value: c.deficiencies })) }],
    };
    drawChartBlock(doc, pareto, { caption: 'Pareto por componente (80/20)' });
  }

  // Lectura de resultados
  const insights: string[] = [];
  if (input.total === 0) {
    insights.push('No se registran deficiencias de control. Verifique que el diagnóstico del motor experto se haya ejecutado en todas las instancias antes de concluir ausencia de hallazgos.');
  } else {
    const sig = (input.significatividad.SIGNIFICATIVAS ?? 0);
    const pctMuy = Math.round((muy / input.total) * 100);
    insights.push(`Se documentan ${input.total} deficiencias: ${muy} muy significativas (${pctMuy}%), ${sig} significativas y ${input.significatividad.NO_SIGNIFICATIVAS ?? 0} no significativas (Tabla Nº 6).`);
    const topTipo = Object.entries(input.tipoDeficiencia).sort((a, b) => b[1] - a[1])[0];
    if (topTipo && topTipo[1] > 0) {
      insights.push(`El tipo predominante es "${TIPO_LABEL[topTipo[0]] ?? topTipo[0]}" con ${topTipo[1]} caso(s) — orienta la naturaleza de la acción correctiva (Tabla Nº 5).`);
    }
    if (withDef.length > 0) {
      const top = [...withDef].sort((a, b) => b.deficiencies - a.deficiencies)[0]!;
      const pctTop = Math.round((top.deficiencies / input.total) * 100);
      insights.push(`El componente "${top.name}" concentra el ${pctTop}% de las deficiencias (${top.deficiencies}); priorice allí el plan de remediación.`);
    }
    if (muy > 0) {
      insights.push('Las deficiencias muy significativas deben reportarse en el Informe Analítico CGR con sus 4 atributos (Condición, Criterio, Causa, Efecto) y recomendación.');
    }
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
