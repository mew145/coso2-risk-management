import PDFDocument from 'pdfkit';
import {
  COLORS, PAGE, drawCoverHero, drawCoverInfoGrid, drawCoverFooter, drawKpiTile, drawHorizontalBar,
  drawHeaderStrip, drawFooter, sectionTitle, subsectionTitle, drawDonutChart, drawPill,
  drawTableHeader, drawTableRow, drawCallout, drawWatermark, ensureSpace, newSectionPage,
  formatDate, linguisticColors, drawMarcoNormativo,
} from './pdf-styles.js';

const LEVEL_COLOR: Record<string, string> = {
  BAJO: COLORS.riskBajo,
  MEDIO: COLORS.riskMedio,
  ALTO: COLORS.riskAlto,
  CRITICO: COLORS.riskCritico,
};
const LEVEL_LABEL: Record<string, string> = {
  BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Crítico',
};
const KRI_COLOR: Record<string, string> = {
  GREEN: COLORS.kriGreen,
  YELLOW: COLORS.kriYellow,
  RED: COLORS.kriRed,
};
const KRI_LABEL: Record<string, string> = {
  GREEN: 'Verde · Normal',
  YELLOW: 'Amarillo · Alerta',
  RED: 'Rojo · Crítico',
};
const STATUS_LABEL: Record<string, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

function formatPeriod(start: Date, end: Date): string {
  return `${formatDate(start)} — ${formatDate(end)}`;
}

export interface ComponentSummary {
  name: string;
  overallAssessment: string;
  instanceCount: number;
}

export interface RiskSummary {
  BAJO: number;
  MEDIO: number;
  ALTO: number;
  CRITICO: number;
  total: number;
}

export interface KRISummary {
  GREEN: number;
  YELLOW: number;
  RED: number;
  total: number;
}

export interface ExecutiveSummaryInput {
  projectName: string;
  clientName: string;
  managerName: string;
  evaluationPeriodStart: Date;
  evaluationPeriodEnd: Date;
  projectStatus: string;
  generatedAt: Date;
  componentSummaries: ComponentSummary[];
  riskSummary: RiskSummary;
  kriSummary: KRISummary;
  topRecommendations: string[];
}

export async function renderExecutiveSummaryPdf(input: ExecutiveSummaryInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Resumen Ejecutivo — ${input.projectName}`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Auditoría COSO II — Reporte para Dirección',
      Keywords: 'auditoría, COSO, control interno, ERM, Delta Consult, Bolivia',
      Creator: 'Delta Consult Sistema Gerencial',
      CreationDate: input.generatedAt,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const headerTitle = `Resumen Ejecutivo · ${input.clientName}`;

  // Cover
  renderCover(doc, input);

  // KPIs y componentes
  newSectionPage(doc, headerTitle);
  renderOverview(doc, input);
  renderComponentSection(doc, input);

  // Riesgos y KRIs
  newSectionPage(doc, headerTitle);
  renderRiskKriSection(doc, input);

  // Recomendaciones
  if (input.topRecommendations.length > 0) {
    newSectionPage(doc, headerTitle);
    renderRecommendations(doc, input);
  }

  // Marco normativo (anexo cierre)
  newSectionPage(doc, headerTitle);
  drawMarcoNormativo(doc);

  attachFooter(doc, input);
  doc.end();
  return done;
}

function renderCover(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  drawCoverHero(
    doc,
    'Resumen\nEjecutivo',
    'Auditoría de Control Interno bajo el marco COSO II.',
    'Reporte para la Dirección',
  );
  drawCoverInfoGrid(doc, 380, [
    { label: 'Cliente', value: input.clientName },
    { label: 'Proyecto', value: input.projectName },
    { label: 'Período de Evaluación', value: formatPeriod(input.evaluationPeriodStart, input.evaluationPeriodEnd) },
    { label: 'Responsable', value: input.managerName },
    { label: 'Estado del Proyecto', value: STATUS_LABEL[input.projectStatus] ?? input.projectStatus },
    { label: 'Fecha de Emisión', value: formatDate(input.generatedAt) },
  ]);
  drawCoverFooter(doc, input.generatedAt.getFullYear());
  drawWatermark(doc);
}

function renderOverview(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  sectionTitle(doc, 'Sección 01', 'Vista General', 'Indicadores clave consolidados del proyecto.');

  const gap = 10;
  const tileW = (PAGE.contentWidth - gap * 3) / 4;
  const tileH = 76;
  const tileY = doc.y;
  drawKpiTile(doc, PAGE.margin, tileY, tileW, tileH, String(input.componentSummaries.length), 'Componentes', { accent: 'navy', sublabel: 'evaluados' });
  drawKpiTile(doc, PAGE.margin + tileW + gap, tileY, tileW, tileH, String(input.riskSummary.total), 'Riesgos', { accent: 'gold', sublabel: 'identificados' });
  drawKpiTile(doc, PAGE.margin + (tileW + gap) * 2, tileY, tileW, tileH, String(input.riskSummary.CRITICO + input.riskSummary.ALTO), 'Críticos+Altos', { accent: 'risk', sublabel: 'requieren acción' });
  drawKpiTile(doc, PAGE.margin + (tileW + gap) * 3, tileY, tileW, tileH, String(input.kriSummary.total), 'KRIs', { accent: 'navy', sublabel: 'monitoreados' });
  doc.y = tileY + tileH + 24;
}

function renderComponentSection(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  subsectionTitle(doc, 'Evaluación por Componente COSO II', 'Clasificación derivada del motor de inferencia difusa (Mamdani).');

  if (input.componentSummaries.length === 0) {
    drawCallout(doc, doc.y, 'Sin diagnósticos generados',
      'No hay cuestionarios completados con diagnóstico para este proyecto.',
      'warning');
    return;
  }

  const counts = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0, NO_EVALUADO: 0 } as Record<string, number>;
  for (const c of input.componentSummaries) counts[c.overallAssessment] = (counts[c.overallAssessment] ?? 0) + 1;

  // Donut + leyenda
  const donutY = doc.y + 60;
  const donutX = PAGE.margin + 70;
  drawDonutChart(doc, donutX, donutY, 50, 30, [
    { value: counts.Satisfactorio ?? 0, color: COLORS.satAccent },
    { value: counts.Aceptable ?? 0, color: COLORS.accAccent },
    { value: counts.Deficiente ?? 0, color: COLORS.defAccent },
    { value: counts.NO_EVALUADO ?? 0, color: COLORS.subtle },
  ], { line1: String(input.componentSummaries.length), line2: 'Componentes' });

  const legendX = donutX + 90;
  const legendItems = [
    { label: 'Satisfactorio', count: counts.Satisfactorio ?? 0, color: COLORS.satAccent },
    { label: 'Aceptable', count: counts.Aceptable ?? 0, color: COLORS.accAccent },
    { label: 'Deficiente', count: counts.Deficiente ?? 0, color: COLORS.defAccent },
    { label: 'No evaluado', count: counts.NO_EVALUADO ?? 0, color: COLORS.subtle },
  ];
  let ly = donutY - 38;
  for (const it of legendItems) {
    doc.circle(legendX + 5, ly + 6, 4).fill(it.color);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10);
    doc.text(it.label, legendX + 14, ly + 1, { width: 140, height: 14, lineBreak: false });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(10);
    doc.text(String(it.count), legendX + 180, ly + 1, { width: 40, height: 14, align: 'right', lineBreak: false });
    ly += 20;
  }
  doc.y = donutY + 70;

  // Tabla
  ensureSpace(doc, 200, '');
  const columns = [
    { label: '#', width: 30 },
    { label: 'Componente COSO II', width: 260 },
    { label: 'Instancias', width: 70 },
    { label: 'Clasificación', width: 130 },
  ];
  let y = drawTableHeader(doc, columns, PAGE.margin, doc.y);
  for (let i = 0; i < input.componentSummaries.length; i++) {
    const comp = input.componentSummaries[i]!;
    drawTableRow(doc, PAGE.margin, y, columns, 28, i % 2 === 1, (cx, cy, idx) => {
      if (idx === 0) {
        doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(10);
        doc.text(String(i + 1).padStart(2, '0'), cx + 8, cy + 9, { width: columns[0]!.width - 16, height: 14, lineBreak: false });
      } else if (idx === 1) {
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9.5);
        doc.text(comp.name, cx + 8, cy + 9, { width: columns[1]!.width - 16, height: 14, lineBreak: false, ellipsis: true });
      } else if (idx === 2) {
        doc.fillColor(COLORS.text).font('Helvetica').fontSize(10);
        doc.text(String(comp.instanceCount), cx + 8, cy + 9, { width: columns[2]!.width - 16, height: 14, lineBreak: false });
      } else {
        const lc = linguisticColors(comp.overallAssessment);
        drawPill(doc, cx + 8, cy + 7, 114, lc.label, lc.bg, lc.fg, 9);
      }
    });
    y += 28;
  }
  doc.y = y + 8;
}

function renderRiskKriSection(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  sectionTitle(doc, 'Sección 02', 'Riesgos y KRIs', 'Distribución por nivel y estado de indicadores monitoreados.');

  subsectionTitle(doc, 'Distribución de Riesgos', `${input.riskSummary.total} riesgo(s) identificado(s)`);
  const riskLevels: Array<'CRITICO' | 'ALTO' | 'MEDIO' | 'BAJO'> = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'];
  let y = doc.y + 4;
  for (const level of riskLevels) {
    const count = input.riskSummary[level] as number;
    drawHorizontalBar(doc, PAGE.margin, y, PAGE.contentWidth, count, input.riskSummary.total || 1, LEVEL_LABEL[level] ?? level, LEVEL_COLOR[level]!, count, { showPercent: true });
    y += 36;
  }
  doc.y = y + 8;

  subsectionTitle(doc, 'Estado de KRIs', `${input.kriSummary.total} indicador(es) monitoreado(s)`);
  const kriStatuses: Array<'RED' | 'YELLOW' | 'GREEN'> = ['RED', 'YELLOW', 'GREEN'];
  y = doc.y + 4;
  for (const status of kriStatuses) {
    const count = input.kriSummary[status];
    drawHorizontalBar(doc, PAGE.margin, y, PAGE.contentWidth, count, input.kriSummary.total || 1, KRI_LABEL[status] ?? status, KRI_COLOR[status]!, count, { showPercent: true });
    y += 36;
  }
  doc.y = y + 8;

  if (input.riskSummary.CRITICO > 0 || input.kriSummary.RED > 0) {
    const parts: string[] = [];
    if (input.riskSummary.CRITICO > 0) parts.push(`${input.riskSummary.CRITICO} riesgo(s) crítico(s)`);
    if (input.kriSummary.RED > 0) parts.push(`${input.kriSummary.RED} KRI(s) en zona roja`);
    drawCallout(doc, doc.y + 6,
      'Atención requerida por la dirección',
      `Se identificaron ${parts.join(' y ')} que requieren intervención inmediata.`,
      'critical');
  }
}

function renderRecommendations(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  sectionTitle(doc, 'Sección 03', 'Recomendaciones Prioritarias', 'Acciones sugeridas ordenadas por impacto sobre el control interno.');

  const max = Math.min(input.topRecommendations.length, 8);
  for (let i = 0; i < max; i++) {
    const r = input.topRecommendations[i]!;
    const lines = r.match(/.{1,90}(\s|$)/g) ?? [r];
    const cardH = 36 + lines.length * 13;
    if (doc.y + cardH > PAGE.height - PAGE.marginBottom) {
      newSectionPage(doc, `Resumen Ejecutivo · ${input.clientName}`);
      sectionTitle(doc, 'Sección 03 (cont.)', 'Recomendaciones');
    }
    const y = doc.y;
    doc.roundedRect(PAGE.margin, y, PAGE.contentWidth, cardH, 6).fill(COLORS.bgAlt);
    doc.rect(PAGE.margin, y, 4, cardH).fill(COLORS.gold);
    doc.roundedRect(PAGE.margin + 14, y + 10, 28, 28, 6).fill(COLORS.navy);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(12);
    doc.text(String(i + 1).padStart(2, '0'), PAGE.margin + 14, y + 18, { width: 28, height: 16, align: 'center', lineBreak: false });
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7);
    doc.text(`RECOMENDACIÓN ${String(i + 1).padStart(2, '0')}`, PAGE.margin + 52, y + 12, { width: 140, height: 10, characterSpacing: 1.5, lineBreak: false });
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(10);
    for (let li = 0; li < lines.length; li++) {
      doc.text(lines[li]!.trim(), PAGE.margin + 52, y + 24 + li * 13, { width: PAGE.contentWidth - 70, height: 14, lineBreak: false });
    }
    doc.y = y + cardH + 8;
  }
}

function attachFooter(doc: PDFKit.PDFDocument, input: ExecutiveSummaryInput): void {
  const range = doc.bufferedPageRange();
  const ref = `${input.clientName.slice(0, 30)} · ${formatDate(input.generatedAt)}`;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    drawFooter(doc, i + 1, range.count, ref);
  }
}
