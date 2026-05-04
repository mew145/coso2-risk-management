import PDFDocument from 'pdfkit';

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';

export interface ComponentResult {
  componentId: string;
  name: string;
  score: number | null;
  crispFuzzy: number;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: Linguistic;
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
  linguistic: Linguistic;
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
}

const NAVY = '#1B3A5C';
const GOLD = '#E8A838';
const TEXT = '#1f2937';
const MUTED = '#6b7280';
const BORDER = '#d1d5db';

const BG_DEFICIENTE = '#fee2e2';
const BG_ACEPTABLE = '#fef3c7';
const BG_SATISFACTORIO = '#d1fae5';

const FG_DEFICIENTE = '#b91c1c';
const FG_ACEPTABLE = '#92400e';
const FG_SATISFACTORIO = '#065f46';

function linguisticBg(l: Linguistic): string {
  if (l === 'Deficiente') return BG_DEFICIENTE;
  if (l === 'Aceptable') return BG_ACEPTABLE;
  return BG_SATISFACTORIO;
}

function linguisticFg(l: Linguistic): string {
  if (l === 'Deficiente') return FG_DEFICIENTE;
  if (l === 'Aceptable') return FG_ACEPTABLE;
  return FG_SATISFACTORIO;
}

function formatDate(d: Date): string {
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
}

function scoreText(score: number | null): string {
  return score === null ? 'N/D' : score.toFixed(2);
}

export async function renderDiagnosisPdf(input: DiagnosisPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 60, bottom: 60, left: 50, right: 50 } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  renderCover(doc, input);
  doc.addPage();
  renderExecutiveSummary(doc, input);
  doc.addPage();
  renderComponentsDetail(doc, input);
  if (input.recommendations.length > 0) {
    doc.addPage();
    renderRecommendations(doc, input);
  }

  attachFooter(doc, input);

  doc.end();
  return done;
}

function renderCover(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  doc.rect(0, 0, doc.page.width, 160).fill(NAVY);
  doc
    .fillColor('white')
    .fontSize(10)
    .font('Helvetica')
    .text('DELTA CONSULT', 50, 50, { characterSpacing: 2 });
  doc
    .fillColor(GOLD)
    .fontSize(26)
    .font('Helvetica-Bold')
    .text('Diagnóstico COSO II', 50, 75);
  doc
    .fillColor('white')
    .fontSize(12)
    .font('Helvetica')
    .text('Evaluación de madurez del control interno', 50, 110);

  doc.moveDown(8);
  const y = 220;
  doc.fillColor(TEXT).font('Helvetica-Bold').fontSize(10).text('CLIENTE', 50, y);
  doc.font('Helvetica').fontSize(14).text(input.clientName, 50, y + 16);

  doc.font('Helvetica-Bold').fontSize(10).text('PROYECTO', 50, y + 60);
  doc.font('Helvetica').fontSize(14).text(input.projectName, 50, y + 76);

  doc.font('Helvetica-Bold').fontSize(10).text('CUESTIONARIO', 50, y + 120);
  doc
    .font('Helvetica')
    .fontSize(14)
    .text(`${input.questionnaireCode} — ${input.questionnaireName}`, 50, y + 136);

  doc.font('Helvetica-Bold').fontSize(10).text('AUDITOR', 50, y + 180);
  doc.font('Helvetica').fontSize(14).text(input.auditorName, 50, y + 196);

  doc.font('Helvetica-Bold').fontSize(10).text('FECHA DE EMISIÓN', 50, y + 240);
  doc.font('Helvetica').fontSize(14).text(formatDate(input.generatedAt), 50, y + 256);

  const boxY = y + 320;
  doc.roundedRect(50, boxY, doc.page.width - 100, 80, 6).fill(GOLD);
  doc
    .fillColor('white')
    .font('Helvetica-Bold')
    .fontSize(11)
    .text('EVALUACIÓN GLOBAL', 50, boxY + 14, { width: doc.page.width - 100, align: 'center' });
  doc
    .fillColor('white')
    .font('Helvetica-Bold')
    .fontSize(22)
    .text(input.overallAssessment, 50, boxY + 36, { width: doc.page.width - 100, align: 'center' });
}

function renderExecutiveSummary(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionHeader(doc, 'Resumen Ejecutivo');
  doc.moveDown(0.5);
  doc
    .fillColor(MUTED)
    .font('Helvetica')
    .fontSize(10)
    .text(
      'Puntajes por componente COSO II. La clasificación resulta de la inferencia difusa (Mamdani) sobre los factores evaluados. Score es el promedio ponderado [0-1]; Crisp es el valor defuzzificado por centroide.',
      { width: doc.page.width - 100 },
    );
  doc.moveDown(1);

  const columns: Array<{ label: string; width: number }> = [
    { label: 'Componente', width: 230 },
    { label: 'Score', width: 70 },
    { label: 'Crisp', width: 70 },
    { label: 'Clasificación', width: 125 },
  ];

  const tableX = 50;
  let y = doc.y;
  y = drawTableHeader(doc, columns, tableX, y);

  for (const c of input.componentResults) {
    y = ensureSpace(doc, y, 28);
    drawRow(doc, tableX, y, columns, (cellX, cellY, colIdx) => {
      if (colIdx === 0) {
        doc.fillColor(TEXT).font('Helvetica').fontSize(10).text(c.name, cellX + 6, cellY + 7, { width: columns[0]!.width - 12 });
      } else if (colIdx === 1) {
        doc.fillColor(TEXT).font('Helvetica').fontSize(10).text(scoreText(c.score), cellX + 6, cellY + 7);
      } else if (colIdx === 2) {
        doc.fillColor(TEXT).font('Helvetica').fontSize(10).text(c.crispFuzzy.toFixed(2), cellX + 6, cellY + 7);
      } else {
        drawBadge(doc, cellX + 6, cellY + 5, c.linguistic);
      }
    });
    y += 28;
  }
  doc.y = y + 10;
}

function renderComponentsDetail(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionHeader(doc, 'Detalle por Componente');
  doc.moveDown(0.5);

  for (const comp of input.componentResults) {
    const leaves = input.factorResults.filter(
      (f) => f.componentId === comp.componentId && f.isLeaf,
    );
    const sorted = [...leaves].sort((a, b) => {
      const sa = a.score === null ? 1 : a.score;
      const sb = b.score === null ? 1 : b.score;
      return sa - sb;
    });

    let y = ensureSpace(doc, doc.y + 6, 60);
    doc.y = y;

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(13).text(comp.name, 50, y);
    y = doc.y;
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Score ${scoreText(comp.score)} · Clasificación ${comp.linguistic} · Reglas disparadas: ${comp.rulesFired}`,
        50,
        y,
      );
    y = doc.y + 8;

    if (sorted.length === 0) {
      doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(10).text('Sin factores evaluables.', 50, y);
      doc.y = y + 16;
      continue;
    }

    const columns: Array<{ label: string; width: number }> = [
      { label: 'Código', width: 70 },
      { label: 'Factor', width: 270 },
      { label: 'Score', width: 65 },
      { label: 'Clasificación', width: 90 },
    ];
    y = drawTableHeader(doc, columns, 50, y);

    for (const f of sorted) {
      y = ensureSpace(doc, y, 24);
      drawRow(doc, 50, y, columns, (cellX, cellY, colIdx) => {
        if (colIdx === 0) {
          doc.fillColor(TEXT).font('Helvetica').fontSize(9).text(f.code ?? '—', cellX + 6, cellY + 7, { width: columns[0]!.width - 12 });
        } else if (colIdx === 1) {
          doc.fillColor(TEXT).font('Helvetica').fontSize(9).text(f.name, cellX + 6, cellY + 7, { width: columns[1]!.width - 12 });
        } else if (colIdx === 2) {
          doc.fillColor(TEXT).font('Helvetica').fontSize(9).text(scoreText(f.score), cellX + 6, cellY + 7);
        } else {
          drawBadge(doc, cellX + 6, cellY + 5, f.linguistic);
        }
      });
      y += 24;
    }

    doc.y = y + 14;
  }
}

function renderRecommendations(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  sectionHeader(doc, 'Recomendaciones');
  doc.moveDown(0.5);

  for (let i = 0; i < input.recommendations.length; i++) {
    const r = input.recommendations[i]!;
    const y = ensureSpace(doc, doc.y, 30);
    doc.y = y;
    doc.circle(58, y + 7, 3).fill(GOLD);
    doc
      .fillColor(TEXT)
      .font('Helvetica')
      .fontSize(10.5)
      .text(r, 70, y, { width: doc.page.width - 120 });
    doc.moveDown(0.6);
  }
}

function sectionHeader(doc: PDFKit.PDFDocument, title: string): void {
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(title, 50, doc.y);
  const underlineY = doc.y + 2;
  doc
    .moveTo(50, underlineY)
    .lineTo(50 + 50, underlineY)
    .lineWidth(2)
    .strokeColor(GOLD)
    .stroke();
  doc.moveDown(0.5);
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  columns: Array<{ label: string; width: number }>,
  x: number,
  y: number,
): number {
  const total = columns.reduce((acc, c) => acc + c.width, 0);
  doc.rect(x, y, total, 22).fill(NAVY);
  let cx = x;
  for (const col of columns) {
    doc
      .fillColor('white')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(col.label, cx + 6, y + 7, { width: col.width - 12 });
    cx += col.width;
  }
  return y + 22;
}

function drawRow(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  columns: Array<{ label: string; width: number }>,
  drawCell: (cellX: number, cellY: number, colIdx: number) => void,
): void {
  const total = columns.reduce((acc, c) => acc + c.width, 0);
  doc.rect(x, y, total, 24).strokeColor(BORDER).lineWidth(0.5).stroke();
  let cx = x;
  for (let i = 0; i < columns.length; i++) {
    drawCell(cx, y, i);
    cx += columns[i]!.width;
  }
}

function drawBadge(doc: PDFKit.PDFDocument, x: number, y: number, l: Linguistic): void {
  const bg = linguisticBg(l);
  const fg = linguisticFg(l);
  const width = 78;
  const height = 14;
  doc.roundedRect(x, y, width, height, 4).fill(bg);
  doc
    .fillColor(fg)
    .font('Helvetica-Bold')
    .fontSize(9)
    .text(l, x, y + 3, { width, align: 'center' });
}

function ensureSpace(doc: PDFKit.PDFDocument, y: number, needed: number): number {
  const pageBottom = doc.page.height - doc.page.margins.bottom;
  if (y + needed > pageBottom) {
    doc.addPage();
    return doc.page.margins.top;
  }
  return y;
}

function attachFooter(doc: PDFKit.PDFDocument, input: DiagnosisPdfInput): void {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const bottom = doc.page.height - 40;
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Delta Consult · ${formatDate(input.generatedAt)} · ${input.auditorName} · Página ${i + 1} de ${range.count}`,
        50,
        bottom,
        { width: doc.page.width - 100, align: 'center' },
      );
  }
}
