import PDFDocument from 'pdfkit';
import type { ComponentSummary, RiskSummary, KRISummary } from './executive-summary-pdf.js';
import {
  COLORS, PAGE, drawCoverHero, drawCoverFooter, drawHeaderStrip, drawFooter, sectionTitle,
  drawKpiTile, drawHorizontalBar, drawPill, drawWatermark, newSectionPage,
  formatDate, linguisticColors,
} from './pdf-styles.js';

const LEVEL_COLOR: Record<string, string> = {
  BAJO: COLORS.riskBajo, MEDIO: COLORS.riskMedio, ALTO: COLORS.riskAlto, CRITICO: COLORS.riskCritico,
};
const LEVEL_LABEL: Record<string, string> = {
  BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Crítico',
};
const STATUS_LABEL: Record<string, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

export interface ProjectBlock {
  projectId: string;
  projectName: string;
  clientName: string;
  managerName: string;
  evaluationPeriodStart: Date;
  evaluationPeriodEnd: Date;
  projectStatus: string;
  componentSummaries: ComponentSummary[];
  riskSummary: RiskSummary;
  kriSummary: KRISummary;
  topRecommendations: string[];
}

export interface ConsolidatedInput {
  generatedAt: Date;
  generatedByName: string;
  projects: ProjectBlock[];
}

export async function renderConsolidatedPdf(input: ConsolidatedInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Reporte Consolidado · ${input.projects.length} proyectos`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Reporte multi-proyecto COSO II',
      CreationDate: input.generatedAt,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  renderCover(doc, input);

  newSectionPage(doc, `Consolidado · ${input.projects.length} proyectos`);
  renderAggregateSummary(doc, input);

  for (let i = 0; i < input.projects.length; i++) {
    const p = input.projects[i]!;
    newSectionPage(doc, `Proyecto ${i + 1} · ${p.clientName.slice(0, 30)}`);
    renderProjectBlock(doc, p, i + 1);
  }

  attachFooter(doc, input);
  doc.end();
  return done;
}

function renderCover(doc: PDFKit.PDFDocument, input: ConsolidatedInput): void {
  drawCoverHero(
    doc,
    'Reporte\nConsolidado',
    `Vista agregada de ${input.projects.length} proyecto(s) de auditoría COSO II.`,
    'Vista Ejecutiva Multi-Proyecto',
  );

  const listY = 380;
  doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(9);
  doc.text('PROYECTOS INCLUIDOS', PAGE.margin, listY, { width: PAGE.contentWidth, height: 12, characterSpacing: 1.5, lineBreak: false });

  const maxItems = 8;
  for (let i = 0; i < Math.min(input.projects.length, maxItems); i++) {
    const p = input.projects[i]!;
    const ly = listY + 22 + i * 30;
    if (ly + 30 > PAGE.height - 140) break;
    doc.roundedRect(PAGE.margin, ly, 26, 26, 13).fill(COLORS.navy);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(10);
    doc.text(String(i + 1).padStart(2, '0'), PAGE.margin, ly + 8, { width: 26, height: 12, align: 'center', lineBreak: false });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
    doc.text(p.projectName, PAGE.margin + 36, ly + 2, { width: PAGE.contentWidth - 40, height: 14, lineBreak: false, ellipsis: true });
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
    doc.text(`${p.clientName} · ${STATUS_LABEL[p.projectStatus] ?? p.projectStatus}`, PAGE.margin + 36, ly + 16, { width: PAGE.contentWidth - 40, height: 12, lineBreak: false, ellipsis: true });
  }
  drawCoverFooter(doc, input.generatedAt.getFullYear());
  drawWatermark(doc);
}

function renderAggregateSummary(doc: PDFKit.PDFDocument, input: ConsolidatedInput): void {
  sectionTitle(doc, 'Vista Agregada', 'Resumen Consolidado', 'Métricas agregadas a lo largo de todos los proyectos incluidos.');

  const aggregate = {
    components: 0,
    risks: { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0, total: 0 },
    kris: { GREEN: 0, YELLOW: 0, RED: 0, total: 0 },
  };
  for (const p of input.projects) {
    aggregate.components += p.componentSummaries.length;
    aggregate.risks.BAJO += p.riskSummary.BAJO;
    aggregate.risks.MEDIO += p.riskSummary.MEDIO;
    aggregate.risks.ALTO += p.riskSummary.ALTO;
    aggregate.risks.CRITICO += p.riskSummary.CRITICO;
    aggregate.risks.total += p.riskSummary.total;
    aggregate.kris.GREEN += p.kriSummary.GREEN;
    aggregate.kris.YELLOW += p.kriSummary.YELLOW;
    aggregate.kris.RED += p.kriSummary.RED;
    aggregate.kris.total += p.kriSummary.total;
  }

  const gap = 10;
  const tileW = (PAGE.contentWidth - gap * 2) / 3;
  const tileH = 70;
  const y0 = doc.y;
  const tiles: Array<{ value: string; label: string; accent: 'navy' | 'gold' | 'risk' | 'success' }> = [
    { value: String(input.projects.length), label: 'Proyectos', accent: 'navy' },
    { value: String(aggregate.components), label: 'Componentes', accent: 'navy' },
    { value: String(aggregate.risks.total), label: 'Riesgos totales', accent: 'gold' },
    { value: String(aggregate.risks.CRITICO + aggregate.risks.ALTO), label: 'Crítico + Alto', accent: 'risk' },
    { value: String(aggregate.kris.total), label: 'KRIs monitoreados', accent: 'navy' },
    { value: String(aggregate.kris.RED), label: 'KRIs en rojo', accent: 'risk' },
  ];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    const col = i % 3;
    const row = Math.floor(i / 3);
    drawKpiTile(doc, PAGE.margin + col * (tileW + gap), y0 + row * (tileH + gap), tileW, tileH, t.value, t.label, { accent: t.accent });
  }
  doc.y = y0 + 2 * (tileH + gap) + 10;

  // Bars distribution
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(13);
  doc.text('Distribución de Riesgos (agregada)', PAGE.margin, doc.y + 4, { width: PAGE.contentWidth, height: 16, lineBreak: false });
  doc.y += 26;
  const riskLevels: Array<'CRITICO' | 'ALTO' | 'MEDIO' | 'BAJO'> = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'];
  let y = doc.y;
  for (const level of riskLevels) {
    drawHorizontalBar(doc, PAGE.margin, y, PAGE.contentWidth, aggregate.risks[level], aggregate.risks.total || 1, LEVEL_LABEL[level] ?? level, LEVEL_COLOR[level]!, aggregate.risks[level], { showPercent: true });
    y += 32;
  }
  doc.y = y + 10;
}

function renderProjectBlock(doc: PDFKit.PDFDocument, p: ProjectBlock, index: number): void {
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(10);
  doc.text(`PROYECTO ${String(index).padStart(2, '0')}`, PAGE.margin, doc.y, { width: PAGE.contentWidth, height: 12, characterSpacing: 2, lineBreak: false });
  doc.y += 14;
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(20);
  doc.text(p.projectName, PAGE.margin, doc.y, { width: PAGE.contentWidth, height: 26, characterSpacing: -0.3, lineBreak: false, ellipsis: true });
  doc.y += 26;
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9.5);
  doc.text(`${p.clientName} · ${STATUS_LABEL[p.projectStatus] ?? p.projectStatus}`, PAGE.margin, doc.y, { width: PAGE.contentWidth, height: 14, lineBreak: false, ellipsis: true });
  doc.y += 14;
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
  doc.text(`Período: ${formatDate(p.evaluationPeriodStart)} — ${formatDate(p.evaluationPeriodEnd)} · Responsable: ${p.managerName}`, PAGE.margin, doc.y, { width: PAGE.contentWidth, height: 12, lineBreak: false, ellipsis: true });
  doc.y += 16;
  doc.moveTo(PAGE.margin, doc.y).lineTo(PAGE.margin + 60, doc.y).lineWidth(2).strokeColor(COLORS.gold).stroke();
  doc.y += 12;

  // KPIs
  const gap = 8;
  const tileW = (PAGE.contentWidth - gap * 2) / 3;
  const tileY = doc.y;
  drawKpiTile(doc, PAGE.margin, tileY, tileW, 60, String(p.componentSummaries.length), 'Componentes', { accent: 'navy' });
  drawKpiTile(doc, PAGE.margin + tileW + gap, tileY, tileW, 60, String(p.riskSummary.total), 'Riesgos', { accent: 'gold' });
  drawKpiTile(doc, PAGE.margin + (tileW + gap) * 2, tileY, tileW, 60, String(p.kriSummary.total), 'KRIs', { accent: 'navy' });
  doc.y = tileY + 76;

  // Componentes
  if (p.componentSummaries.length > 0) {
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
    doc.text('Componentes COSO II', PAGE.margin, doc.y, { width: PAGE.contentWidth, height: 14, lineBreak: false });
    doc.y += 16;
    for (const c of p.componentSummaries) {
      if (doc.y + 26 > PAGE.height - PAGE.marginBottom) break;
      const y = doc.y;
      const lc = linguisticColors(c.overallAssessment);
      doc.roundedRect(PAGE.margin, y, PAGE.contentWidth, 22, 4).fill(COLORS.bgAlt);
      doc.rect(PAGE.margin, y, 3, 22).fill(lc.accent);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(10);
      doc.text(c.name, PAGE.margin + 10, y + 6, { width: PAGE.contentWidth - 180, height: 12, lineBreak: false, ellipsis: true });
      drawPill(doc, PAGE.margin + PAGE.contentWidth - 120, y + 4, 112, lc.label, lc.bg, lc.fg, 8.5);
      doc.y = y + 26;
    }
  }

  // Riesgos
  if (doc.y + 130 < PAGE.height - PAGE.marginBottom) {
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
    doc.text('Riesgos', PAGE.margin, doc.y + 4, { width: PAGE.contentWidth, height: 14, lineBreak: false });
    doc.y += 18;
    const riskLevels: Array<'CRITICO' | 'ALTO' | 'MEDIO' | 'BAJO'> = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'];
    let y = doc.y;
    for (const level of riskLevels) {
      drawHorizontalBar(doc, PAGE.margin, y, PAGE.contentWidth, p.riskSummary[level], p.riskSummary.total || 1, LEVEL_LABEL[level] ?? level, LEVEL_COLOR[level]!, p.riskSummary[level]);
      y += 28;
    }
    doc.y = y;
  }
}

function attachFooter(doc: PDFKit.PDFDocument, input: ConsolidatedInput): void {
  const range = doc.bufferedPageRange();
  const ref = `${input.projects.length} proyectos · ${formatDate(input.generatedAt)}`;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    drawFooter(doc, i + 1, range.count, ref);
  }
}
