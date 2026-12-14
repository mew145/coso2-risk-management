import { PAGE, sectionTitle, newSectionPage, drawKpiTile, drawCpoLegend, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { NIVEL_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const NIVEL_LABEL: Record<string, string> = {
  EFICAZ: 'Eficaz',
  EFICAZ_CON_SALVEDADES: 'Eficaz con salvedades',
  INEFICAZ: 'Ineficaz',
  NO_EVALUADO: 'No evaluado',
};

export interface MadurezCosoInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  cpoProject: number | null;
  nivelProject: string;
  radar: Array<{ name: string; score: number }>;
  byComponent: Array<{ name: string; cpo: number; nivel: string; deficiencies: number }>;
}

export async function renderMadurezCosoPdf(input: MadurezCosoInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Madurez COSO — ${input.projectName}`,
    subject: 'Auditoría COSO II — Reporte estadístico de madurez',
    generatedAt: input.generatedAt,
    codePrefix: 'MAD',
  });
  const headerTitle = `Madurez COSO · ${input.clientName}`;

  statCover(doc, {
    title: 'Madurez\ndel Control Interno',
    subtitle: 'Análisis estadístico de la madurez por componente COSO II.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'CPO del Sistema', value: input.cpoProject !== null ? input.cpoProject.toFixed(4) : '—' },
      { label: 'Nivel', value: NIVEL_LABEL[input.nivelProject] ?? input.nivelProject },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Vista General', 'Indicadores consolidados de madurez del control interno.');

  statIntro(doc, {
    objetivo: 'Presentar el nivel de madurez del proceso de control interno del proyecto, medido por la Calificación Proporcional Obtenida (CPO) por componente COSO II.',
    alcance: `Componentes y factores evaluados en los cuestionarios del proyecto "${input.projectName}" del cliente ${input.clientName}.`,
    metodologia: 'Calificación binaria por pregunta (G/CE-018 v2), agregación CPO = VR/VO por factor y componente, clasificación según Tabla Nº 4.',
  });

  // KPIs
  const tileW = (PAGE.contentWidth - 24) / 3;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, input.cpoProject !== null ? input.cpoProject.toFixed(3) : '—', 'CPO del Sistema', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, NIVEL_LABEL[input.nivelProject] ?? '—', 'Nivel de Eficacia', { accent: 'gold' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(input.byComponent.length), 'Componentes', { accent: 'navy' });
  doc.y = ty + 84;

  drawCpoLegend(doc);

  // Gauge CPO sistema
  if (input.cpoProject !== null) {
    const gauge: ChartSpec = { kind: 'gauge', width: 360, height: 220, options: { gaugeValue: input.cpoProject, max: 1, valueFmt: 'float' }, series: [] };
    drawChartBlock(doc, gauge, { caption: 'CPO del Sistema (0–1)' });
  }

  // Radar madurez por componente
  if (input.radar.length >= 3) {
    const radar: ChartSpec = {
      kind: 'radar', width: 460, height: 340,
      options: { radarIndicators: input.radar.map((r) => ({ name: r.name, max: 1 })) },
      series: [{ name: 'Madurez', data: input.radar.map((r) => r.score), color: BRAND.navy }],
    };
    drawChartBlock(doc, radar, { caption: 'Madurez por componente (radar)' });
  }

  // CPO por componente (barras, color por nivel)
  if (input.byComponent.length > 0) {
    const cpoBars: ChartSpec = {
      kind: 'bar', width: 495, height: 40 + input.byComponent.length * 26,
      options: { horizontal: true, max: 1, valueFmt: 'float' },
      categories: input.byComponent.map((c) => c.name),
      series: [{ name: 'CPO', data: input.byComponent.map((c) => c.cpo), itemColors: input.byComponent.map((c) => NIVEL_COLORS[c.nivel] ?? BRAND.slate) }],
    };
    drawChartBlock(doc, cpoBars, { caption: 'CPO por componente' });
  }

  // Deficiencias por componente
  const withDef = input.byComponent.filter((c) => c.deficiencies > 0);
  if (withDef.length > 0) {
    const defBars: ChartSpec = {
      kind: 'bar', width: 495, height: 40 + withDef.length * 26,
      options: { horizontal: true, valueFmt: 'int' },
      categories: withDef.map((c) => c.name),
      series: [{ name: 'Deficiencias', data: withDef.map((c) => c.deficiencies), color: BRAND.red }],
    };
    drawChartBlock(doc, defBars, { caption: 'Deficiencias por componente' });
  }

  // Lectura de resultados (auto-narrativa)
  const evaluables = input.byComponent.filter((c) => c.nivel !== 'NO_EVALUADO');
  const insights: string[] = [];
  if (input.cpoProject !== null) {
    insights.push(`El sistema de control interno obtiene un CPO de ${input.cpoProject.toFixed(4)}, clasificado como "${NIVEL_LABEL[input.nivelProject] ?? input.nivelProject}" según la Tabla Nº 4 de la G/CE-018 v2.`);
  }
  if (evaluables.length > 0) {
    const sorted = [...evaluables].sort((a, b) => a.cpo - b.cpo);
    const weakest = sorted[0]!;
    const strongest = sorted[sorted.length - 1]!;
    insights.push(`El componente más débil es "${weakest.name}" (CPO ${weakest.cpo.toFixed(3)}); el más sólido, "${strongest.name}" (CPO ${strongest.cpo.toFixed(3)}).`);
    const ineficaces = evaluables.filter((c) => c.nivel === 'INEFICAZ');
    if (ineficaces.length > 0) {
      insights.push(`${ineficaces.length} componente(s) resultan INEFICACES y requieren acción correctiva prioritaria: ${ineficaces.map((c) => c.name).join(', ')}.`);
    }
    const totalDef = input.byComponent.reduce((s, c) => s + c.deficiencies, 0);
    if (totalDef > 0) {
      const top = [...input.byComponent].sort((a, b) => b.deficiencies - a.deficiencies)[0]!;
      insights.push(`Se registran ${totalDef} deficiencias de control; la mayor concentración está en "${top.name}" (${top.deficiencies}).`);
    }
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
