import type { Writable } from 'node:stream';
import PDFDocument from 'pdfkit';
import {
  COLORS, PAGE, drawCoverHero, drawCoverInfoGrid, drawCoverFooter, drawHeaderStrip, drawFooter,
  sectionTitle, subsectionTitle, drawTableHeader, drawTableRow, drawPill, drawScoreGauge,
  drawCallout, drawWatermark, newSectionPage,
  formatDate, linguisticColors, drawMarcoNormativo,
} from './pdf-styles.js';

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';

export interface ComponentResult {
  componentId: string;
  name: string;
  score: number | null;
  crispFuzzy: number;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: Linguistic | null;
  rulesFired: number;
}

export interface FactorResult {
  factorId: string;
  name: string;
  code: string | null;
  parentId: string | null;
  componentId: string;
  isLeaf: boolean;
  score: number | null;
  linguistic: Linguistic | null;
}

export interface DiagnosisPdfInput {
  projectName: string;
  clientName: string;
  questionnaireName: string;
  questionnaireCode: string;
  auditorName: string;
  generatedAt: Date;
  overallAssessment: string;
  componentResults: ComponentResult[];
  factorResults: FactorResult[];
  recommendations: string[];
  /** Diagnóstico v3: mostrar niveles oficiales de la Tabla Nº 4 (G/CE-018) */
  cgrLabels?: boolean;
}

const ETIQUETA_CGR: Record<Linguistic, string> = {
  Deficiente: 'Ineficaz',
  Aceptable: 'Eficaz con salvedades',
  Satisfactorio: 'Eficaz',
};

function nivelColors(l: Linguistic | null, cgr: boolean | undefined) {
  // null = sin datos (VO = 0): nunca se muestra como un nivel de eficacia
  if (l === null) return linguisticColors('NO_EVALUADO');
  return linguisticColors(cgr ? ETIQUETA_CGR[l] : l);
}

function scoreText(score: number | null): string {
  return score === null ? 'N/D' : score.toFixed(2);
}

export async function streamDiagnosisPdf(out: Writable, input: DiagnosisPdfInput): Promise<void> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Diagnóstico — ${input.questionnaireCode}`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Diagnóstico COSO II',
      Keywords: 'auditoría, COSO, diagnóstico, Mamdani',
      CreationDate: input.generatedAt,
    },
  });
  doc.pipe(out);
  renderAll(doc, input);
  doc.end();
  await new Promise<void>((resolve, reject) => {
    out.on('finish', () => resolve());
    out.on('error', reject);
    doc.on('error', reject);
  });
}

export async function renderDiagnosisPdf(input: DiagnosisPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Diagnóstico — ${input.questionnaireCode}`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Diagnóstico COSO II',
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
  renderAll(doc, input);
  doc.end();
  return done;
}

function renderAll(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  const headerTitle = `Diagnóstico · ${input.questionnaireCode}`;
  renderCover(doc, input);
  newSectionPage(doc, headerTitle);
  renderExecutiveSummary(doc, input);
  newSectionPage(doc, headerTitle);
  renderComponentsDetail(doc, input);
  if (input.recommendations.length > 0) {
    newSectionPage(doc, headerTitle);
    renderRecommendations(doc, input);
  }
  newSectionPage(doc, headerTitle);
  drawMarcoNormativo(doc);
  attachFooter(doc, input);
}

function renderCover(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  drawCoverHero(
    doc,
    'Diagnóstico\nCOSO II',
    'Evaluación de madurez del control interno por motor de inferencia difusa Mamdani.',
    'Reporte Técnico de Auditoría',
  );
  drawCoverInfoGrid(doc, 380, [
    { label: 'Cliente', value: input.clientName },
    { label: 'Proyecto', value: input.projectName },
    { label: 'Cuestionario', value: `${input.questionnaireCode} · ${input.questionnaireName}` },
    { label: 'Auditor', value: input.auditorName },
    { label: 'Fecha', value: formatDate(input.generatedAt) },
    { label: 'Motor', value: input.cgrLabels ? 'Sistema experto G/CE-018 v2 · Mamdani · Centroide' : 'Mamdani · Centroide' },
  ]);
  // Assessment global card
  const lc = linguisticColors(input.overallAssessment);
  const boxY = PAGE.height - 200;
  doc.roundedRect(PAGE.margin, boxY, PAGE.contentWidth, 86, 8).fill(COLORS.navy);
  doc.rect(PAGE.margin, boxY, PAGE.contentWidth, 3).fill(COLORS.gold);
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(9);
  doc.text('EVALUACIÓN GLOBAL', PAGE.margin, boxY + 16, { width: PAGE.contentWidth, height: 12, align: 'center', characterSpacing: 3, lineBreak: false });
  doc.fillColor('white').font('Helvetica-Bold').fontSize(26);
  doc.text(lc.label, PAGE.margin, boxY + 34, { width: PAGE.contentWidth, height: 32, align: 'center', characterSpacing: -0.5, lineBreak: false });
  drawCoverFooter(doc, input.generatedAt.getFullYear());
  drawWatermark(doc);
}

function renderExecutiveSummary(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionTitle(doc, 'Sección 01', 'Resumen por Componente', input.cgrLabels
    ? 'CPO (Calificación Proporcional Obtenida) y nivel de eficacia inferido por componente (Tabla Nº 4, G/CE-018).'
    : 'Score promedio ponderado [0–1] y clasificación lingüística por componente COSO II.');

  const columns: Array<{ label: string; width: number }> = [
    { label: 'Componente', width: 200 },
    { label: input.cgrLabels ? 'CPO' : 'Score', width: 55 },
    { label: 'Gauge', width: 105 },
    { label: 'Clasificación', width: 125 },
  ];
  let y = drawTableHeader(doc, columns, PAGE.margin, doc.y);
  for (let i = 0; i < input.componentResults.length; i++) {
    const c = input.componentResults[i]!;
    drawTableRow(doc, PAGE.margin, y, columns, 30, i % 2 === 1, (cellX, cellY, colIdx) => {
      if (colIdx === 0) {
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9.5);
        doc.text(c.name, cellX + 8, cellY + 6, { width: columns[0]!.width - 16, height: 12, lineBreak: false, ellipsis: true });
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5);
        doc.text(`${c.rulesFired} regla(s)`, cellX + 8, cellY + 19, { width: columns[0]!.width - 16, height: 10, lineBreak: false });
      } else if (colIdx === 1) {
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
        doc.text(scoreText(c.score), cellX + 8, cellY + 10, { width: columns[1]!.width - 16, height: 14, lineBreak: false });
      } else if (colIdx === 2) {
        drawScoreGauge(doc, cellX + 6, cellY + 12, columns[2]!.width - 12, c.score);
      } else {
        const lc = nivelColors(c.linguistic, input.cgrLabels);
        drawPill(doc, cellX + 8, cellY + 8, 109, lc.label, lc.bg, lc.fg, lc.label.length > 14 ? 7 : 9);
      }
    });
    y += 30;
  }
  doc.y = y + 10;

  // Síntesis callout
  const total = input.componentResults.length;
  const sat = input.componentResults.filter((c) => c.linguistic === 'Satisfactorio').length;
  const acc = input.componentResults.filter((c) => c.linguistic === 'Aceptable').length;
  const def = input.componentResults.filter((c) => c.linguistic === 'Deficiente').length;
  const evaluatedLeaves = input.factorResults.filter((f) => f.isLeaf && f.score !== null).length;
  if (doc.y + 80 < PAGE.height - PAGE.marginBottom) {
    drawCallout(doc, doc.y,
      'Síntesis del diagnóstico',
      input.cgrLabels
        ? `Se evaluaron ${total} componente(s) sobre ${evaluatedLeaves} factor(es) hoja. Resultado (Tabla Nº 4, G/CE-018): ${sat} eficaz(ces), ${acc} eficaz(ces) con salvedades, ${def} ineficaz(ces).`
        : `Se evaluaron ${total} componente(s) sobre ${evaluatedLeaves} factor(es) hoja. Resultado: ${sat} satisfactorio(s), ${acc} aceptable(s), ${def} deficiente(s).`,
      def > 0 ? 'warning' : 'success',
    );
  }
}

function renderComponentsDetail(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionTitle(doc, 'Sección 02', 'Detalle por Componente', 'Factores evaluables ordenados por score ascendente.');

  for (const comp of input.componentResults) {
    const leaves = input.factorResults.filter((f) => f.componentId === comp.componentId && f.isLeaf);
    const sorted = [...leaves].sort((a, b) => {
      const sa = a.score === null ? 1 : a.score;
      const sb = b.score === null ? 1 : b.score;
      return sa - sb;
    });

    if (doc.y + 100 > PAGE.height - PAGE.marginBottom) {
      newSectionPage(doc, `Diagnóstico · ${input.questionnaireCode}`);
    }
    const y = doc.y;
    const lc = nivelColors(comp.linguistic, input.cgrLabels);
    doc.roundedRect(PAGE.margin, y, PAGE.contentWidth, 52, 6).fill(COLORS.bgAlt);
    doc.rect(PAGE.margin, y, 4, 52).fill(lc.accent);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12);
    doc.text(comp.name, PAGE.margin + 14, y + 10, { width: PAGE.contentWidth - 160, height: 14, lineBreak: false, ellipsis: true });
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8);
    doc.text(`${input.cgrLabels ? 'CPO' : 'Score'}: ${scoreText(comp.score)} · Crisp: ${comp.crispFuzzy.toFixed(2)} · ${input.cgrLabels
      ? `Pertenencia: Ineficaz ${comp.memberships.Deficiente.toFixed(2)} / Con salvedades ${comp.memberships.Aceptable.toFixed(2)} / Eficaz ${comp.memberships.Satisfactorio.toFixed(2)}`
      : `u(Def)=${comp.memberships.Deficiente.toFixed(2)} · u(Acc)=${comp.memberships.Aceptable.toFixed(2)} · u(Sat)=${comp.memberships.Satisfactorio.toFixed(2)}`}`, PAGE.margin + 14, y + 28, { width: PAGE.contentWidth - 160, height: 12, lineBreak: false, ellipsis: true });
    drawPill(doc, PAGE.margin + PAGE.contentWidth - 130, y + 18, 116, lc.label, lc.bg, lc.fg, lc.label.length > 14 ? 7.5 : 10);
    doc.y = y + 60;

    if (sorted.length === 0) {
      doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(9.5);
      doc.text('Sin factores evaluables.', PAGE.margin + 10, doc.y, { width: PAGE.contentWidth, height: 14, lineBreak: false });
      doc.y += 24;
      continue;
    }

    const columns: Array<{ label: string; width: number }> = [
      { label: 'Código', width: 55 },
      { label: 'Factor', width: 220 },
      { label: input.cgrLabels ? 'CPO' : 'Score', width: 50 },
      { label: 'Gauge', width: 90 },
      { label: 'Class.', width: 80 },
    ];
    let rowY = drawTableHeader(doc, columns, PAGE.margin, doc.y);
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i]!;
      if (rowY + 24 > PAGE.height - PAGE.marginBottom) {
        newSectionPage(doc, `Diagnóstico · ${input.questionnaireCode}`);
        rowY = drawTableHeader(doc, columns, PAGE.margin, doc.y);
      }
      drawTableRow(doc, PAGE.margin, rowY, columns, 24, i % 2 === 1, (cellX, cellY, colIdx) => {
        if (colIdx === 0) {
          doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
          doc.text(f.code ?? '—', cellX + 6, cellY + 8, { width: columns[0]!.width - 12, height: 12, lineBreak: false, ellipsis: true });
        } else if (colIdx === 1) {
          doc.fillColor(COLORS.text).font('Helvetica').fontSize(9);
          doc.text(f.name, cellX + 6, cellY + 8, { width: columns[1]!.width - 12, height: 12, lineBreak: false, ellipsis: true });
        } else if (colIdx === 2) {
          doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(10);
          doc.text(scoreText(f.score), cellX + 6, cellY + 7, { width: columns[2]!.width - 12, height: 12, lineBreak: false });
        } else if (colIdx === 3) {
          drawScoreGauge(doc, cellX + 4, cellY + 8, columns[3]!.width - 8, f.score);
        } else {
          const lcFactor = nivelColors(f.linguistic, input.cgrLabels);
          // Columna angosta: abreviatura del 2° nivel
          const factorLabel = lcFactor.label === 'Eficaz con salvedades' ? 'Con salvedades' : lcFactor.label;
          drawPill(doc, cellX + 4, cellY + 7, columns[4]!.width - 8, factorLabel, lcFactor.bg, lcFactor.fg, factorLabel.length > 10 ? 6.5 : 8);
        }
      });
      rowY += 24;
    }
    doc.y = rowY + 14;
  }
}

function renderRecommendations(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionTitle(doc, 'Sección 03', 'Recomendaciones', 'Acciones sugeridas por el motor experto.');

  const max = Math.min(input.recommendations.length, 10);
  for (let i = 0; i < max; i++) {
    const r = input.recommendations[i]!;
    const lines = r.match(/.{1,90}(\s|$)/g) ?? [r];
    const cardH = 36 + lines.length * 13;
    if (doc.y + cardH > PAGE.height - PAGE.marginBottom) {
      newSectionPage(doc, `Diagnóstico · ${input.questionnaireCode}`);
      sectionTitle(doc, 'Sección 03 (cont.)', 'Recomendaciones');
    }
    const y = doc.y;
    doc.roundedRect(PAGE.margin, y, PAGE.contentWidth, cardH, 6).fill(COLORS.bgAlt);
    doc.rect(PAGE.margin, y, 4, cardH).fill(COLORS.gold);
    doc.roundedRect(PAGE.margin + 14, y + 10, 28, 28, 6).fill(COLORS.navy);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(12);
    doc.text(String(i + 1).padStart(2, '0'), PAGE.margin + 14, y + 18, { width: 28, height: 14, align: 'center', lineBreak: false });
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7);
    doc.text(`RECOMENDACIÓN ${String(i + 1).padStart(2, '0')}`, PAGE.margin + 52, y + 12, { width: 140, height: 10, characterSpacing: 1.5, lineBreak: false });
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(10);
    for (let li = 0; li < lines.length; li++) {
      doc.text(lines[li]!.trim(), PAGE.margin + 52, y + 24 + li * 13, { width: PAGE.contentWidth - 70, height: 14, lineBreak: false });
    }
    doc.y = y + cardH + 8;
  }
}

function attachFooter(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  const range = doc.bufferedPageRange();
  const ref = `${input.questionnaireCode} · ${input.auditorName.slice(0, 25)}`;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    drawFooter(doc, i + 1, range.count, ref);
  }
}
