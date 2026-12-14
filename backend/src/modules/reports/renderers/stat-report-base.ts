import PDFDocument from 'pdfkit';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  COLORS,
  PAGE,
  drawCoverHero,
  drawCoverInfoGrid,
  drawCoverFooter,
  drawWatermark,
  drawWrappedText,
  drawSignatureBlock,
  ensureSpace,
  subsectionTitle,
  formatDate,
} from './pdf-styles.js';

export interface StatDocHandle {
  doc: PDFKit.PDFDocument;
  done: Promise<Buffer>;
  /** Código único del documento (impreso en footer + control documental). */
  reportCode: string;
}

export interface StatDocMeta {
  title: string;
  subject: string;
  generatedAt: Date;
  /** Prefijo del código de documento, p.ej. 'MR' (Mapa de Riesgos). */
  codePrefix?: string;
}

/**
 * Crea un PDFDocument A4 con buffering, metadatos y SEGURIDAD:
 * el PDF se emite de solo lectura (impresión permitida en alta resolución;
 * edición, copiado y anotaciones bloqueadas vía owner password aleatorio).
 */
export function createStatDoc(meta: StatDocMeta): StatDocHandle {
  const stamp = meta.generatedAt.toISOString().slice(0, 10).replace(/-/g, '');
  const reportCode = `DC-${meta.codePrefix ?? 'RPT'}-${stamp}-${randomUUID().slice(0, 6).toUpperCase()}`;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    pdfVersion: '1.7',
    // Documento de solo lectura: sin user password (abre libre), owner password
    // aleatorio descartado → nadie puede levantar las restricciones.
    ownerPassword: randomBytes(24).toString('base64'),
    permissions: {
      printing: 'highResolution',
      modifying: false,
      copying: false,
      annotating: false,
      fillingForms: false,
      contentAccessibility: true,
      documentAssembly: false,
    },
    info: {
      Title: meta.title,
      Author: 'Delta Consult Ltda.',
      Subject: meta.subject,
      Keywords: `auditoría, COSO, CGR, control interno, estadístico, confidencial, ${reportCode}`,
      Creator: 'Delta Consult Sistema Gerencial',
      CreationDate: meta.generatedAt,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  return { doc, done, reportCode };
}

/** Portada estándar (hero + grid de info + pie). */
export function statCover(
  doc: PDFKit.PDFDocument,
  opts: { title: string; subtitle: string; tag: string; info: Array<{ label: string; value: string }>; year: number },
): void {
  drawCoverHero(doc, opts.title, opts.subtitle, opts.tag);
  drawCoverInfoGrid(doc, 380, opts.info);
  drawCoverFooter(doc, opts.year);
  drawWatermark(doc);
}

/**
 * Bloque "Objetivo · Alcance · Metodología" (IIA 2410: toda comunicación final
 * incluye objetivos, alcance y resultados). Dibujar tras el título de la sección.
 */
export function statIntro(
  doc: PDFKit.PDFDocument,
  intro: { objetivo: string; alcance: string; metodologia: string },
): void {
  const items: Array<{ label: string; text: string }> = [
    { label: 'OBJETIVO', text: intro.objetivo },
    { label: 'ALCANCE', text: intro.alcance },
    { label: 'METODOLOGÍA', text: intro.metodologia },
  ];
  ensureSpace(doc, 90, '');
  const x = PAGE.margin;
  const y0 = doc.y;
  let y = y0 + 12;
  doc.font('Helvetica').fontSize(8.5);
  const heights = items.map((it) => {
    // pre-medición: nº de líneas aprox para alto del panel
    const words = it.text.split(' ');
    let lines = 1;
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (doc.widthOfString(cand) <= PAGE.contentWidth - 120) cur = cand;
      else { lines++; cur = w; }
    }
    return lines * 11.5;
  });
  const totalH = 24 + heights.reduce((a, b) => a + b + 10, 0);
  doc.roundedRect(x, y0, PAGE.contentWidth, totalH, 5).fill(COLORS.bgAlt);
  doc.roundedRect(x, y0, PAGE.contentWidth, totalH, 5).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  doc.rect(x, y0, 3, totalH).fill(COLORS.gold);
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(7.5);
    doc.text(it.label, x + 14, y, { width: 86, height: 12, lineBreak: false, characterSpacing: 1.2 });
    doc.fillColor(COLORS.textSoft).font('Helvetica').fontSize(8.5);
    drawWrappedText(doc, it.text, x + 104, y, PAGE.contentWidth - 120, 11.5);
    y += heights[i]! + 10;
  }
  doc.y = y0 + totalH + 14;
}

/**
 * "Lectura de resultados" — hallazgos narrativos derivados de los datos
 * (IIA 2420: comunicación clara y constructiva). Bullets cortos.
 */
export function statInsights(doc: PDFKit.PDFDocument, bullets: string[], headerTitle: string): void {
  const items = bullets.filter((b) => b.trim().length > 0);
  if (items.length === 0) return;
  ensureSpace(doc, 60 + items.length * 26, headerTitle);
  subsectionTitle(doc, 'Lectura de resultados', 'Interpretación automática derivada de los datos del proyecto.');
  doc.y += 4;
  for (const b of items) {
    ensureSpace(doc, 28, headerTitle);
    const y = doc.y;
    doc.circle(PAGE.margin + 4, y + 5, 2.2).fill(COLORS.gold);
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(9.5);
    doc.y = drawWrappedText(doc, b, PAGE.margin + 16, y, PAGE.contentWidth - 16, 13) + 6;
  }
  doc.y += 6;
}

/**
 * Página final: Control del Documento (seguridad + trazabilidad) + firmas.
 * - Código único, emisor, fecha/hora, clasificación.
 * - Nota de verificación de integridad (sha256 en el historial del sistema).
 */
export function statClose(
  doc: PDFKit.PDFDocument,
  opts: { reportCode: string; generatedBy: string; generatedAt: Date; headerTitle: string },
): void {
  ensureSpace(doc, 320, opts.headerTitle);
  subsectionTitle(doc, 'Control del documento');
  const x = PAGE.margin;
  const y0 = doc.y + 4;
  const rows: Array<[string, string]> = [
    ['Código de documento', opts.reportCode],
    ['Emitido por', opts.generatedBy],
    ['Fecha y hora de emisión', `${formatDate(opts.generatedAt)} · ${opts.generatedAt.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`],
    ['Clasificación', 'CONFIDENCIAL — distribución restringida'],
    ['Protección', 'PDF de solo lectura (edición, copiado y anotación deshabilitados)'],
    ['Verificación de integridad', 'Compare el hash SHA-256 de este archivo con el registrado en el módulo Reportes, sección Historial del sistema.'],
  ];
  const rowH = 24;
  doc.roundedRect(x, y0, PAGE.contentWidth, rows.length * rowH + 8, 5).fill(COLORS.bgAlt);
  doc.roundedRect(x, y0, PAGE.contentWidth, rows.length * rowH + 8, 5).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  let ry = y0 + 8;
  for (const [label, value] of rows) {
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7.5);
    doc.text(label.toUpperCase(), x + 14, ry, { width: 160, height: 11, lineBreak: false, characterSpacing: 1 });
    doc.fillColor(COLORS.navy).font(label === 'Código de documento' ? 'Courier-Bold' : 'Helvetica-Bold').fontSize(8.5);
    drawWrappedText(doc, value, x + 180, ry, PAGE.contentWidth - 196, 11, 2);
    ry += rowH;
  }
  doc.y = y0 + rows.length * rowH + 24;

  // Declaración (IIA 2420 — exactitud y objetividad)
  doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(8);
  doc.y = drawWrappedText(
    doc,
    'Este reporte fue generado automáticamente por el Sistema Gerencial de Delta Consult a partir de los datos registrados en los papeles de trabajo digitales del proyecto. Las cifras reflejan el estado de la información a la fecha y hora de emisión.',
    PAGE.margin, doc.y, PAGE.contentWidth, 11,
  ) + 24;

  drawSignatureBlock(doc, doc.y, [
    { name: opts.generatedBy, role: 'Elaborado por' },
    { name: '', role: 'Revisado por — Gerente / Supervisor' },
  ]);
}

/**
 * Pie de página en todas menos la portada: marca + código de documento +
 * timestamp de emisión + paginación.
 */
export function attachStatFooter(doc: PDFKit.PDFDocument, ref: string, reportCode?: string): void {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    const fy = PAGE.height - 35;
    doc.moveTo(PAGE.margin, fy - 10).lineTo(PAGE.width - PAGE.margin, fy - 10).lineWidth(0.4).strokeColor(COLORS.border).stroke();
    doc.moveTo(PAGE.margin, fy - 10).lineTo(PAGE.margin + 24, fy - 10).lineWidth(1.5).strokeColor(COLORS.gold).stroke();
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7);
    doc.text('DELTA CONSULT LTDA. · CONFIDENCIAL', PAGE.margin, fy - 3, { width: 220, height: 10, lineBreak: false, characterSpacing: 1 });
    doc.fillColor(COLORS.muted).font(reportCode ? 'Courier' : 'Helvetica').fontSize(7);
    doc.text(reportCode ?? ref, PAGE.margin + 140, fy, { width: 240, height: 10, lineBreak: false, align: 'center' });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8);
    doc.text(`${String(i + 1).padStart(2, '0')} / ${String(range.count).padStart(2, '0')}`, PAGE.width - PAGE.margin - 60, fy, { width: 60, height: 10, lineBreak: false, align: 'right' });
  }
}

export { formatDate };
