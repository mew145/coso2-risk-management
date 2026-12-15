import { PAGE, sectionTitle, newSectionPage, drawKpiTile, formatDate } from './pdf-styles.js';
import { createStatDoc, statCover, statIntro, statInsights, statClose, attachStatFooter } from './stat-report-base.js';
import { drawChartBlock } from './chart-block.js';
import { KRI_COLORS, BRAND } from '../chart-svg/palette.js';
import type { ChartSpec } from '../chart-svg/types.js';

const STATUS_LABEL: Record<string, string> = { GREEN: 'Verde', YELLOW: 'Amarillo', RED: 'Rojo', SIN_MEDICION: 'Sin medición' };

export interface TableroKriInput {
  projectName: string;
  clientName: string;
  generatedBy: string;
  generatedAt: Date;
  counts: { total: number; GREEN: number; YELLOW: number; RED: number; SIN_MEDICION: number };
  kris: Array<{ name: string; status: string; value: number | null }>;
}

export async function renderTableroKriPdf(input: TableroKriInput): Promise<Buffer> {
  const { doc, done, reportCode } = createStatDoc({
    title: `Tablero KRI — ${input.projectName}`,
    subject: 'Indicadores Clave de Riesgo — Reporte estadístico',
    generatedAt: input.generatedAt,
    codePrefix: 'KRI',
  });
  const headerTitle = `Tablero KRI · ${input.clientName}`;
  const c = input.counts;

  statCover(doc, {
    title: 'Tablero\nde Indicadores KRI',
    subtitle: 'Estado del semáforo y desempeño de los indicadores de riesgo.',
    tag: 'Reporte Estadístico',
    year: input.generatedAt.getFullYear(),
    info: [
      { label: 'Cliente', value: input.clientName },
      { label: 'Proyecto', value: input.projectName },
      { label: 'KRIs Monitoreados', value: String(c.total) },
      { label: 'En Rojo', value: String(c.RED) },
      { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
    ],
  });

  newSectionPage(doc, headerTitle);
  sectionTitle(doc, 'Sección 01', 'Estado del Semáforo', 'Distribución de los KRIs por estado actual.');

  statIntro(doc, {
    objetivo: 'Informar el estado actual de los Indicadores Clave de Riesgo (KRI) que monitorean los riesgos del proyecto.',
    alcance: `KRIs activos del proyecto "${input.projectName}" del cliente ${input.clientName}, con su última medición registrada.`,
    metodologia: 'Semáforo por umbrales definidos por indicador: Verde (normal), Amarillo (alerta), Rojo (crítico); se reporta la medición más reciente.',
  });

  const tileW = (PAGE.contentWidth - 36) / 4;
  const ty = doc.y;
  drawKpiTile(doc, PAGE.margin, ty, tileW, 64, String(c.GREEN), 'Verde', { accent: 'success' });
  drawKpiTile(doc, PAGE.margin + tileW + 12, ty, tileW, 64, String(c.YELLOW), 'Amarillo', { accent: 'gold' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 2, ty, tileW, 64, String(c.RED), 'Rojo', { accent: 'risk' });
  drawKpiTile(doc, PAGE.margin + (tileW + 12) * 3, ty, tileW, 64, String(c.SIN_MEDICION), 'Sin medición', { accent: 'navy' });
  doc.y = ty + 84;

  // Donut semáforo
  const pairs = (['GREEN', 'YELLOW', 'RED', 'SIN_MEDICION'] as const)
    .filter((k) => c[k] > 0)
    .map((k) => ({ name: STATUS_LABEL[k]!, value: c[k] }));
  if (pairs.length > 0) {
    const donut: ChartSpec = {
      kind: 'donut', width: 360, height: 260,
      series: [{ name: 'Estado', data: pairs, itemColors: (['GREEN', 'YELLOW', 'RED', 'SIN_MEDICION'] as const).filter((k) => c[k] > 0).map((k) => KRI_COLORS[k] ?? BRAND.slate) }],
    };
    drawChartBlock(doc, donut, { caption: 'Distribución por estado (semáforo)' });
  }

  // Barras por KRI (valor, color por estado)
  const withVal = input.kris.filter((k) => k.value !== null).slice(0, 16);
  if (withVal.length > 0) {
    const bars: ChartSpec = {
      kind: 'bar', width: 495, height: 40 + withVal.length * 24,
      options: { horizontal: true, valueFmt: 'float' },
      categories: withVal.map((k) => k.name),
      series: [{ name: 'Valor', data: withVal.map((k) => k.value as number), itemColors: withVal.map((k) => KRI_COLORS[k.status] ?? BRAND.slate) }],
    };
    drawChartBlock(doc, bars, { caption: 'Valor actual por indicador' });
  }

  // Lectura de resultados
  const insights: string[] = [];
  if (c.total === 0) {
    insights.push('El proyecto no tiene KRIs definidos. Defina indicadores para los riesgos Alto/Crítico y registre mediciones periódicas.');
  } else {
    const medidos = c.total - c.SIN_MEDICION;
    const pctVerde = medidos > 0 ? Math.round((c.GREEN / medidos) * 100) : 0;
    insights.push(`Se monitorean ${c.total} indicadores; ${medidos} cuentan con medición vigente y el ${pctVerde}% de ellos opera en rango normal (Verde).`);
    if (c.RED > 0) {
      const rojos = input.kris.filter((k) => k.status === 'RED').map((k) => k.name).slice(0, 4);
      insights.push(`${c.RED} indicador(es) en Rojo exigen acción inmediata del responsable: ${rojos.join(', ')}${c.RED > 4 ? '…' : ''}.`);
    }
    if (c.YELLOW > 0) insights.push(`${c.YELLOW} indicador(es) en Amarillo deben vigilarse para evitar que escalen a estado crítico.`);
    if (c.SIN_MEDICION > 0) insights.push(`${c.SIN_MEDICION} indicador(es) no tienen medición registrada — el monitoreo está incompleto.`);
  }
  statInsights(doc, insights, headerTitle);

  statClose(doc, { reportCode, generatedBy: input.generatedBy, generatedAt: input.generatedAt, headerTitle });
  attachStatFooter(doc, `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`, reportCode);
  doc.end();
  return done;
}
